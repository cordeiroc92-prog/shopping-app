/**
 * FLY markup snapshots — `node scripts/snapshot.mjs [outDir]`
 *
 * Renders every screen to static HTML and writes one file per screen, so a
 * refactor that claims to change nothing can be diffed against that claim.
 * Default output is baseline/. To compare without touching the baseline:
 *
 *   node scripts/snapshot.mjs /tmp/after && diff -r baseline /tmp/after
 *
 * Same loading approach as scripts/check.mjs: esbuild transforms App.jsx,
 * network/Supabase/analytics/icons are stubbed, react-dom/server renders it.
 *
 * The clock is FROZEN. The demo trip's dates are computed from today at import
 * time, so without this the snapshots would differ from one day to the next.
 */

import { readFileSync, writeFileSync, mkdirSync, rmSync } from "node:fs";
import { join, dirname, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const SRC = join(ROOT, "src", "App.jsx");
const OUT = process.argv[2] ? resolve(process.argv[2]) : join(ROOT, "baseline");

/* ------------------------------------------------------------ frozen clock */

const NOW = Date.parse("2026-01-15T12:00:00Z");
const RealDate = Date;
globalThis.Date = class extends RealDate {
  constructor(...args) { super(...(args.length ? args : [NOW])); }
  static now() { return NOW; }
};

/* ----------------------------------------------- load App.jsx as a module */

const source = readFileSync(SRC, "utf8");

// Inside node_modules so `import "react"` resolves — see scripts/check.mjs.
const dir = join(ROOT, "node_modules", ".fly-snapshot");
rmSync(dir, { recursive: true, force: true });
mkdirSync(dir, { recursive: true });
const stub = (name, body) => {
  const p = join(dir, name);
  writeFileSync(p, body);
  return pathToFileURL(p).href;
};

const icons = stub("icons.mjs", `
  import React from "react";
  const make = (n) => { const C = () => React.createElement("svg", { "data-icon": n }); C.displayName = n; return C; };
  export default new Proxy({}, { get: (_, k) => make(String(k)) });
`);
const analytics = stub("analytics.mjs", `export const track = () => {};`);
const supabase = stub("supabase.mjs", `export const supabase = null; export const supabaseReady = false;`);
const libStub = stub("libstub.mjs", `
  const noop = async () => null;
  export const fetchCloset = noop, pushClosetDiff = noop, adoptLocalCloset = noop,
    fetchClosetPublic = noop, pushClosetPublic = noop,
    fetchTrips = noop, upsertTrip = noop, deleteTrip = noop, adoptLocalTrips = noop,
    fetchLiked = noop, addLiked = noop, removeLiked = noop, adoptLocalLiked = noop,
    fetchTaste = noop, pushTaste = noop,
    fetchGarments = noop, addGarments = noop, updateGarment = noop,
    deleteGarment = noop, adoptLocalGarments = noop,
    fetchShares = async () => [], createShare = noop, updateShare = noop, deleteShare = noop, openShare = noop;
  export const newGarmentId = () => "g-test";
`);

let patched = source
  .replace(/from "@vercel\/analytics"/, `from "${analytics}"`)
  .replace(/from "\.\/lib\/supabase\.js"/, `from "${supabase}"`)
  .replace(/from "\.\/lib\/(closet|trips|taste|garments|shares)\.js"/g, `from "${libStub}"`)
  // The pure modules are real code, not stubs: point at the originals.
  .replace(/from "\.\/((?:data|engine)\/[\w-]+\.js)"/g, (_m, p) =>
    `from "${pathToFileURL(join(ROOT, "src", p)).href}"`)
  .replace(/import \{([^}]*)\} from "lucide-react";/, (_m, names) =>
    `import __icons from "${icons}";\nconst {${names}} = __icons;`);

patched += `
export { TripPlannerScreen, FeedScreen, ClosetScreen, ShelfScreen, ShopTheLook,
         GarmentDetail, LinkResult, Gateway, SetNewPassword, MatchCard };
`;

const { transform } = await import("esbuild");
const { code } = await transform(patched, { loader: "jsx", format: "esm", target: "node18" });
const modPath = join(dir, "App.mjs");
writeFileSync(modPath, code);

const storage = (data = {}) => ({
  getItem: (k) => (k in data ? data[k] : null), setItem() {}, removeItem() {},
});
globalThis.localStorage = storage();
globalThis.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {} });

const React = (await import("react")).default;
const { renderToStaticMarkup } = await import("react-dom/server");
const A = await import(pathToFileURL(modPath).href);

/* ---------------------------------------------------------------- fixtures */

