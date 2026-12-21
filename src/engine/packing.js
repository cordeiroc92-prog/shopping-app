import { OCCASIONS } from "../data/packing-rows.js";

// Rendered as a sentence on the trip header. One occasion shows its note,
// because "Dinner plans · one nicer look" says what will change; several would
// make that line too long, so they just list.
export function occasionSummary(ids) {
  const chosen = OCCASIONS.filter((o) => (ids || []).includes(o.id));
  if (chosen.length === 0) return null;
  if (chosen.length === 1) return `${chosen[0].label} · ${chosen[0].note}`;
  return chosen.map((o) => o.label).join(" · ");
}

// Splits trip days across countries as evenly as possible, giving the remainder
// to the earlier ones. Used as the default until the user adjusts it.
export function evenSplit(total, count) {
  if (count === 0) return [];
  const base = Math.floor(total / count);
  const extra = total % count;
  return Array.from({ length: count }, (_, i) => base + (i < extra ? 1 : 0));
}

// Adapter recommendation by destination. Rather than a 200-row plug table, we
// bucket destinations into the handful of adapter "families" a traveller
// actually shops for. A European (Type C) adapter physically fits the recessed
// Swiss/Italian/Danish/Nordic sockets too, so those all fold into `eu`.
export const PLUG_REGIONS = {
  eu: { types: "C/E/F", label: "European", search: "european travel plug adapter type c" },
  uk: { types: "G", label: "UK-style", search: "uk travel plug adapter type g" },
  us: { types: "A/B", label: "US / Japan-style", search: "us travel plug adapter type a b" },
  au: { types: "I", label: "Australian", search: "australia travel plug adapter type i" },
};

// ISO alpha-2 country code (lowercase, as Geoapify returns) → adapter family.
// Anything not listed falls back to a universal adapter, which is always safe.
export const PLUG_CC = {
  // Continental Europe + Type C/E/F world (Type C fits CH/IT/DK/Nordic sockets)
  al: "eu", ad: "eu", at: "eu", ba: "eu", be: "eu", bg: "eu", hr: "eu", cz: "eu",
  dk: "eu", ee: "eu", fi: "eu", fr: "eu", de: "eu", gr: "eu", hu: "eu", is: "eu",
  it: "eu", xk: "eu", lv: "eu", li: "eu", lt: "eu", lu: "eu", mc: "eu", me: "eu",
  nl: "eu", no: "eu", pl: "eu", pt: "eu", ro: "eu", rs: "eu", sk: "eu", si: "eu",
  es: "eu", se: "eu", ch: "eu", ua: "eu", tr: "eu", by: "eu", ru: "eu", md: "eu",
  mk: "eu", va: "eu", sm: "eu", id: "eu", ma: "eu", tn: "eu", dz: "eu", eg: "eu",
  // Type G
  gb: "uk", ie: "uk", mt: "uk", cy: "uk", gi: "uk", im: "uk", je: "uk", gg: "uk",
  ae: "uk", qa: "uk", om: "uk", kw: "uk", bh: "uk", sa: "uk", sg: "uk", hk: "uk",
  mo: "uk", my: "uk", mv: "uk", lk: "uk", ke: "uk", tz: "uk", ug: "uk", ng: "uk",
  gh: "uk", bn: "uk",
  // Type A/B (North & Central America, Caribbean, Japan, etc.)
  us: "us", ca: "us", mx: "us", gt: "us", bz: "us", sv: "us", hn: "us", ni: "us",
  cr: "us", pa: "us", co: "us", ec: "us", ve: "us", pe: "us", jp: "us", tw: "us",
  bs: "us", do: "us", cu: "us", jm: "us", ky: "us", tc: "us", pr: "us", vi: "us",
  ht: "us", aw: "us", bb: "us", ph: "us", cn: "us",
  // Type I
  au: "au", nz: "au", fj: "au", ck: "au", ws: "au", to: "au", pg: "au", ar: "au",
};

