import { normalizeCategory, resolveColour, inferClimate } from "./scoring.js";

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

// Reads a product page through our own serverless function (api/unfurl.js).
// Same origin, so unlike the calls below it doesn't use API_BASE.
export async function unfurlLink(input) {
  const typed = input.trim();
  const url = /^[a-z][a-z\d+.-]*:/i.test(typed) ? typed : `https://${typed}`;
  const failed = "Couldn't read that page. Check the link and try again.";
  let r, data;
  try {
    r = await fetch(`/api/unfurl?url=${encodeURIComponent(url)}`);
    data = await r.json();
  } catch { throw new Error(failed); }
  if (!r.ok) throw new Error(data?.message || failed);
  return data; // { title, image, price, currency, siteName, url }, nulls where unknown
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
