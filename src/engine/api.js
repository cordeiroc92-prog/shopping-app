import { normalizeCategory, resolveColour, inferClimate } from "./scoring.js";
import { siteFromUrl } from "./affiliate.js";

/* ---------------------------------------------------
   DORMANT — kept intentionally, not dead code.
   These helpers powered manual product entry + bulk spreadsheet import.
   The Discover swipe feed replaced that UI, but this logic is the intended
   ingestion path for affiliate product feeds once approved: a feed is just
   structured rows (title/store/price/image/link), which is exactly what
   parseImport + proxied() already handle. Do not delete.
--------------------------------------------------- */

// Routes a raw retailer image URL through the image proxy so it loads inside
// the app despite retailer hotlink/referer protection. Leaves empty values
// and already-proxied URLs untouched so re-imports don't double-wrap.
export const IMAGE_PROXY_BASE = "https://image-proxy-rosy.vercel.app/api/image-proxy?url=";

export function proxied(imageUrl) {
  if (!imageUrl) return "";
  const trimmed = imageUrl.trim();
  if (!trimmed) return "";
  if (trimmed.startsWith(IMAGE_PROXY_BASE)) return trimmed; // already wrapped
  return IMAGE_PROXY_BASE + encodeURIComponent(trimmed);
}

// A garment's photo is either base64 from a camera or a retailer's image URL.
// The second goes through api/image.js, not proxied(): that proxy only accepts
// retailers on its own list, and a pasted link can be from anywhere.
export function garmentPhotoSrc(photo) {
  return /^https?:\/\//i.test(photo || "") ? `/api/image?url=${encodeURIComponent(photo)}` : photo;
}

// A name to start from when the page itself can't be read, taken from the words
// in its address: /us/en/ribbed-midi-dress-p0306731.html → "Ribbed midi dress".
// Empty when the address has no words, only ids. Always editable, never final.
export function nameFromLink(url) {
  let segments;
  try { segments = new URL(url).pathname.split("/"); } catch { return ""; }
  for (const segment of segments.reverse()) {
    let s = segment;
    try { s = decodeURIComponent(segment); } catch {}
    if (/^[a-z]{2}[-_][a-z]{2}$/i.test(s)) continue; // a locale: en-us
    const words = s
      .replace(/\.[a-z]{2,5}$/i, "")
      .split(/[-_+\s]+/)
      .filter((w) => w && !/\d{4}|^[a-z]+\d{2,}/i.test(w)); // product ids
    if (words.filter((w) => /^\p{L}{2,}/u.test(w)).length < 2) continue;
    const name = words.join(" ").slice(0, 120);
    return name[0].toUpperCase() + name.slice(1);
  }
  return "";
}

// "Trench coat - Wikipedia" → "Trench coat". The tail goes only when it IS the
// site's own name: a separator alone proves nothing, and "Wool coat - Navy"
// has to keep its colour.
export function withoutSiteName(title, siteName, url) {
  if (!title) return title;
  const at = Math.max(...[" - ", " | ", " – "].map((sep) => title.lastIndexOf(sep)));
  if (at <= 0) return title;
  const plain = (s) => (s || "").toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
  // en.wikipedia.org → "wikipedia.org" and "wikipedia"; shop.co.uk keeps three.
  const labels = siteFromUrl(url).split(".");
  const suffix = /^(co|com|org|net|ac|gov|edu)$/.test(labels.at(-2)) && labels.at(-1).length === 2 ? 2 : 1;
  const domain = labels.slice(-suffix - 1);
  const tail = plain(title.slice(at + 3));
  const own = [siteName, domain.join("."), domain[0]].map(plain).filter(Boolean);
  return own.includes(tail) ? title.slice(0, at).trim() : title;
}

// Why a page couldn't be read, when the link itself is fine. Plenty of shops
// turn away every automated reader. We don't disguise ourselves to get past
// that; the person finishes the piece by hand and the link is kept.
// Anything not listed (a bad or private address, not a web page) is an error.
const UNREADABLE = {
  refused: "This shop doesn't let us read its pages.",
  timeout: "This shop didn't answer us.",
  unreachable: "This shop didn't answer us.",
  redirects: "This shop doesn't let us read its pages.",
  // Some shops answer 404 to readers they don't like, so it proves nothing.
  gone: "We couldn't open that page. The link may be wrong, or the shop may be turning us away.",
  empty: "That page doesn't say what it's selling.",
};

// Some shops answer "200 OK" with a bot check instead of the product.
const BOT_CHECK = /^(access (to this page has been )?denied|just a moment|attention required|robot check|are you a (human|robot)|pardon our interruption|security check|verify you are human)/i;

