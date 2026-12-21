/**
 * GET /api/unfurl?url=…  →  { title, image, price, currency, siteName, url }
 *
 * Reads a product page the browser can't (CORS) and returns what the page says
 * about itself. Anything not found is null. A price is never guessed: if the
 * page states several different prices, the answer is null, not the first one.
 *
 * Fetching goes through _fetch.js, which holds the SSRF protection.
 */

import { guardedFetch, serveUrl, sendJson } from "./_fetch.js";

export { isPublicAddress, assertAllowedUrl } from "./_fetch.js";

function decode(buffer, contentType) {
  const charset =
    /charset=["']?([\w-]+)/i.exec(contentType)?.[1] ||
    /<meta[^>]+charset=["']?([\w-]+)/i.exec(buffer.subarray(0, 4096).toString("latin1"))?.[1] ||
    "utf-8";
  try { return new TextDecoder(charset).decode(buffer); } catch { return new TextDecoder().decode(buffer); }
}

// Past 2MB we parse what we have: the metadata is at the top of the page.
export async function fetchPage(raw, opts = {}) {
  const { body, type, url } = await guardedFetch(raw, {
    accept: "text/html", typeOk: (t) => t === "text/html",
    typeError: ["not_html", "That link isn't a web page."],
    maxBytes: 2 * 1024 * 1024, onLimit: "truncate", timeoutMs: 5000, ...opts,
  });
  return { html: decode(body, type), url };
}

/* ------------------------------------------------------------------ parse */

const ENTITIES = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", ndash: "–", mdash: "—", lsquo: "‘", rsquo: "’", ldquo: "“", rdquo: "”", eacute: "é", reg: "®", trade: "™" };

function text(value) {
  if (typeof value !== "string") return null;
  const out = value
    .replace(/&(?:#x([0-9a-f]{1,6})|#(\d{1,7})|([a-z]+));/gi, (m, hex, dec, name) => {
      if (name) return ENTITIES[name.toLowerCase()] ?? m;
      const code = hex ? parseInt(hex, 16) : Number(dec);
      return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : m;
    })
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 300);
  return out || null;
}

// Null for anything ambiguous. "1.299" is either 1299 or 1.30 depending on the
// country, and showing the wrong one is worse than showing none.
export function parsePrice(value) {
  let n = null;
  if (typeof value === "number") n = value;
  else if (typeof value === "string") {
    const s = value.replace(/[\s\u00a0]/g, "").replace(/^[$€£¥]|[$€£¥]$/g, "");
    if (/^\d{1,3}\.\d{3}$/.test(s)) return null;
    if (/^\d+(\.\d+)?$/.test(s)) n = Number(s);
    else if (/^\d{1,3}(,\d{3})+(\.\d{1,2})?$/.test(s)) n = Number(s.replace(/,/g, ""));
    else if (/^\d{1,3}(\.\d{3})+,\d{1,2}$/.test(s)) n = Number(s.replace(/\./g, "").replace(",", "."));
    else if (/^\d+,\d{2}$/.test(s)) n = Number(s.replace(",", "."));
  }
  return Number.isFinite(n) && n > 0 ? n : null;
}

const parseCurrency = (v) => {
  const c = typeof v === "string" ? v.trim().toUpperCase() : "";
  return /^[A-Z]{3}$/.test(c) ? c : null;
};

// Linear scans, not regexes over the whole page. A pattern like
// /<script>[\s\S]*?<\/script>/ rescans to the end for every unclosed tag, and
// 2MB of "<script>" chosen by an attacker would pin the function for minutes.
function* elements(html, tag) {
  const lower = html.toLowerCase();
  if (lower.length !== html.length) return; // indexes wouldn't line up
  for (let i = 0; ;) {
    const start = lower.indexOf(`<${tag}`, i);
    if (start < 0) return;
    const open = lower.indexOf(">", start);
    if (open < 0) return;
    const end = lower.indexOf(`</${tag}`, open);
    if (end < 0) return;
    if (/[\s>]/.test(lower[start + tag.length + 1])) {
      yield { attrs: html.slice(start + tag.length + 1, open), body: html.slice(open + 1, end) };
      i = end;
    } else i = open; // <title-card>, not <title>
  }
}

function stripComments(html) {
  let out = "";
  for (let i = 0; ;) {
    const start = html.indexOf("<!--", i);
    const end = start < 0 ? -1 : html.indexOf("-->", start + 4);
    if (end < 0) return out + html.slice(i);
    out += html.slice(i, start) + " ";
    i = end + 3;
  }
}

const list = (v) => (v == null ? [] : Array.isArray(v) ? v : [v]);
const isType = (node, ...names) =>
  list(node?.["@type"]).some((t) => names.includes(String(t).replace(/^https?:\/\/schema\.org\//, "")));

function jsonLdProducts(html) {
  const found = [];
  // Only containers that hold the page's own subject. Descending into
  // everything would pick up "you may also like" products and their prices.
  const visit = (node, depth) => {
    if (depth > 6 || !node || typeof node !== "object") return;
    if (Array.isArray(node)) return node.forEach((n) => visit(n, depth + 1));
    if (isType(node, "Product", "ProductGroup")) { found.push(node); return; }
    visit(node["@graph"], depth + 1);
    visit(node.mainEntity, depth + 1);
  };
  for (const { attrs, body } of elements(html, "script")) {
    if (!/application\/ld\+json/i.test(attrs)) continue;
    try { visit(JSON.parse(body), 0); } catch {} // malformed on plenty of real sites
  }
  return found;
}

// Every price the product states, collapsed to one answer or none.
function offerPrice(product) {
  const prices = [];
  const add = (price, currency) => {
    const p = parsePrice(price);
    if (p !== null) prices.push({ price: p, currency: parseCurrency(currency) });
  };
  const offers = [product, ...list(product.hasVariant)].flatMap((p) => list(p?.offers));
  for (const o of offers) {
    if (!o || typeof o !== "object") continue;
    if (o.price != null) add(o.price, o.priceCurrency);
    else if (isType(o, "AggregateOffer") && (o.lowPrice != null || o.highPrice != null)) {
      add(o.lowPrice, o.priceCurrency);
      add(o.highPrice, o.priceCurrency);
    } else {
      // Skip crossed-out and list prices: they aren't what it costs.
      for (const s of list(o.priceSpecification)) {
        if (s && !/Strikethrough|ListPrice|MSRP|SRP/i.test(String(s.priceType || ""))) {
          add(s.price, s.priceCurrency ?? o.priceCurrency);
        }
      }
    }
  }
  const distinct = new Set(prices.map((p) => `${p.price} ${p.currency}`));
  return distinct.size === 1 ? prices[0] : null;
}

function metaTags(html) {
  const tags = new Map();
  for (const [tag] of html.matchAll(/<meta\b(?:[^>"']|"[^"]{0,4000}"|'[^']{0,4000}'){0,1000}>/gi)) {
    const attr = (name) => {
      const m = new RegExp(`\\s${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, "i").exec(tag);
      return m ? m[1] ?? m[2] ?? m[3] : null;
    };
    const key = (attr("property") || attr("name") || "").toLowerCase();
    const content = attr("content");
    if (key && content && !tags.has(key)) tags.set(key, content);
  }
  return tags;
}

function imageUrl(value, base) {
  for (const v of list(value)) {
    const raw = typeof v === "string" ? v : v?.url || v?.contentUrl;
    if (typeof raw !== "string" || !raw.trim()) continue;
    try {
      const u = new URL(text(raw) ?? "", base);
      if (u.protocol === "https:" || u.protocol === "http:") return u.href;
    } catch {}
  }
  return null;
}

export function parseProduct(rawHtml, url) {
  // Comments out first, so commented-out markup is never read as real.
  const html = stripComments(rawHtml);
  const meta = metaTags(html);
  const pageTitle = text(elements(html, "title").next().value?.body);
  const ogTitle = text(meta.get("og:title"));

  // Several top-level products means some of them aren't this page's. Use the
  // one the page is titled after, or none.
  const products = jsonLdProducts(html);
  const heading = `${ogTitle || ""} ${pageTitle || ""}`.toLowerCase();
  const product = products.length === 1
    ? products[0]
    : products.find((p) => text(p.name) && heading.includes(text(p.name).toLowerCase())) || null;

  // Price and currency always come from the same source, never mixed.
  let cost = product ? offerPrice(product) : null;
  if (!cost) {
    for (const ns of ["product:price", "og:price"]) {
      const price = parsePrice(meta.get(`${ns}:amount`));
      if (price !== null) { cost = { price, currency: parseCurrency(meta.get(`${ns}:currency`)) }; break; }
    }
  }

  return {
    title: text(product?.name) ?? ogTitle ?? pageTitle,
    image: imageUrl(product?.image, url) ?? imageUrl(meta.get("og:image"), url),
    price: cost?.price ?? null,
    currency: cost?.currency ?? null,
    siteName: text(meta.get("og:site_name")),
    url,
  };
}

/* ---------------------------------------------------------------- handler */

export default function handler(req, res) {
  return serveUrl(req, res, async (target) => {
    const page = await fetchPage(target);
    sendJson(res, 200, parseProduct(page.html, page.url));
  });
}
