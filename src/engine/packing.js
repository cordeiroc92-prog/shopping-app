import { OCCASIONS, STARTER_SUGGESTED } from "../data/packing-rows.js";
import { addDays } from "./api.js";

// Rendered as a sentence on the trip header. One occasion shows its note,
// because "Dinner plans · one nicer look" says what will change; several would
// make that line too long, so they just list.
export function occasionSummary(ids) {
  const chosen = OCCASIONS.filter((o) => (ids || []).includes(o.id));
  if (chosen.length === 0) return null;
  if (chosen.length === 1) return `${chosen[0].label} · ${chosen[0].note}`;
  return chosen.map((o) => o.label).join(" · ");
}

// What picking these plans puts on the list, a few names per plan, so a choice
// shows its effect straight away. Weather can still rule the rest out.
export function planAdds(ids, each = 3) {
  const names = (ids || []).flatMap((id) => STARTER_SUGGESTED
    .filter((r) => r.alsoFor?.[id] || (r.occasions?.includes(id) && r.warmMin == null && r.coolMax == null) || (id === "beach" && r.coastal))
    .sort((a, b) => !!b.occasions - !!a.occasions || !!b.category - !!a.category)
    .slice(0, each).map((r) => r.label.toLowerCase()));
  return [...new Set(names)];
}

// Splits trip days across countries as evenly as possible, giving the remainder
// to the earlier ones. Used as the default until the user adjusts it.
export function evenSplit(total, count) {
  if (count === 0) return [];
  const base = Math.floor(total / count);
  const extra = total % count;
  return Array.from({ length: count }, (_, i) => base + (i < extra ? 1 : 0));
}

/* ---------------------------------------------------
   TRIP PLAN: stops and nights
   A trip is stored as countries plus the stops ("legs") inside them. People
   think of it as one list of places, so these functions present it that way and
   write it back. A country with no stops is one approximate block.

   The rule they all keep: nights add up to the trip. They can only exceed it
   when there are more stops than nights, because a stop is at least one night.
--------------------------------------------------- */

// The flat list, in travel order: countries in order, each one's stops inside.
export function planStops(countries, legs) {
  return countries.flatMap((c) => {
    const stops = legs.filter((l) => l.country === c.name);
    if (stops.length === 0) return [{ kind: "country", id: c.id, label: c.name, country: c.name, nights: c.nights || 0 }];
    return stops.map((l) => ({ kind: "leg", id: l.id, label: l.city, country: c.name, nights: l.nights || 0 }));
  });
}

// Fits a list of nights to a new total. An even split stays even; one that
// someone adjusted keeps its shape, and the last stops absorb the difference.
export function fitNights(nights, total) {
  if (nights.length === 0) return [];
  const sum = nights.reduce((a, b) => a + b, 0);
  const wasEven = evenSplit(sum, nights.length).every((n, i) => n === nights[i]);
  if (wasEven) return evenSplit(total, nights.length).map((n) => Math.max(1, n));
  const out = nights.map((n) => Math.max(1, n));
  let diff = total - out.reduce((a, b) => a + b, 0);
  if (diff > 0) out[out.length - 1] += diff;
  for (let i = out.length - 1; i >= 0 && diff < 0; i--) {
    const take = Math.min(out[i] - 1, -diff);
    out[i] -= take;
    diff += take;
  }
  return out;
}

// Moves one night between a stop and its neighbour, so the total can't drift.
export function moveNight(nights, i, dir) {
  const j = i === nights.length - 1 ? i - 1 : i + 1;
  if (j < 0 || nights[i] + dir < 1 || nights[j] - dir < 1) return nights;
  const out = [...nights];
  out[i] += dir;
  out[j] -= dir;
  return out;
}

// Writes a nights list (same order as planStops) back onto countries and legs.
export function applyNights(countries, legs, nights) {
  const byKey = new Map(planStops(countries, legs).map((s, i) => [`${s.kind}:${s.id}`, nights[i]]));
  const nextLegs = legs.map((l) => (byKey.has(`leg:${l.id}`) ? { ...l, nights: byKey.get(`leg:${l.id}`) } : l));
  const nextCountries = countries.map((c) => ({
    ...c,
    nights: byKey.has(`country:${c.id}`)
      ? byKey.get(`country:${c.id}`)
      : nextLegs.filter((l) => l.country === c.name).reduce((n, l) => n + l.nights, 0),
  }));
  return { countries: nextCountries, legs: nextLegs };
}