// Builds the adapter checklist row for a trip, from the countries on it.
// One known plug family → a specific adapter; none, mixed, or any unknown
// destination → a universal adapter (never steer someone wrong).
export function adapterEssentialFor(countries) {
  const codes = (countries || []).map((c) => (c.countryCode || "").toLowerCase()).filter(Boolean);
  const universal = {
    label: "Universal travel adapter",
    search: "universal travel adapter worldwide all in one usb",
    note: codes.length ? "covers the plug types on this trip" : "add your destination for the exact plug type",
  };
  if (codes.length === 0) return universal;
  if (codes.some((cc) => !PLUG_CC[cc])) return universal; // an unmapped destination — play it safe
  const regions = [...new Set(codes.map((cc) => PLUG_CC[cc]))];
  if (regions.length !== 1) return universal; // spans multiple plug families
  const r = PLUG_REGIONS[regions[0]];
  return {
    label: `${r.label} power adapter (Type ${r.types})`,
    search: `${r.search} usb`,
    note: "matches the outlets at your destination",
  };
}

// Whether an essential is relevant to this trip's forecast, coast and length.
// Ungated items always show; weather-gated ones stay hidden until the forecast
// loads so we never surface sunscreen and hand cream at the same time.
export function essentialShows(item, conditions, coastalDays, tripDays) {
  if (item.longMin != null && tripDays < item.longMin) return false;
  if (item.coastal && coastalDays === 0) return false;
  if (!conditions) return item.warmMin == null && item.coolMax == null && !item.rain;
  if (item.warmMin != null && conditions.maxHi < item.warmMin) return false;
  if (item.coolMax != null && conditions.minLo > item.coolMax) return false;
  if (item.rain && conditions.rainDays === 0) return false;
  return true;
}

// Decides whether an item is relevant and how many to bring, from REAL weather.
// Previously these were hardcoded arrays; now conditions come from the API, so
// suggestions change with the actual forecast.
// Decide whether a candidate item belongs on THIS trip, how many, and why.
// Driven entirely by the declarative gating fields on the item + the aggregated
// forecast (conditions), so adding a new item never means touching this function.
export function recommendFor(item, conditions, legs, tripDays, occasions) {
  const coastalDays = legs.filter((l) => l.coastal).reduce((s, l) => s + (l.nights || 0), 0);

  const chosen = occasions instanceof Set ? occasions : new Set(occasions || []);

  // Occasion gating comes first and is independent of the forecast: a wedding
  // needs a gown whatever the temperature, and an occasion row should never
  // appear on a trip that hasn't claimed that occasion. Checked before the
  // weather early-return below so these rows don't wait on a forecast they
  // don't depend on.
  if (item.occasions && !item.occasions.some((o) => chosen.has(o))) return { show: false };

  // "Beach days" is context the user gave us, and it outranks the geocoder.
  // Coastal gating normally comes from a stop the places API flagged coastal,
  // which misses the common case: staying inland and driving to a beach for a
  // day. Saying so turns swimwear back on.
  const beachPlans = chosen.has("beach");

  // Quantity: scale with trip length, clamp to the item's sensible range.
  const base = item.perDays ? Math.ceil(tripDays / item.perDays) + (item.spare ? 1 : 0) : null;
  const qty = base != null
    ? Math.min(item.qtyMax != null ? item.qtyMax : 99, Math.max(item.qtyMin != null ? item.qtyMin : 1, base))
    : null;

  const gated = item.warmMin != null || item.coolMax != null || item.rain || item.sun || item.coastal;

  // Weather not loaded yet — show only ungated essentials so we never surface
  // contradictory picks (e.g. a parka and swimwear) before the forecast lands.
  if (!conditions) {
    if (gated) return { show: false };
    return { show: true, qty, reason: item.reason };
  }

  const { maxHi, minLo, rainDays, sunDays } = conditions;

  if (item.warmMin != null && maxHi < item.warmMin) return { show: false };
  if (item.coolMax != null && minLo > item.coolMax) return { show: false };
  if (item.rain && rainDays === 0) return { show: false };
  // Sun gear is relevant when it's sunny — or simply hot, since UV is high near
  // the equator and the coast even under cloud cover.
  if (item.sun && sunDays === 0 && maxHi < 24) return { show: false };
  if (item.coastal && coastalDays === 0 && !beachPlans) return { show: false };

  let reason = item.reason;
  if (item.why === "rain") reason = `rain forecast on ${rainDays} ${rainDays === 1 ? "day" : "days"}`;
  else if (item.why === "coastal") reason = coastalDays > 0
    ? `${coastalDays} coastal ${coastalDays === 1 ? "day" : "days"}, up to ${maxHi}°C`
    : `beach days planned, up to ${maxHi}°C`;
  else if (item.why === "warm") reason = `warm days up to ${maxHi}°C`;
  else if (item.why === "cool") reason = `lows around ${minLo}°C`;

  return { show: true, qty, reason };
}
