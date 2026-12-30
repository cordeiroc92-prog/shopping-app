import { STARTER_SUGGESTED, GARMENT_TYPES } from "../data/packing-rows.js";
import { weatherByCity } from "./packing.js";

/* SHARING A TRIP
   Builds the trimmed copy that a shared link shows. It names every field it
   takes, so nothing new on a trip is published by accident, and the database
   refuses any field it doesn't know (trip_share_ok in 006_trip_shares.sql).

   Never in here: notes, what someone owns or is missing, their own photos or
   the names they gave them, items they typed in, documents, toiletries,
   underwear and medication. */

// Clothing rows are always fine to share. Other rows only if they're listed
// here, so a new one stays private until someone decides otherwise.
export const SHARED_GEAR = [
  "s32", "s11", "s16", "o-daypack", "o-hike-socks", "o-binoculars", "o-headlamp", "o-sleeping",
  "o-venue-bag", "o-earplugs", "o-ski-pants", "o-ski-socks", "o-goggles", "o-helmet",
];
const CLOTHES = new Set(STARTER_SUGGESTED.filter((r) => r.category).map((r) => r.id));

export const canShareRow = (row) => CLOTHES.has(row.id) || SHARED_GEAR.includes(row.id);

/* trip: { title, places, startDate, endDate, nights, occasions, days, ended,
           rows: [{ item, qty, group }], extras: [garment], dnu }
   choices: { name, dates }, both off unless someone turns them on. */
export function shareCopy(trip, { name = "", dates = false } = {}) {
  const unused = (id) => (trip.ended && trip.dnu.includes(id) ? { unused: true } : {});
  const items = trip.rows.filter(({ item }) => canShareRow(item)).map(({ item, qty, group }) => ({
    label: item.label, qty: qty || 1, group, ...(item.kind ? { kind: item.kind } : {}), ...unused(item.id),
  }));
  // A piece added from the closet goes in as its type ("Linen shirt"), never
  // under the name its owner gave it. No type, not shared.
  for (const g of trip.extras) {
    const type = g.kind && GARMENT_TYPES.find((t) => t.kind === g.kind);
    if (type) items.push({ label: type.label, qty: 1, group: "Also packed", kind: g.kind, ...unused(g.id) });
  }
  const who = name.trim().slice(0, 40);
  return {
    v: 1,
    title: trip.title.slice(0, 120),
    ...(who ? { name: who } : {}),
    month: trip.startDate.slice(0, 7),
    nights: trip.nights,
    ...(dates ? { start: trip.startDate, end: trip.endDate } : {}),
    past: !!trip.ended,
    places: trip.places,
    plans: trip.occasions,
    weather: weatherByCity(trip.days).map(({ city, hi, lo, days, rainDays, typical }) => ({ city, hi, lo, days, rainDays, typical })),
    items,
  };
}

// Whether a link already shows this copy. The database reorders fields, so
// compare them by name.
export function sameCopy(a, b) {
  if (Array.isArray(a) && Array.isArray(b)) return a.length === b.length && a.every((x, i) => sameCopy(x, b[i]));
  if (a && b && typeof a === "object" && typeof b === "object") {
    const keys = Object.keys(a);
    return keys.length === Object.keys(b).length && keys.every((k) => k in b && sameCopy(a[k], b[k]));
  }
  return a === b;
}

const TOKEN = /^\/t\/([^/]*)\/?$/;
// null: not a shared-trip address. Otherwise the token, "" if it can't be one.
export function sharedTokenFrom(path) {
  const m = path.match(TOKEN);
  return m ? (/^[0-9a-f]{32}$/.test(m[1]) ? m[1] : "") : null;
}
// The address of a shared trip is its key, so it must not reach analytics.
export const hideToken = (url) => url.replace(/\/t\/[^/?#]+/, "/t/shared");