// Written out here rather than read from the app, so the inputs can't drift
// along with the code under test.
const noop = () => {};
const searchItem = { id: "x1", title: "Ribbed scoop-neck tank", store: "Amazon", price: 20, was: 26, color: "#EDE8DE", kind: "tank", tag: "tops", category: "tops", climate: "warm", popular: true };
const deepItem = { ...searchItem, id: "x2", store: "Ecosusi Fashion", sourceUrl: "https://www.awin1.com/pclick.php?p=1&a=1&m=1" };
const liked = [
  searchItem, deepItem,
  { id: "x3", title: "Straight denim", store: "Levi's", price: 98, was: 98, color: "#5B6B8C", kind: "jeans", tag: "bottoms", category: "bottoms", climate: "any" },
];
const garments = [
  { id: "g1", name: "White tank", kind: "tank", category: "tops", climate: "warm", photo: null },
  { id: "g2", name: "Wool coat", kind: "coat", category: "outerwear", climate: "cool", photo: null },
  { id: "g3", name: "", photo: null },
];
const wardrobe = [
  { id: "w-tank", label: "Tank tops / camis", kind: "tank", category: "tops", climate: "warm", qty: 3 },
  { id: "w-jeans", label: "Jeans", kind: "jeans", category: "bottoms", climate: "any", qty: 2, product: liked[2] },
];
const trip = {
  startDate: "2025-09-01", endDate: "2025-09-12",
  countries: [
    { id: "c-it", name: "Italy", label: "Italy", countryCode: "it", lat: 42.6, lon: 12.6, nights: 7 },
    { id: "c-gb", name: "United Kingdom", label: "United Kingdom", countryCode: "gb", lat: 51.5, lon: -0.1, nights: 4 },
  ],
  legs: [
    { id: "rome", city: "Rome", label: "Rome, Italy", country: "Italy", lat: 41.9, lon: 12.5, nights: 3, coastal: false },
    { id: "sorrento", city: "Sorrento", label: "Sorrento, Italy", country: "Italy", lat: 40.6, lon: 14.4, nights: 4, coastal: true },
  ],
  occasions: ["dinners", "work"], extras: ["g2"], dnu: ["g2"],
};
const savedTrips = [{
  id: "t-1", title: "Italy", cities: ["Rome", "Sorrento"], duration: "11 days", dates: "Sep 1 – Sep 12",
  cover: ["#C4A5A0", "#8C6A5B"], palette: ["#3E4A3D"], itemCount: 4, savedAt: NOW,
  trip: { ...trip, notes: "Packed too much.", suggested: [{ id: "s1", packed: true, pieces: ["g1"] }], conditions: { maxHi: 31, minLo: 19, avgHi: 28, rainDays: 1, sunDays: 9 } },
}];

const snapshots = [
  ["TripPlannerScreen",           A.TripPlannerScreen, { pins: [], wardrobe: [], setWardrobe: noop, garments: [] }],
  ["TripPlannerScreen-saved",     A.TripPlannerScreen, { pins: liked, wardrobe, setWardrobe: noop, garments }, { fly_trip_v1: JSON.stringify({ v: 1, ...trip }) }],
  ["TripPlannerScreen-upcoming", A.TripPlannerScreen, { pins: liked, wardrobe, setWardrobe: noop, garments }, { fly_trip_v1: JSON.stringify({ v: 1, ...trip, startDate: "2099-09-01", endDate: "2099-09-12" }) }],
  ["FeedScreen",                  A.FeedScreen,        { liked: [], setLiked: noop }],
  ["FeedScreen-liked",            A.FeedScreen,        { liked, setLiked: noop, savedTrips, focusKind: "tank" }],
  ["ClosetScreen",                A.ClosetScreen,      { garments: [], onAdd: noop, onUpdate: noop, onRemove: noop }],
  ["ClosetScreen-garments",       A.ClosetScreen,      { garments, onAdd: noop, onUpdate: noop, onRemove: noop }],
  ["ShelfScreen-trips",           A.ShelfScreen,       { mode: "trips", liked: [], savedTrips: [], wardrobe: [] }],
  ["ShelfScreen-closet",          A.ShelfScreen,       { mode: "closet", liked: [], savedTrips: [], wardrobe: [] }],
  ["ShelfScreen-you",             A.ShelfScreen,       { mode: "you", liked: [], savedTrips: [], wardrobe: [] }],
  ["ShelfScreen-trips-populated", A.ShelfScreen,       { mode: "trips", liked, savedTrips, wardrobe }],
  ["ShelfScreen-closet-populated", A.ShelfScreen,      { mode: "closet", liked, savedTrips, wardrobe, setWardrobe: noop }],
  ["ShelfScreen-you-populated",   A.ShelfScreen,       { mode: "you", liked, savedTrips, wardrobe, authEmail: "test@example.com" }],
  ["ShopTheLook",                 A.ShopTheLook,       { item: deepItem, liked: [] }],
  ["ShopTheLook-search",          A.ShopTheLook,       { item: searchItem, liked }],
  ["GarmentDetail",               A.GarmentDetail,     { garment: garments[0] }],
  ["GarmentDetail-link",          A.GarmentDetail,     { garment: { id: "g4", name: "Ribbed tank", photo: "https://cdn.shop.example/a.jpg", linkUrl: "https://shop.example/p/1", price: 24.5, currency: "GBP" } }],
  ["LinkResult",                  A.LinkResult,        { page: { title: "Ribbed tank", image: "https://cdn.shop.example/a.jpg", price: 24.5, currency: "GBP", siteName: "Shop", url: "https://shop.example/p/1" } }],
  ["LinkResult-refused",          A.LinkResult,        { page: { title: "Ribbed midi dress", image: null, price: null, currency: null, siteName: null, url: "https://shop.example/ribbed-midi-dress", note: "This shop doesn't let us read its pages." } }],
  ["Gateway",                     A.Gateway,           { onEnter: noop }],
  ["SetNewPassword",              A.SetNewPassword,    { onDone: noop }],
  ["MatchCard",                   A.MatchCard,         { item: searchItem, factors: [{ detail: "matches 2 pieces on your board", weight: 1.6 }], index: 0 }],
  ["MatchCard-deeplink",          A.MatchCard,         { item: deepItem, factors: [{ detail: "a popular pick right now", weight: 1 }], index: 1 }],
  ["App",                         A.default,           {}],
  ["App-guest",                   A.default,           {}, { fly_email: "" }],
];

mkdirSync(OUT, { recursive: true });
for (const [name, Comp, props, stored] of snapshots) {
  globalThis.localStorage = storage(stored);
  const html = renderToStaticMarkup(React.createElement(Comp, props));
  if (html.length < 50) throw new Error(`${name} rendered almost nothing`);
  writeFileSync(join(OUT, `${name}.html`), html);
  console.log(`  ${name}.html  ${html.length}`);
}
console.log(`${snapshots.length} snapshots written to ${OUT}`);
