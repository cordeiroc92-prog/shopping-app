/**
 * GET /api/unfurl?url=…  →  { title, image, price, currency, siteName, url }
 *
 * Reads a product page the browser can't (CORS) and returns what the page says
 * about itself. Anything not found is null. A price is never guessed: if the
 * page states several different prices, the answer is null, not the first one.
 *
 * SECURITY: this fetches URLs chosen by strangers, from inside our hosting
 * network. Every hop is checked in two places:
 *   - assertAllowedUrl(): scheme, port, credentials, and literal IP addresses
 *     (Node skips DNS lookup for those, so the lookup guard never sees them)
 *   - guardedLookup(): runs as the socket's own DNS lookup, so the address
 *     that was checked IS the address connected to. Resolving first and then
 *     calling fetch() would resolve twice, and a hostile DNS server can answer
 *     differently the second time.
 * Don't replace this with fetch().
 */

import http from "node:http";
import https from "node:https";
import dns from "node:dns";
import net from "node:net";
import zlib from "node:zlib";

const TIMEOUT_MS = 5000; // the whole request, redirects included
const MAX_REDIRECTS = 3;
const MAX_BYTES = 2 * 1024 * 1024;
const MAX_URL_LENGTH = 2048;

export class UnfurlError extends Error {
  constructor(status, code, message) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

/* --------------------------------------------------------- address policy */

const blocked4 = new net.BlockList();
for (const [addr, bits] of [
  ["0.0.0.0", 8],       // "this network" — 0.0.0.0 reaches localhost on Linux
  ["10.0.0.0", 8],
  ["100.64.0.0", 10],   // carrier-grade NAT, used inside cloud networks
  ["127.0.0.0", 8],
  ["169.254.0.0", 16],  // link-local, including cloud metadata
  ["172.16.0.0", 12],
  ["192.0.0.0", 24],
  ["192.0.2.0", 24],
  ["192.168.0.0", 16],
  ["198.18.0.0", 15],
  ["198.51.100.0", 24],
  ["203.0.113.0", 24],
  ["224.0.0.0", 4],     // multicast
  ["240.0.0.0", 4],     // reserved, broadcast
]) blocked4.addSubnet(addr, bits, "ipv4");

// IPv6 is an allowlist: only global unicast is public. That excludes ::1,
// fc00::/7, fe80::/10, multicast, and the IPv4-mapped and NAT64 forms that
// would otherwise smuggle a private IPv4 address past the list above.
const global6 = new net.BlockList();
global6.addSubnet("2000::", 3, "ipv6");
const blocked6 = new net.BlockList();
blocked6.addSubnet("2001::", 23, "ipv6");    // Teredo and other special use
blocked6.addSubnet("2001:db8::", 32, "ipv6"); // documentation
blocked6.addSubnet("2002::", 16, "ipv6");    // 6to4, embeds an IPv4 address

export function isPublicAddress(address) {
  const family = net.isIP(address);
  if (family === 4) return !blocked4.check(address, "ipv4");
  if (family === 6) return global6.check(address, "ipv6") && !blocked6.check(address, "ipv6");
  return false;
}

// The handler always uses this. It is a parameter only so the checks can run
// the real fetch path against a server on localhost.
const PUBLIC_WEB = {
  addressOk: isPublicAddress,
  portOk: (port) => port === "", // URL drops the default port for the scheme
};

const refuse = () => new UnfurlError(400, "blocked", "That address can't be used.");

export function assertAllowedUrl(raw, base, policy = PUBLIC_WEB) {
  let u;
  try { u = new URL(raw, base); } catch { throw new UnfurlError(400, "bad_url", "That doesn't look like a link."); }
  if (u.protocol !== "https:" && u.protocol !== "http:") {
    throw new UnfurlError(400, "bad_url", "Only http and https links work.");
  }
  if (u.username || u.password || !policy.portOk(u.port)) throw refuse();
  const host = u.hostname.replace(/^\[|\]$/g, "");
  if (net.isIP(host) && !policy.addressOk(host)) throw refuse();
  return u;
}

function guardedLookup(policy) {
  return (hostname, options, cb) => {
    dns.lookup(hostname, { family: options.family || 0, all: true }, (err, addresses) => {
      if (err) return cb(new UnfurlError(502, "unreachable", "Couldn't find that site."));
      // One private answer among public ones is an attack, not a typo.
      if (addresses.length === 0 || !addresses.every((a) => policy.addressOk(a.address))) return cb(refuse());
      if (options.all) return cb(null, addresses);
      cb(null, addresses[0].address, addresses[0].family);
    });
  };
}

/* ------------------------------------------------------------------ fetch */

const DECODERS = {
  gzip: zlib.createGunzip, "x-gzip": zlib.createGunzip,
  deflate: zlib.createInflate, br: zlib.createBrotliDecompress,
};

function requestOnce(u, policy, signal) {
  return new Promise((resolve, reject) => {
    const req = (u.protocol === "https:" ? https : http).request(u, {
      method: "GET",
      agent: false, // never reuse a socket that a different check approved
      lookup: guardedLookup(policy),
      signal,
      headers: {
        "user-agent": "Mozilla/5.0 (compatible; LinkPreview/1.0)",
        accept: "text/html",
        "accept-language": "en",
        "accept-encoding": "gzip, br",
      },
    });
    req.on("error", reject);
    req.on("response", (res) => {
      const { statusCode: status, headers } = res;
      if (status >= 300 && status < 400 && headers.location) {
        res.destroy();
        return resolve({ redirect: headers.location });
      }
      if (status < 200 || status >= 300) {
        res.destroy();
        return reject(new UnfurlError(502, "refused", "That site wouldn't let us read the page."));
      }
      const type = String(headers["content-type"] || "");
      if (type.split(";")[0].trim().toLowerCase() !== "text/html") {
        res.destroy();
        return reject(new UnfurlError(415, "not_html", "That link isn't a web page."));
      }

      const makeDecoder = DECODERS[String(headers["content-encoding"] || "").trim().toLowerCase()];
      const body = makeDecoder ? res.pipe(makeDecoder()) : res;
      const chunks = [];
      let size = 0;
      let done = false;
      const finish = () => {
        if (done) return;
        done = true;
        res.destroy();
        resolve({ html: decode(Buffer.concat(chunks), type) });
      };
      // Counted AFTER decompression, so a small gzip bomb can't expand past
      // the limit. At the limit we stop and parse what we have: the metadata
      // is at the top of the page.
      body.on("data", (chunk) => {
        if (done) return;
        const room = MAX_BYTES - size;
        chunks.push(chunk.length > room ? chunk.subarray(0, room) : chunk);
        size += chunk.length;
        if (size >= MAX_BYTES) finish();
      });
      body.on("end", finish);
      const fail = (err) => { if (!done) { done = true; res.destroy(); reject(err); } };
      body.on("error", fail);
      res.on("error", fail);
      res.on("aborted", () => fail(new UnfurlError(502, "unreachable", "Couldn't reach that page.")));
    });
    req.end();
  });
}

function decode(buffer, contentType) {
  const charset =
    /charset=["']?([\w-]+)/i.exec(contentType)?.[1] ||
    /<meta[^>]+charset=["']?([\w-]+)/i.exec(buffer.subarray(0, 4096).toString("latin1"))?.[1] ||
    "utf-8";
  try { return new TextDecoder(charset).decode(buffer); } catch { return new TextDecoder().decode(buffer); }
}

export async function fetchPage(raw, { policy = PUBLIC_WEB, timeoutMs = TIMEOUT_MS } = {}) {
  const abort = new AbortController();
  let timer;
  // Raced, not just aborted: a hung DNS lookup doesn't respond to the signal.
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => {
      reject(new UnfurlError(504, "timeout", "That page took too long to answer."));
      abort.abort();
    }, timeoutMs);
  });
  const run = async () => {
    let u = assertAllowedUrl(raw, undefined, policy);
    for (let hop = 0; ; hop++) {
      const r = await requestOnce(u, policy, abort.signal);
      if (r.html !== undefined) return { html: r.html, url: u.href };
      if (hop >= MAX_REDIRECTS) throw new UnfurlError(502, "redirects", "That link redirects too many times.");
      u = assertAllowedUrl(r.redirect, u, policy);
    }
  };
  try {
    return await Promise.race([run(), timeout]);
  } catch (err) {
    if (err instanceof UnfurlError) throw err;
    throw new UnfurlError(502, "unreachable", "Couldn't reach that page.");
  } finally {
    clearTimeout(timer);
  }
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

// Plain Node req/res, so Vercel and the Vite dev server can both run it.
export default async function handler(req, res) {
  const send = (status, body) => {
    res.statusCode = status;
    res.setHeader("content-type", "application/json; charset=utf-8");
    res.setHeader("cache-control", "no-store");
    res.end(JSON.stringify(body));
  };
  if (req.method !== "GET") {
    res.setHeader("allow", "GET");
    return send(405, { error: "method", message: "GET only." });
  }
  try {
    const target = new URL(req.url, "http://localhost").searchParams.get("url")?.trim();
    if (!target || target.length > MAX_URL_LENGTH) throw new UnfurlError(400, "bad_url", "Paste a product link.");
    const page = await fetchPage(target);
    send(200, parseProduct(page.html, page.url));
  } catch (err) {
    if (err instanceof UnfurlError) return send(err.status, { error: err.code, message: err.message });
    console.error("[unfurl]", err);
    send(500, { error: "failed", message: "Couldn't read that page." });
  }
}
