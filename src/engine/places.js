import { DESTINATIONS } from "../data/places.js";

// Letters and digits only, so "Cancun", "cancún" and "St. Barts" all match.
const plain = (s) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase()
  .replace(/['’.]/g, "").replace(/ø/g, "o").replace(/[^\p{L}\p{N}]+/gu, " ").trim().replace(/\bst\b/g, "saint");

// The words local governments add to a name everyone uses without them.
const core = (s) => plain(s).split(" ").filter((w) => !["city", "town", "municipality", "district", "distrito", "of", "de", "greater"].includes(w)).join(" ") || plain(s);

const INDEX = DESTINATIONS.map((d) => ({ d, name: plain(d.name), also: d.also.map(plain), country: plain(d.country) }));

/* Popular destinations for what someone has typed so far, best first:
   the name itself, then another name for it, then a later word in either
   ("samui"), then the country ("greece", or "athens greece").
   `bias` is the countries already on the trip; they win ties. */
export function matchPlaces(query, bias = [], limit = 6) {
  const q = plain(query);
  if (q.length < 2) return [];
  const asked = q.split(" ");
  const starts = (text, word) => text.split(" ").some((w) => w.startsWith(word));
  const rank = ({ name, also, country }) => {
    if (name === q) return 0.5; // "lima" is Lima, not Limassol
    if (name.startsWith(q)) return 1;
    if (also.some((a) => a.startsWith(q))) return 2;
    if (q.length < 3) return 0;
    const names = [name, ...also];
    if (names.some((n) => asked.every((w) => starts(n, w)))) return 3;
    // At least four letters of a country: "ind" is more likely a city.
    if (country.startsWith(q)) return q.length >= 4 ? 4 : 0;
    return names.some((n) => asked.some((w) => starts(n, w)) && asked.every((w) => starts(n, w) || starts(country, w))) ? 4 : 0;
  };
  return INDEX.map((x) => [rank(x), bias.includes(x.d.countryCode) ? 0 : 1, x.d])
    .filter(([r]) => r > 0)
    .sort((a, b) => a[0] - b[0] || a[1] - b[1])
    .slice(0, limit)
    .map(([, , d]) => d);
}

// Puts popular matches above what the service found, without listing the same
// place twice. Of the rest, an exact name comes before a longer one.
export function mergePlaces(query, popular, found) {
  const q = plain(query);
  const samePlace = (a, b) => Math.abs(a.lat - b.lat) < 0.35 && Math.abs(a.lon - b.lon) < 0.45 &&
    [a.name, ...(a.also || [])].some((n) => core(n) === core(b.name));
  const rest = [];
  for (const p of found) {
    if (!p.name || [...popular, ...rest].some((x) => samePlace(x, p) || x.label === p.label)) continue;
    rest.push(p);
  }
  const exact = (p) => plain(p.name) === q;
  return [...popular, ...rest.filter(exact), ...rest.filter((p) => !exact(p))];
}

// Rough seasons, from the month and how far from the equator a place is.
const inMonths = (lat, months, m) => months.includes(lat >= 0 ? m : ((m + 5) % 12) + 1);
const isWinter = (lat, m) => Math.abs(lat) >= 35 && inMonths(lat, [11, 12, 1, 2, 3], m);
const isSkiing = (lat, m) => inMonths(lat, [12, 1, 2, 3, 4], m);
const isSwimming = (lat, m) => Math.abs(lat) < 30 || inMonths(lat, [5, 6, 7, 8, 9, 10], m);
const WARM_ONLY = ["beach", "watersports"], MILD_ONLY = ["camping", "cycling", "festival"];

// The destination on FLY's list at (or within about 30 km of) a stop.
const nearest = ({ lat, lon, countryCode }) =>
  DESTINATIONS.map((d) => [Math.hypot(d.lat - lat, (d.lon - lon) * Math.cos((lat * Math.PI) / 180)), d])
    .filter(([far, d]) => far < 0.3 && (!countryCode || d.countryCode === countryCode)).sort((a, b) => a[0] - b[0])[0]?.[1];

// Whether suggestions for a stop are about that place, or just general ones.
export const knowsPlace = (stop) => stop.lat != null &&
  (stop.whole ? DESTINATIONS.some((d) => d.countryCode === stop.countryCode) : !!nearest(stop));

// What people do at one place in these months, most typical first.
function plansAt(stop, months) {
  const { lat, countryCode, whole } = stop;
  let plans = nearest(stop)?.plans || [];
  if (whole) {
    // A whole country: whatever its places have most in common.
    const score = new Map();
    DESTINATIONS.filter((d) => d.countryCode === countryCode)
      .forEach((d) => d.plans.forEach((p, i) => score.set(p, (score.get(p) || 0) + 6 - i)));
    plans = [...score].sort((a, b) => b[1] - a[1]).map(([p]) => p);
  }
  const winter = months.every((m) => isWinter(lat, m));
  const fits = plans.filter((p) =>
    p === "snow" ? months.some((m) => isSkiing(lat, m))
    : WARM_ONLY.includes(p) ? months.some((m) => isSwimming(lat, m))
    : !(winter && MILD_ONLY.includes(p)));
  // Skiing leads in season; hiking drops back when the trails are frozen.
  const place = (p) => (p === "snow" ? -1 : winter && p === "hiking" ? 1 : 0);
  return fits.sort((a, b) => place(a) - place(b));
}

/* The plans worth offering first for a trip. Only a suggestion: nothing is
   chosen for anyone, and every other plan stays one tap away.
   stops: [{ lat, lon, countryCode, whole }]. Several stops take turns, so each
   gets its most typical plans in. Somewhere FLY doesn't know gets plans that
   suit most trips; never the beach, because the places service calls inland
   cities coastal. */
export function suggestPlans(stops, start, end, limit = 6) {
  const first = Number(start.slice(5, 7)), last = Number(end.slice(5, 7));
  const months = [first];
  while (months.at(-1) !== last && months.length < 12) months.push((months.at(-1) % 12) + 1);
  const lists = stops.filter((s) => s.lat != null).map((s) => plansAt(s, months));
  const out = new Set();
  for (let i = 0; i < 8; i++) for (const l of lists) if (l[i]) out.add(l[i]);
  if (stops.length === 0) out.add("beach");
  if (out.size < 5) for (const p of ["walking", "dinners", "nights", "pool", "hiking"]) if (out.size < 5) out.add(p);
  return [...out].slice(0, limit);
}
