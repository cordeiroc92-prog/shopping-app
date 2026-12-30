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