// Adds a searched place and splits the nights evenly again. Picking a city
// brings its country along; picking a country adds an approximate block.
export function addPlace(countries, legs, place, total, stamp = Date.now()) {
  const name = place.country || place.name;
  if (!name) return { countries, legs };
  const known = countries.some((c) => c.name === name);
  if (place.wholeCountry && known) return { countries, legs };
  const cs = known ? countries : [...countries, {
    id: `c-${stamp}`, name, label: name, countryCode: place.countryCode, lat: place.lat, lon: place.lon, nights: 0,
  }];
  const ls = place.wholeCountry ? legs : [...legs, {
    id: `leg-${stamp}`, city: place.name, label: place.label || place.name, country: name,
    lat: place.lat, lon: place.lon, nights: 0, coastal: !!place.coastal,
  }];
  const count = planStops(cs, ls).length;
  return applyNights(cs, ls, evenSplit(total, count).map((n) => Math.max(1, n)));
}

// Removes a stop. A country goes with its last stop, rather than staying behind
// as an approximate block nobody asked for.
export function removeStop(countries, legs, stop, total) {
  const ls = stop.kind === "leg" ? legs.filter((l) => l.id !== stop.id) : legs;
  const cs = countries.filter((c) =>
    stop.kind === "country" ? c.id !== stop.id : c.name !== stop.country || ls.some((l) => l.country === c.name));
  return applyNights(cs, ls, fitNights(planStops(cs, ls).map((s) => s.nights), total));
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
export function essentialShows(item, conditions, coastalDays, tripDays, occasions = []) {
  if (item.plans?.some((p) => occasions.includes(p))) return true;
  if (item.longMin != null && tripDays < item.longMin) return false;
  if (item.coastal && coastalDays === 0) return false;
  if (!conditions) return item.warmMin == null && item.coolMax == null && !item.rain;
  if (item.warmMin != null && conditions.maxHi < item.warmMin) return false;
  if (item.coolMax != null && conditions.minLo > item.coolMax) return false;
  if (item.rain && conditions.rainDays === 0) return false;
  return true;
}

// The whole trip's weather as one run of days, from each stop's own reply.
// Far-off trips get last year's weather with last year's dates, so days are
// dated from the stop's start, and `typical` says it isn't a forecast.
// segments: [{ label, start, lat, weather }], weather as the planner caches it.
export function tripForecast(segments) {
  const out = { days: [], typical: false, loading: false, failed: [], unplaced: [] };
  for (const s of segments) {
    if (s.lat == null) out.unplaced.push(s.label);
    else if (!s.weather || s.weather === "loading") out.loading = true;
    else if (s.weather === "error") out.failed.push(s.label);
    else {
      if (s.weather.source === "seasonal") out.typical = true;
      const typical = s.weather.source === "seasonal";
      s.weather.days.forEach((d, i) => out.days.push({ ...d, date: addDays(s.start, i), city: s.label, typical }));
    }
  }
  return out;
}

// The weather in words, one entry per stop. For far-off trips only the averages
// and extremes are worth showing: last year's days say nothing about this year's.
const feels = (t) => (t >= 28 ? "hot" : t >= 22 ? "warm" : t >= 15 ? "mild" : t >= 8 ? "cool" : t >= 1 ? "cold" : "freezing");
export const feelOf = (hi, lo) => (feels(hi) === feels(lo) ? `${feels(hi)} days and nights` : `${feels(hi)} days, ${feels(lo)} nights`);
export const typicalByCity = (days) => weatherByCity(days.filter((d) => d.typical));
export function weatherByCity(days) {
  const cities = new Map();
  days.forEach((d) => cities.set(d.city, [...(cities.get(d.city) || []), d]));
  const avg = (list) => Math.round(list.reduce((a, b) => a + b, 0) / list.length);
  return [...cities].map(([city, list]) => {
    const hi = avg(list.map((d) => d.hi)), lo = avg(list.map((d) => d.lo));
    return {
      city, hi, lo, days: list.length, rainDays: list.filter((d) => d.icon === "rain").length,
      max: Math.max(...list.map((d) => d.hi)), min: Math.min(...list.map((d) => d.lo)),
      typical: list.every((d) => !!d.typical), feel: feelOf(hi, lo),
    };
  });
}

export function conditionsFrom({ days, typical }) {
  if (days.length === 0) return null;
  const his = days.map((d) => d.hi);
  return {
    maxHi: Math.max(...his),
    minLo: Math.min(...days.map((d) => d.lo)),
    avgHi: Math.round(his.reduce((a, b) => a + b, 0) / his.length),
    rainDays: days.filter((d) => d.icon === "rain").length,
    sunDays: days.filter((d) => d.icon === "sun").length,
    typical,
  };
}

// A saved trip keeps only what the person did to each row; everything else
// comes from today's list, so a trip saved earlier gains rows added since. A
// trip that's over doesn't: it's a record of what they took.
const ROW_CHOICES = ["packed", "pieces", "haveQty", "out", "tookQty"];
export function mergeRows(saved, current, isOver = false) {
  if (!Array.isArray(saved)) return current;
  const mine = new Map(saved.map((r) => [r.id, r]));
  const known = new Set(current.map((r) => r.id));
  const rows = current.filter((r) => mine.has(r.id) || !isOver).map((r) => {
    const s = mine.get(r.id) || {};
    return { ...r, ...Object.fromEntries(ROW_CHOICES.filter((k) => s[k] !== undefined).map((k) => [k, s[k]])) };
  });
  return [...rows, ...saved.filter((r) => !known.has(r.id))];
}

// Decides whether an item is relevant and how many to bring, from REAL weather.
// Previously these were hardcoded arrays; now conditions come from the API, so
// suggestions change with the actual forecast.
// Decide whether a candidate item belongs on THIS trip, how many, and why.
// Driven entirely by the declarative gating fields on the item + the aggregated
// forecast (conditions), so adding a new item never means touching this function.
//
// A plan can call for a row the weather wouldn't (a swimsuit for a spa in
// January). The weather's own reason wins when both apply.
export function recommendFor(item, conditions, legs, tripDays, occasions) {
  const byWeather = weatherAndOccasions(item, conditions, legs, tripDays, occasions);
  if (byWeather.show || !item.alsoFor) return byWeather;
  const plan = [...(occasions || [])].find((o) => item.alsoFor[o]);
  return plan ? { show: true, qty: quantityFor(item, tripDays), reason: item.alsoFor[plan] } : byWeather;
}

// Scales with trip length, clamped to the item's sensible range.
function quantityFor(item, tripDays) {
  if (!item.perDays) return null;
  const base = Math.ceil(tripDays / item.perDays) + (item.spare ? 1 : 0);
  return Math.min(item.qtyMax ?? 99, Math.max(item.qtyMin ?? 1, base));
}

function weatherAndOccasions(item, conditions, legs, tripDays, occasions) {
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

  const qty = quantityFor(item, tripDays);

  const gated = item.warmMin != null || item.coolMax != null || item.rain || item.sun || item.coastal;

  // Weather not loaded yet — show only ungated essentials so we never surface
  // contradictory picks (e.g. a parka and swimwear) before the forecast lands.
  if (!conditions) {
    if (gated) return { show: false };
    return { show: true, qty, reason: item.reason };
  }

  const { maxHi, minLo, rainDays, sunDays, typical } = conditions;

  if (item.warmMin != null && maxHi < item.warmMin) return { show: false };
  if (item.coolMax != null && minLo > item.coolMax) return { show: false };
  if (item.rain && rainDays === 0) return { show: false };
  // Sun gear is relevant when it's sunny — or simply hot, since UV is high near
  // the equator and the coast even under cloud cover.
  if (item.sun && sunDays === 0 && maxHi < 24) return { show: false };
  if (item.coastal && coastalDays === 0 && !beachPlans) return { show: false };

  let reason = item.reason;
  if (item.why === "rain") reason = typical ? `usually about ${rainDays} rainy ${rainDays === 1 ? "day" : "days"}` : `rain forecast on ${rainDays} ${rainDays === 1 ? "day" : "days"}`;
  else if (item.why === "coastal") reason = coastalDays > 0
    ? `${coastalDays} coastal ${coastalDays === 1 ? "day" : "days"}, up to ${maxHi}°C`
    : `beach days planned, up to ${maxHi}°C`;
  else if (item.why === "warm") reason = `warm days up to ${maxHi}°C`;
  else if (item.why === "cool") reason = `lows around ${minLo}°C`;

  const fewer = item.fewerIfWarm && (conditions.avgHi ?? maxHi) >= 22;
  return { show: true, qty: fewer ? item.qtyMin : qty, reason: fewer ? "for cooler evenings" : reason };
}

/* WHAT YOU TOOK
   Once a trip is over the list is a record, not advice, so only rows someone
   ticked or chose pieces for count. A type FLY never suggested becomes a row of
   its own, with an id that starts "took-". */
export const wasTaken = (row) => !!row.packed || (row.pieces || []).length > 0;
export const takenRow = (type) => ({ id: `took-${type.kind}`, label: type.label, kind: type.kind, category: type.category, climate: type.climate });
// `need` is what FLY suggested: the best guess for a row ticked while packing.
export const takenQty = (row, need = 1) => Math.max(1, (row.pieces || []).length, row.tookQty ?? (row.packed ? need : 0));
// Says how many of a row were taken. None takes it off.
export function setTaken(rows, row, qty) {
  if (qty < 1) {
    return rows.filter((r) => r.id !== row.id || !r.id.startsWith("took-"))
      .map((r) => (r.id === row.id ? { ...r, packed: false, pieces: undefined, tookQty: undefined } : r));
  }
  const taken = { packed: true, tookQty: qty, out: undefined };
  return rows.some((r) => r.id === row.id) ? rows.map((r) => (r.id === row.id ? { ...r, ...taken } : r)) : [...rows, { ...row, ...taken }];
}