// Reads a product page through our own serverless function (api/unfurl.js).
// Same origin, so unlike the calls below it doesn't use API_BASE.
// Returns { title, image, price, currency, siteName, url }, nulls where
// unknown. If the page couldn't be read there is also a `note` saying why, and
// the title is only a suggestion. No price is ever suggested.
export async function unfurlLink(input) {
  const typed = input.trim();
  const url = /^[a-z][a-z\d+.-]*:/i.test(typed) ? typed : `https://${typed}`;
  const failed = "Couldn't read that page. Check the link and try again.";
  let r, data;
  try {
    r = await fetch(`/api/unfurl?url=${encodeURIComponent(url)}`);
    data = await r.json();
  } catch { throw new Error(failed); }

  let reason = r.ok ? null : data?.error;
  if (r.ok && !data.image) {
    if (!data.title) reason = "empty";
    else if (BOT_CHECK.test(data.title)) reason = "refused";
  }
  if (r.ok && !reason) return { ...data, title: withoutSiteName(data.title, data.siteName, data.url) };
  if (!Object.hasOwn(UNREADABLE, reason ?? "")) throw new Error(data?.message || failed);
  return { title: nameFromLink(url), image: null, price: null, currency: null, siteName: null, url, note: UNREADABLE[reason] };
}

/* ---------------------------------------------------
   PLACES + WEATHER API
   Both go through our own proxy so the Geoapify key stays server-side.
--------------------------------------------------- */

export const API_BASE = "https://image-proxy-rosy.vercel.app/api";

export async function searchPlaces(q, type = "city", bias = []) {
  if (!q || q.trim().length < 2) return [];
  const biasParam = bias.length > 0 ? `&bias=${bias.join(",")}` : "";
  const r = await fetch(`${API_BASE}/places?q=${encodeURIComponent(q.trim())}&type=${type}${biasParam}`);
  if (!r.ok) throw new Error(`places ${r.status}`);
  const data = await r.json();
  if (data.error) throw new Error(data.error);
  return Array.isArray(data) ? data : [];
}

export async function fetchWeather(lat, lon, start, end) {
  const r = await fetch(`${API_BASE}/weather?lat=${lat}&lon=${lon}&start=${start}&end=${end}`);
  if (!r.ok) throw new Error(`weather ${r.status}`);
  const data = await r.json();
  if (data.error) throw new Error(data.error);
  return data; // { source: 'forecast'|'seasonal', days: [{date,hi,lo,icon}] }
}

// Real affiliate products. The feed proxy keeps the Awin key server-side and
// returns products already normalised to the app's shape.
export async function fetchFeedProducts() {
  const r = await fetch(`${API_BASE}/feed`);
  if (!r.ok) throw new Error(`feed ${r.status}`);
  const data = await r.json();
  if (data.error) throw new Error(data.error);
  return (data.products || []).map((p) => {
    // Fold the merchant's category wording into the app taxonomy so feed
    // products filter and match alongside everything else.
    const cat = normalizeCategory(p.category);
    return {
      ...p,
      category: cat,
      // Feed colour names are free text ("olive green"); resolve to a hex the
      // matching engine can score against, neutral grey when unknown.
      color: resolveColour(p.colorName || ""),
      tag: cat,
      // Feed products carry no weather signal from the merchant, so scan the
      // title and description for it. Without this every live product would
      // default to "any" and show up on every trip regardless of forecast.
      climate: inferClimate(p.title || p.product_name || p.name, p.description, cat),
    };
  });
}

// --- date helpers ---
export function toISO(d) {
  return d.toISOString().slice(0, 10);
}

export function addDays(iso, n) {
  const d = new Date(iso + "T00:00:00Z");
  d.setUTCDate(d.getUTCDate() + n);
  return toISO(d);
}

export function daysBetween(a, b) {
  return Math.round((new Date(b + "T00:00:00Z") - new Date(a + "T00:00:00Z")) / 86400000);
}

export function prettyDate(iso) {
  return new Date(iso + "T00:00:00Z").toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
}

// Today where the person is. toISO() is UTC, which is already tomorrow on a
// North American evening.
export function localToday(d = new Date()) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

// Over from the day after they come home, by their own clock.
export const isOver = (end, today = localToday()) => !!end && end < today;

// One calendar page. `month` is "2027-01"; `blanks` is how many empty cells come
// before the 1st in a week that starts on Sunday.
export function monthPage(month) {
  const first = new Date(`${month}-01T00:00:00Z`);
  const count = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate();
  return {
    label: first.toLocaleDateString("en-US", { month: "long", year: "numeric", timeZone: "UTC" }),
    blanks: first.getUTCDay(),
    days: Array.from({ length: count }, (_, i) => `${month}-${String(i + 1).padStart(2, "0")}`),
  };
}

export function shiftMonth(month, n) {
  const d = new Date(`${month}-01T00:00:00Z`);
  d.setUTCMonth(d.getUTCMonth() + n);
  return toISO(d).slice(0, 7);
}

// One tap on the trip calendar. `picking` is the end being chosen. The dates
// are a valid trip after every tap, so someone can stop at any point.
export function pickTripDay(picking, day, start, end) {
  if (picking === "end" && day > start) return { start, end: day, picking: null };
  // Leaving on this day, or a "come home" on or before the leave day, which can
  // only mean they're starting again from here.
  return { start: day, end: end > day ? end : addDays(day, Math.max(1, daysBetween(start, end))), picking: "end" };
}
