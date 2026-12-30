/**
 * FLY regression checks — `npm run check`
 *
 * WHY THIS EXISTS
 * ---------------
 * `vite build` proves the file parses. It does not prove that the feed still
 * fetches, that affiliate links still carry their tracking, that a 14-day trip
 * still asks for 7 tops, or that nobody has nudged a hex in the colour tables
 * the recommendation engine scores against. Every one of those has broken here
 * at least once, silently, with a clean build.
 *
 * That matters most during a redesign. A visual pass can quietly delete a
 * `rel="sponsored"`, move the feed fetch back into a screen, or replace the
 * colour constants with "nicer" values, and nothing will look wrong.
 *
 * NO NEW DEPENDENCIES: esbuild (via Vite) transforms the JSX, react-dom/server
 * renders it. Both are already in node_modules.
 *
 * Run: npm run check        Exit code 0 = green, 1 = something regressed.
 */

import { readFileSync, readdirSync, writeFileSync, mkdirSync, rmSync } from "node:fs";
import { createHash } from "node:crypto";
import { join, dirname } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const SRC = join(ROOT, "src", "App.jsx");

/* ------------------------------------------------------------------ runner */

let pass = 0;
const failures = [];
const groups = [];

function group(name) { groups.push(name); console.log(`\n${name}`); }
function check(label, fn) {
  try {
    const detail = fn();
    pass++;
    console.log(`  ok    ${label}${detail ? `  (${detail})` : ""}`);
  } catch (err) {
    failures.push({ label, message: err.message });
    console.log(`  FAIL  ${label}\n          ${err.message}`);
  }
}
function eq(actual, expected, what = "value") {
  const a = JSON.stringify(actual), b = JSON.stringify(expected);
  if (a !== b) throw new Error(`${what}: expected ${b}, got ${a}`);
  return a.length > 40 ? undefined : String(actual);
}
function ok(cond, msg) { if (!cond) throw new Error(msg); }

/* ----------------------------------------------- load App.jsx as a module */

const source = readFileSync(SRC, "utf8");

// Stub the things a headless render can't have: no network, no Supabase, no
// analytics, and icons as inert SVGs.
//
// These scratch files live inside node_modules, NOT in the OS temp dir: Node
// resolves a module's imports from that module's own location, so `import
// "react"` only works if the file sits under the project. (node_modules is
// already gitignored, so nothing leaks into a commit.)
const dir = join(ROOT, "node_modules", ".fly-check");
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

const srcUrl = (p) => pathToFileURL(join(ROOT, "src", p)).href;

// lucide-react exports named icons; the Proxy above is a default export, so
// rewrite that one import into a namespace destructure.
let patched = source
  .replace(/from "@vercel\/analytics"/, `from "${analytics}"`)
  .replace(/from "\.\/lib\/supabase\.js"/, `from "${supabase}"`)
  .replace(/from "\.\/lib\/(closet|trips|taste|garments|shares)\.js"/g, `from "${libStub}"`)
  // The pure modules are real code, not stubs: point at the originals, so App
  // and the assertions below share one instance of each.
  .replace(/from "\.\/((?:data|engine)\/[\w-]+\.js)"/g, (_m, p) => `from "${srcUrl(p)}"`)
  // [^}]* not [\s\S]*? — the latter starts matching at the FIRST `import {` in
  // the file and swallows every import above this one.
  .replace(/import \{([^}]*)\} from "lucide-react";/, (_m, names) =>
    `import __icons from "${icons}";\nconst {${names}} = __icons;`);

// Expose the components worth asserting on. App.jsx exports only `App`. The pure
// functions and data tables are imported from their own modules below.
patched += `
export { MatchCard, ShopTheLook, FeedScreen, ShelfScreen, ClosetScreen, TripPlannerScreen,
         Gateway, SetNewPassword, GarmentDetail, AddByLink, LinkResult, PackRow, ItemSheet, WeatherStrip, SharedTrip, SharedItem, TookSheet, TripSetup, ShareSheet, SharedLinks, TABS, C };
`;

const { transform } = await import("esbuild");
const { code } = await transform(patched, { loader: "jsx", format: "esm", target: "node18" });
const modPath = join(dir, "App.mjs");
writeFileSync(modPath, code);

// Browser globals the module touches at import time or first render.
globalThis.localStorage = { getItem: () => null, setItem() {}, removeItem() {} };
globalThis.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {} });

const React = (await import("react")).default;
const { renderToStaticMarkup } = await import("react-dom/server");
const A = {
  ...(await import(pathToFileURL(modPath).href)),
  ...(await import(srcUrl("data/catalog.js"))),
  ...(await import(srcUrl("data/packing-rows.js"))),
  ...(await import(srcUrl("engine/affiliate.js"))),
  ...(await import(srcUrl("engine/packing.js"))),
  ...(await import(srcUrl("data/places.js"))),
  ...(await import(srcUrl("engine/places.js"))),
  ...(await import(srcUrl("engine/wardrobe.js"))),
  ...(await import(srcUrl("engine/scoring.js"))),
  ...(await import(srcUrl("engine/share.js"))),
  ...(await import(srcUrl("engine/similar.js"))),
  ...(await import(srcUrl("engine/api.js"))),
};
const render = (Comp, props = {}) => renderToStaticMarkup(React.createElement(Comp, props));

// Runs one component with working state, so a check can press its buttons.
// Static markup only ever shows the first render. Covers useState and useRef.
function mount(Comp, props = {}) {
  const slots = [];
  const internals = React.__SECRET_INTERNALS_DO_NOT_USE_OR_YOU_WILL_BE_FIRED.ReactCurrentDispatcher;
  const all = () => {
    let n = 0;
    const slot = (init) => { const i = n++; if (!(i in slots)) slots[i] = init(); return i; };
    const before = internals.current;
    internals.current = {
      useState: (init) => {
        const i = slot(() => (typeof init === "function" ? init() : init));
        return [slots[i], (v) => { slots[i] = typeof v === "function" ? v(slots[i]) : v; }];
      },
      useRef: (init) => slots[slot(() => ({ current: init }))],
    };
    let tree;
    try { tree = Comp(props); } finally { internals.current = before; }
    const out = [];
    const walk = (node) => {
      if (Array.isArray(node)) return node.forEach(walk);
      if (!node?.props) return;
      out.push(node);
      walk(node.props.children);
    };
    walk(tree);
    return out;
  };
  const words = (node) => [node].flat(Infinity).map((c) => (c?.props ? words(c.props.children) : typeof c === "string" ? c : "")).join("");
  return {
    find: (test) => all().find(test),
    byId: (id) => all().find((e) => e.props.id === id),
    button: (label) => all().find((e) => e.type === "button" && words(e).includes(label)),
  };
}

/* ============================================================ 1. AFFILIATE */

group("Affiliate integrity — this is the revenue, and it breaks silently");

const catalogItem = A.CATALOG.find((i) => i.was && i.was > i.price) || A.CATALOG[0];
const awinItem = { ...catalogItem, id: "awin-test", store: "Ecosusi Fashion",
  sourceUrl: "https://www.awin1.com/pclick.php?p=40974665423&a=2991419&m=23275" };

check("an Awin deep link is tracked AND exact", () => {
  const r = A.buyLinkFor(awinItem);
  eq([r.tracked, r.exact], [true, true], "tracked/exact");
  eq(r.url, awinItem.sourceUrl, "url");
});

check("the Amazon fallback is tracked but NOT exact", () => {
  const r = A.buyLinkFor(catalogItem);
  eq([r.tracked, r.exact], [true, false], "tracked/exact");
  ok(r.url.includes("/s?k="), "fallback should be a keyword search");
});

check("every fallback link carries the Associates tag", () => {
  const missing = A.CATALOG.filter((i) => !A.buyLinkFor(i).url.includes("tag=feellikeyou-20"));
  eq(missing.length, 0, "items missing the tag");
  return `${A.CATALOG.length} catalog items`;
});

check("a tagged search still counts as tracked (drives rel=sponsored)", () => {
  ok(A.buyLinkFor(catalogItem).tracked === true,
    "a tagged Amazon search is a paid link and must be disclosed");
});

check("the outbound CTA is target=_blank + rel=sponsored", () => {
  const html = render(A.ShopTheLook, { item: awinItem });
  ok(html.includes('target="_blank"'), "missing target=_blank");
  ok(/rel="[^"]*sponsored/.test(html), "missing rel=sponsored on a tracked link");
  ok(/noopener/.test(html), "missing noopener");
});

check("the affiliate disclosure sits on the Shop the look screen", () => {
  const html = render(A.ShopTheLook, { item: awinItem });
  ok(/commission/i.test(html), "no commission disclosure near the CTA");
});

group("Price honesty — a price is a claim about the page you land on");

check("hasRealPrice is false for a keyword-search item", () => eq(A.hasRealPrice(catalogItem), false));
check("hasRealPrice is true for a deep-linked product", () => eq(A.hasRealPrice(awinItem), true));
check("hasRealPrice survives junk input", () => eq(A.hasRealPrice(undefined), false));

check("no price is rendered on a non-exact product", () => {
  const html = render(A.ShopTheLook, { item: catalogItem });
  ok(!html.includes(`$${catalogItem.price}`), "a price leaked onto a search-page link");
  ok(!html.includes("line-through"), "a struck-through price leaked onto a search-page link");
  ok(/Find on Amazon/.test(html), "CTA should say Find on Amazon when the link is a search");
});

check("the real price IS rendered on a deep-linked product", () => {
  const html = render(A.ShopTheLook, { item: awinItem });
  ok(html.includes(`$${awinItem.price}`), "a real price went missing");
});

check("the whole feed shows zero struck-through prices", () => {
  const html = render(A.FeedScreen, { liked: [], setLiked() {}, products: A.CATALOG });
  eq((html.match(/line-through/g) || []).length, 0, "strikethroughs");
  return `${A.CATALOG.length} cards`;
});

check("the feed fetch is wired into App, not into a screen", () => {
  // It lived in DiscoverScreen once. That screen left the nav, so the fetch
  // never ran: no product had a sourceUrl and every link in the app was an
  // untracked search. Nothing looked wrong.
  const app = source.slice(source.indexOf("export default function App()"));
  ok(/fetchFeedProducts\s*\(/.test(app), "App no longer calls fetchFeedProducts");
});

/* ======================================================== 2. PACKING ENGINE */

group("Packing engine — the product thesis, in numbers");

const hot = { maxHi: 31, minLo: 24, avgHi: 29, rainDays: 0, sunDays: 9 };
const cold = { maxHi: 8, minLo: 1, avgHi: 5, rainDays: 4, sunDays: 0 };
const coastalLegs = [{ id: "l1", coastal: true, nights: 5 }];
const inlandLegs = [{ id: "l2", coastal: false, nights: 5 }];
const row = (id) => A.STARTER_SUGGESTED.find((i) => i.id === id);

check("a 14-day trip asks for 7 tops", () => {
  eq(A.recommendFor(row("s1"), hot, inlandLegs, 14).qty, 7);
});
check("socks get one per day plus a spare", () => {
  eq(A.recommendFor(row("s21"), hot, inlandLegs, 14).qty, 15);
});
check("quantities clamp to the item's ceiling", () => {
  eq(A.recommendFor(row("s21"), hot, inlandLegs, 60).qty, 16, "qtyMax 16");
});
check("warm items stay hidden on a cold trip", () => {
  eq(A.recommendFor(row("s3"), cold, inlandLegs, 7).show, false, "shorts on an 8°C trip");
});
check("cold items stay hidden on a hot trip", () => {
  eq(A.recommendFor(row("s7"), hot, inlandLegs, 7).show, false, "a winter coat in 31°C");
});
check("swimwear needs a coastal stop", () => {
  eq(A.recommendFor(row("s15"), hot, inlandLegs, 7).show, false, "no coast, no swimwear");
  eq(A.recommendFor(row("s15"), hot, coastalLegs, 7).show, true, "coast, so swimwear");
});
check("rain gear needs rain in the forecast", () => {
  eq(A.recommendFor(row("s10"), hot, inlandLegs, 7).show, false, "dry forecast");
  eq(A.recommendFor(row("s10"), cold, inlandLegs, 7).show, true, "4 rain days");
});
check("gated items are hidden until the forecast lands", () => {
  // Otherwise a parka and a bikini appear together for a second and the list
  // looks broken.
  eq(A.recommendFor(row("s15"), null, coastalLegs, 7).show, false);
  eq(A.recommendFor(row("s19"), null, inlandLegs, 7).show, true, "ungated items still show");
});
check("the rationale line quotes the real forecast", () => {
  const r = A.recommendFor(row("s1"), hot, inlandLegs, 14);
  ok(/31/.test(r.reason), `reason should carry the temperature, got "${r.reason}"`);
});
check("sun gear shows in heat even with no sunny days", () => {
  eq(A.recommendFor(row("s12"), { ...hot, sunDays: 0 }, inlandLegs, 7).show, true, "UV is high under cloud");
});
check("long-trip essentials respect longMin", () => {
  const long = A.STARTER_OTHER.find((i) => i.longMin != null);
  if (!long) return "no longMin rows to test";
  eq(A.essentialShows(long, hot, 0, long.longMin - 1), false, "hidden on a short trip");
  eq(A.essentialShows(long, hot, 0, long.longMin), true, "shown once long enough");
});

group("Trip context — the second axis, alongside weather");

const occRow = (id) => A.STARTER_SUGGESTED.find((i) => i.id === id);

check("occasion rows are hidden when no context is set", () => {
  for (const r of A.STARTER_SUGGESTED.filter((i) => i.occasions)) {
    eq(A.recommendFor(r, hot, inlandLegs, 14, []).show, false, `${r.id} with no context`);
  }
  return A.STARTER_SUGGESTED.filter((i) => i.occasions).length + " occasion rows";
});
check("dinner plans surface a nicer dress and heels", () => {
  eq(A.recommendFor(occRow("o-dress"), hot, inlandLegs, 14, ["dinners"]).show, true);
  eq(A.recommendFor(occRow("o-heels"), hot, inlandLegs, 14, ["dinners"]).show, true);
});
check("dinner plans do NOT surface a black-tie gown", () => {
  eq(A.recommendFor(occRow("o-gown"), hot, inlandLegs, 14, ["dinners"]).show, false);
});
check("an event surfaces the gown, and shares the heels", () => {
  eq(A.recommendFor(occRow("o-gown"), hot, inlandLegs, 14, ["event"]).show, true);
  eq(A.recommendFor(occRow("o-heels"), hot, inlandLegs, 14, ["event"]).show, true, "shared across occasions");
});
check("occasion rows don't wait on the forecast", () => {
  // A wedding needs a gown whatever the temperature. Weather-gated rows are
  // hidden until the forecast lands; these must not be.
  eq(A.recommendFor(occRow("o-gown"), null, inlandLegs, 14, ["event"]).show, true);
});
check("occasion and weather both have to agree", () => {
  // Heeled SANDALS are open-toe: "nice dinner" shouldn't put them on a 5°C
  // city break. Occasion opens the door, the forecast can still close it.
  eq(A.recommendFor(occRow("o-heels"), cold, inlandLegs, 14, ["dinners"]).show, false, "sandals on a cold trip");
  eq(A.recommendFor(occRow("o-heels"), hot, inlandLegs, 14, ["dinners"]).show, true, "sandals on a warm trip");
  // Trousers for a work day are climate-agnostic — they should survive the cold.
  eq(A.recommendFor(occRow("o-trousers"), cold, inlandLegs, 14, ["work"]).show, true, "trousers on a cold trip");
});
check("a Set works as well as an array", () => {
  eq(A.recommendFor(occRow("o-blazer"), hot, inlandLegs, 14, new Set(["work"])).show, true);
});
check("every item for a plan can be shopped", () => {
  // Clothing we don't stock goes to an Amazon search by name; anything else
  // needs its own search words or the Shop link looks for something vague.
  eq(A.STARTER_SUGGESTED.filter((i) => i.occasions && !i.category && !i.search).map((i) => i.id), [], "no search words");
});
check("a plan can call for something the weather wouldn't", () => {
  const says = (id, c, plan) => { const x = A.recommendFor(row(id), c, inlandLegs, 7, plan); return x.show && x.reason; };
  eq(says("s15", cold, []), false); eq(says("s15", cold, ["pool"]), "for the pool or spa", "a spa in winter");
  eq(says("s9", hot, ["sites"]), "to cover your shoulders");
  ok(/lows around/.test(says("s9", cold, ["sites"])), "the weather's own reason comes first");
  eq(says("o-heels", cold, ["nights"]), false, "sandals still wait for warmth");
});
check("picking a plan says what it adds", () => {
  for (const o of A.OCCASIONS) { ok(A.planAdds([o.id]).length > 0, `${o.id} promises nothing`); ok(A.PLAN_GROUPS.includes(o.group), `${o.id} has no group, so nobody can pick it`); }
  ok(A.planAdds(["hiking"]).some((x) => /hiking boots/.test(x)));
});
check("every OCCASIONS entry actually changes the list", () => {
  // An option that adds nothing is a control that lies about doing something.
  // Asserted by effect rather than by mechanism: most contexts add occasion
  // rows, but "Beach days" instead satisfies the coastal gate, and an earlier
  // version of this check only knew about the first mechanism.
  const visible = (occ) =>
    A.STARTER_SUGGESTED
      .filter((i) => A.recommendFor(i, hot, inlandLegs, 14, occ).show)
      .map((i) => i.id)
      .sort()
      .join(",");
  for (const o of A.OCCASIONS) {
    ok(visible([o.id]) !== visible([]), `context "${o.id}" changes nothing about the packing list`);
  }
  return A.OCCASIONS.length + " contexts";
});

check("Beach days turns swimwear on with no coastal stop", () => {
  // The geocoder flags a stop coastal; it can't know you're staying inland and
  // driving to a beach. The user saying so has to outrank it.
  const swim = A.STARTER_SUGGESTED.find((i) => i.id === "s15");
  eq(A.recommendFor(swim, hot, inlandLegs, 14, []).show, false, "inland, no beach plans");
  eq(A.recommendFor(swim, hot, inlandLegs, 14, ["beach"]).show, true, "inland, beach planned");
  const r = A.recommendFor(swim, hot, inlandLegs, 14, ["beach"]);
  ok(!/^0 coastal/.test(r.reason), `reason must not claim 0 coastal days, got "${r.reason}"`);
});
check("the context summary reads as a sentence", () => {
  eq(A.occasionSummary([]), null, "nothing chosen");
  ok(/Dinner plans/.test(A.occasionSummary(["dinners"])), "single occasion shows its note");
  ok(/·/.test(A.occasionSummary(["dinners", "work"])), "multiple occasions join");
});

group("Packing real pieces — the suitcase, not the abstraction");

check("only garments that fit a row are offered", () => {
  // A wool coat must never appear in the picker for tank tops. Same rule as
  // ownedCountFor: kind when both sides have one, category otherwise, always
  // filtered by climate.
  const tankRow = A.STARTER_SUGGESTED.find((i) => i.id === "s1");
  const closet = [
    { id: "g1", kind: "tank", category: "tops", climate: "warm" },
    { id: "g2", kind: "tank", category: "tops", climate: "warm" },
    { id: "g3", kind: "coat", category: "outerwear", climate: "cool" },
  ];
  // closetMatchesFor works on garments unchanged — they carry kind/category/climate.
  const matched = closet.filter((g) => A.ownedCountFor(tankRow, [], [g]) > 0).map((g) => g.id);
  eq(matched, ["g1", "g2"], "matching garments");
});

check("chosen pieces live on the packing row, so they persist", () => {
  // `suggested` is written whole to fly_trip_v1 and into the trip snapshot, so
  // putting garment ids on the row means they survive a refresh and reopen
  // with a saved trip — no new store, no migration.
  ok(/\{ \.\.\.i, pieces: next \}/.test(source), "chosen pieces are no longer stored on the row");
  ok(/trip: \{ startDate, endDate, countries, legs, suggested,/.test(source),
    "the snapshot no longer carries `suggested`, so pieces would not reopen with a trip");
});

check("packed is DERIVED, never stored twice", () => {
  // It was stored alongside the pieces, which meant a row could disagree with
  // its own contents — and pieces added from another screen could never flag
  // the row. Deriving it is what makes the Closet tab entry point possible.
  ok(/const isPacked = \(it\) => \{/.test(source), "isPacked is gone");
  ok(/if \(it\.packed\) return true;/.test(source), "a manual tick no longer wins");
  ok(!/pieces: next, packed/.test(source), "packed is being stored from pieces again");
  // Everything that asks "is this packed" must go through it.
  ok(/packFilter === "find" \? toFind\.includes\(it\) : !isPacked\(it\)/.test(source), "the filter bypasses the derived helper");
  ok(/const packedCount = allItems\.filter\(isPacked\)/.test(source), "the count bypasses isPacked");
});

// One packing row, drawn on its own. `own` is what ownershipByRow says about it.
const packRow = (own, props = {}) => {
  const item = props.item || A.STARTER_SUGGESTED.find((i) => i.id === "s1");
  return render(A.PackRow, { item, rec: { reason: "warm days" }, pieces: [], packed: false,
    own: { need: 1, have: 0, missing: 0, unsure: false, question: { type: A.archetypeFor(item) }, ...own }, ...props });
};
check("a part-packed row isn't crossed off, and says how far along it is", () => {
  // One tank chosen from the closet is something you packed, but the row isn't
  // done: no tick, no strike-through, and it stays under "Not packed".
  const html = packRow({ need: 4 }, { pieces: [{ id: "g1", colour: "#eee" }] });
  ok(/1 of 4 picked from your closet/.test(html), "progress is missing");
  ok(/aria-checked="false"/.test(html) && !/line-through/.test(html), "a half-packed row reads as done");
  ok(/line-through/.test(packRow({ need: 4 }, { packed: true })), "a finished row isn't crossed off");
});

check("what to buy and what to pack stay separate", () => {
  // What to find is ownership-driven and must not move when you pack; picked
  // pieces count up on their own line. Sharing one number once made it jump
  // from "5 more needed" to "6 more to pack" after packing one item.
  const own = { need: 4, have: 1, missing: 3 };
  ok(/Find 3</.test(packRow(own)), "the gap is gone");
  const html = packRow(own, { pieces: [{ id: "g1" }, { id: "g2" }] });
  ok(/Find 3</.test(html) && /2 of 4 picked/.test(html), "choosing pieces moved the number to find");
});

// The whole planner, opened on a saved trip. Static, so no forecast arrives and
// only the rows that never wait for one are listed.
function plannerWith(trip, garments = [], wardrobe = []) {
  const saved = { v: 1, startDate: "2099-01-01", endDate: "2099-01-05", countries: [{ id: "c", name: "Austria", nights: 4 }],
    legs: [{ id: "l", city: "Vienna", country: "Austria", lat: 48, lon: 16, nights: 4 }], ...trip };
  const before = globalThis.localStorage;
  globalThis.localStorage = { ...before, getItem: (k) => (k === "fly_trip_v1" ? JSON.stringify(saved) : null) };
  try { return render(A.TripPlannerScreen, { pins: [], wardrobe, setWardrobe() {}, garments }); } finally { globalThis.localStorage = before; }
}
check("nothing in your closet is refused", () => {
  // A packing list that won't let you pack your own shoes has the relationship
  // backwards. FLY's list is a suggestion, not a whitelist — anything with no
  // matching row packs as an extra instead of being greyed out.
  ok(!/disabled=\{!row\}/.test(source), "the closet picker disables unmatched garments again");
  ok(/setExtras\(\(cur\) => \(cur\.includes\(g\.id\) \? cur\.filter/.test(source),
    "unmatched garments no longer route to extras");
  ok(/>Sun top</.test(plannerWith({ extras: ["x1"] }, [{ id: "x1", name: "Sun top", category: "tops" }])),
    "extras have nowhere to appear in the packing list");
});

check("extras are counted, not invisible", () => {
  // The Packed count read 0 directly above a shoe the user had just packed.
  const count = (html) => /<b>(\d+) of (\d+)<\/b> packed/.exec(html).slice(1).map(Number);
  const [packed, total] = count(plannerWith({}));
  eq(packed, 0);
  eq(count(plannerWith({ extras: ["x1"] }, [{ id: "x1", name: "Sun top", category: "tops" }])), [1, total + 1]);
});

check("an extra reads as a packed item, not decoration", () => {
  // It's a packing list item, so it's an ordinary ticked row among the others.
  const html = plannerWith({ extras: ["x1"] }, [{ id: "x1", name: "Sun top", category: "tops" }]);
  ok(/Added from your closet/.test(html), "extras lost their attribution line");
  ok(/aria-checked="true" aria-label="Sun top, packed"/.test(html), "extras are no longer shown as ticked");
  ok(/aria-label="Remove Sun top from the trip"/.test(html), "extras are no longer removable");
});

check("extras and DNU persist with the trip", () => {
  ok(/savedTripId, occasions, extras, dnu \}/.test(source), "extras/dnu are not written to fly_trip_v1");
  ok(/tripDays, occasions, extras, dnu \}/.test(source), "extras/dnu are not in the saved trip snapshot");
});

check("an uncategorised garment says why it didn't match", () => {
  // "Not needed for this trip" was wrong AND unhelpful: the real reason is that
  // the garment has no category yet, which the user can fix.
  ok(/set a category to match it/.test(source), "the unmatched reason is no longer actionable");
  ok(!/not needed for this trip/.test(source), "the misleading label is back");
});

check("a deleted photo can't leave a dangling thumbnail", () => {
  ok(/\.map\(\(id\) => garments\.find\(\(g\) => g\.id === id\)\)\s*\n?\s*\.filter\(Boolean\)/.test(source),
    "chosen pieces are not filtered against live garments");
});

group("DNU and the export — the artifact r/HerOneBag already makes by hand");

const day = (n) => A.addDays(A.localToday(), n);
const over = { startDate: day(-9), endDate: day(-2) };
const ticked = (...ids) => A.STARTER_SUGGESTED.map((r) => (ids.includes(r.id) ? { ...r, packed: true } : r));
const topPiece = { id: "g1", name: "Sun top", kind: "tank", category: "tops", climate: "warm" };

check("asking what went unused waits until the trip is over", () => {
  // "Did not use" has no answer in the future tense, and asking while someone
  // is still packing is noise.
  const ended = plannerWith({ ...over, suggested: ticked("s26"), extras: ["g1"] }, [topPiece]);
  ok(/Didn(&#x27;|')t use/.test(ended) && /What you took/.test(ended), "a finished trip doesn't ask");
  ok(!/Didn(&#x27;|')t use/.test(plannerWith({ suggested: ticked("s26") })) && !/Didn(&#x27;|')t use/.test(packRow({})), "it asks while still packing");
  eq([A.isOver("2027-01-09", "2027-01-10"), A.isOver("2027-01-10", "2027-01-10"), A.isOver("")], [true, false, false], "the last day still counts as the trip");
});

check("a finished trip shows only what was taken", () => {
  const html = plannerWith({ ...over, suggested: ticked("s26", "s11"), extras: ["g1"] }, [topPiece]);
  ok(/>Jeans/.test(html) && /Compact umbrella/.test(html) && /Sun top/.test(html), "something taken is missing");
  ok(!/Warm coat|Knit sweaters|Long-sleeve/.test(html), "it lists things that were only suggested");
  ok(!/To find|Not packed|Check them|Got these|packed<\/div>/.test(html), "it still talks as if they're about to leave");
  ok(/Only 3 items are ticked/.test(html) && /Nothing is ticked/.test(plannerWith(over)), "no prompt to complete the list");
});

check("a past trip can be added, and only a past one", () => {
  const empty = render(A.TripPlannerScreen, { pins: [], wardrobe: [], setWardrobe() {}, garments: [] });
  ok(/Add a trip you(&#x27;|')ve already been on/.test(empty), "no way to add one");
  const base = { guided: true, stops: [{ kind: "leg", id: "1", label: "Rome", country: "Italy", nights: 7 }], total: 7, startDate: day(-14), endDate: day(-7), occasions: [], plansFor: {} };
  const past = render(A.TripSetup, { ...base, past: "only" });
  ok(/Where did you go\?/.test(past) && /What did you do there\?/.test(past) && /Came home/.test(past) && /Next: what you took/.test(past));
  ok(/Where and when\?/.test(render(A.TripSetup, base)) && /Next: what you own/.test(render(A.TripSetup, base)), "planning a new trip changed");
});

check("a link shared before a trip doesn't claim it was packed", () => {
  const plan = { month: "2027-01", nights: 7, past: false, title: "Vienna", items: [] };
  eq([A.plannedTripIsOver(plan, "2027-02-07"), A.plannedTripIsOver(plan, "2027-02-08"), A.plannedTripIsOver({ ...plan, end: "2027-01-13" }, "2027-01-14"), A.plannedTripIsOver({ ...plan, past: true }, "2028-01-01")], [false, true, true, false]);
  ok(/What I planned to pack/.test(render(A.SharedTrip, { trip: { ...plan, month: "2020-01" } })));
});

check("DNU covers extras too, not just suggested rows", () => {
  // The Iceland post marked DNU on exactly this kind of item — flip flops, a
  // water bottle — none of which any engine suggested.
  const html = plannerWith({ ...over, suggested: ticked("s26"), extras: ["g1"], dnu: ["g1"] }, [topPiece]);
  eq((html.match(/aria-pressed="(true|false)"[^>]*>Didn/g) || []).map((m) => m.includes('"true"')).sort(), [false, true], "rows and extras can both be marked");
});

check("the export states the facts a packing post needs", () => {
  const b = source.slice(source.indexOf("const buildExport"), source.indexOf("const buildExport") + 2600);
  ok(/lines\.push\(tripTitle\)/.test(b), "no destination");
  ok(/prettyDate\(startDate\)/.test(b), "no dates");
  ok(/conditions\.minLo\}–\$\{conditions\.maxHi\}°C/.test(b), "no forecast — the one thing these posts always omit");
  ok(/occasionSummary\(occasions\)/.test(b), "no trip context");
  ok(/CLOTHING/.test(b) && /EVERYTHING ELSE/.test(b), "not grouped");
  ok(/isDnu\(id\) \? "  DNU" : ""/.test(b), "DNU is not marked against items");
});

check("the export is text, not an image", () => {
  // The posts that do this well use a spreadsheet. Text pastes into Reddit,
  // Notes or a message with no account and no download.
  ok(/readOnly\s*\n?\s*value=\{text\}/.test(source), "the export is no longer a selectable textarea");
  ok(/navigator\.clipboard\.writeText\(text\)/.test(source), "no copy action");
});

group("Ownership — photographs beat swipes");

const tankArch = A.WARDROBE_ARCHETYPES.find((a) => a.kind === "tank");
check("archetype quantities count when there are no photos", () => {
  eq(A.ownedCountFor(row("s1"), [{ ...tankArch, qty: 3 }], []), 3);
});
check("real garments override the archetype estimate", () => {
  // Not 3 + 2 = 5. Someone who swiped "about 3" and then photographed 2 owns 2.
  const garments = [
    { id: "g1", kind: "tank", category: "tops", climate: "warm" },
    { id: "g2", kind: "tank", category: "tops", climate: "warm" },
  ];
  eq(A.ownedCountFor(row("s1"), [{ ...tankArch, qty: 3 }], garments), 2);
});
check("a garment of the wrong kind doesn't satisfy a row", () => {
  eq(A.ownedCountFor(row("s1"), [], [{ id: "g3", kind: "coat", category: "outerwear", climate: "cool" }]), 0);
});

group("Plug adapters");

check("a single-region trip gets that region's adapter", () => {
  const r = A.adapterEssentialFor([{ countryCode: "it" }, { countryCode: "fr" }]);
  ok(/European/i.test(r.label), `expected a European adapter, got "${r.label}"`);
});
check("a multi-region trip falls back to universal", () => {
  const r = A.adapterEssentialFor([{ countryCode: "it" }, { countryCode: "gb" }]);
  ok(/Universal/i.test(r.label), `expected universal, got "${r.label}"`);
});
check("an unmapped destination falls back to universal", () => {
  const r = A.adapterEssentialFor([{ countryCode: "zz" }]);
  ok(/Universal/i.test(r.label), "an unknown country must not get a confident wrong answer");
});

/* ================================================ 3. COLOUR / TASTE TABLES */

group("Garment-colour data — a hex edit here degrades ranking with no error");

// These tables feed colorDistance() and scoreAgainstBoard(). Changing a hex
// changes which products get recommended, and nothing throws, nothing looks
// wrong, the results are just quietly worse. So they're pinned by hash.
// If you INTENTIONALLY change one, update the hash in the same commit.
const hash = (v) => createHash("sha256").update(JSON.stringify(v)).digest("hex").slice(0, 12);
const PINNED = {
  SWATCHES: "6fcd9c011ed9",
  COLOUR_WORD_MAP: "ef366f6470d5",
  CLOSET_COLORS: "ff419bf19f35",
  CATALOG_COLOURS: "07091f0d5330",
};
const actualHashes = {
  SWATCHES: hash(A.SWATCHES),
  COLOUR_WORD_MAP: hash(A.COLOUR_WORD_MAP),
  CLOSET_COLORS: hash(A.CLOSET_COLORS),
  CATALOG_COLOURS: hash(A.CATALOG.map((i) => [i.id, i.color])),
};

for (const [name, expected] of Object.entries(PINNED)) {
  check(`${name} is unchanged`, () => {
    if (expected.startsWith("__")) {
      throw new Error(`not pinned yet — paste this into PINNED.${name}: "${actualHashes[name]}"`);
    }
    eq(actualHashes[name], expected, name);
  });
}

check("colorDistance still behaves like a distance", () => {
  eq(A.colorDistance("#FFFFFF", "#FFFFFF"), 0, "identical colours");
  ok(A.colorDistance("#000000", "#FFFFFF") > A.colorDistance("#000000", "#333333"),
    "further apart should score further apart");
});
check("free-text colour names still resolve", () => {
  ok(/^#/.test(A.resolveColour("olive green")), "merchant colour names must resolve to a hex");
});
check("climate inference still reads titles", () => {
  eq(A.inferClimate("Packable rain jacket", "waterproof shell", "outerwear"), "rain");
});
check("scoreAgainstBoard never counts Amazon as a liked store", () => {
  const board = [{ ...catalogItem, store: "Amazon" }];
  const r = A.scoreAgainstBoard({ ...A.CATALOG[1], store: "Amazon" }, board);
  ok(!r.factors.some((f) => /already like Amazon/i.test(f.detail)),
    "Amazon is a marketplace, not a taste signal");
});

/* ========================================================= 4. EVERY SCREEN */

group("Every screen renders");

const screens = [
  ["Trips",          A.TripPlannerScreen, { pins: [], wardrobe: [], setWardrobe() {}, garments: [] }],
  ["Feed",           A.FeedScreen,        { liked: [], setLiked() {}, products: A.CATALOG }],
  ["Closet",         A.ClosetScreen,      { garments: [], onAdd() {}, onUpdate() {}, onRemove() {} }],
  ["You",            A.ShelfScreen,       { mode: "you", liked: [], savedTrips: [], wardrobe: [] }],
  ["You / closet",   A.ShelfScreen,       { mode: "closet", liked: [], savedTrips: [], wardrobe: [] }],
  ["You / trips",    A.ShelfScreen,       { mode: "trips", liked: [], savedTrips: [], wardrobe: [] }],
  ["Shop the look",  A.ShopTheLook,       { item: awinItem, liked: [] }],
  ["Garment detail", A.GarmentDetail,     { garment: { id: "g1", name: "", photo: null } }],
  ["Gateway",        A.Gateway,           { onEnter() {} }],
  ["Set password",   A.SetNewPassword,    { onDone() {} }],
  ["App root",       A.default,           {}],
];
for (const [name, Comp, props] of screens) {
  check(`${name} renders`, () => {
    const html = render(Comp, props);
    ok(html.length > 50, "rendered almost nothing");
    return `${html.length} chars`;
  });
}

check("a signed-out visitor gets the Gateway, not the app", () => {
  const html = render(A.default, {});
  ok(/Browse without an account/.test(html), "the landing page lost its guest path");
});

/* ============================================================== 5. LAYOUT */

group("Layout contract — the classes the media query depends on");

check("the app shell and both navs are present", () => {
  globalThis.localStorage = { getItem: (k) => (k === "fly_email" ? "" : null), setItem() {}, removeItem() {} };
  const html = render(A.default, {});
  globalThis.localStorage = { getItem: () => null, setItem() {}, removeItem() {} };
  for (const c of ["fly-shell", "fly-main", "fly-rail", "fly-bottom-nav"]) {
    ok(new RegExp(`class="[^"]*${c}`).test(html), `missing .${c}`);
  }
  ok(!/class="fly-page"/.test(html), "the app must not use the gateway's page class");
});

check("the media query can actually hide what it targets", () => {
  // Inline styles beat stylesheets. The bottom tab bar carried an inline
  // display:flex, so `.fly-bottom-nav { display: none }` at >=1024px did
  // nothing and the phone tab bar rendered underneath the desktop rail.
  // Neither a static render nor jsdom evaluates media queries, so this is
  // asserted at the source: anything the breakpoint switches off must not set
  // `display` inline.
  const css = source.match(/const GLOBAL_STYLES = `([\s\S]*?)`;/)[1];
  const desktop = css.slice(css.indexOf("@media (min-width: 1024px)"));
  const hidden = [...desktop.matchAll(/\.([\w-]+)\s*\{[^}]*display:\s*none/g)].map((m) => m[1]);
  ok(hidden.length > 0, "the desktop block no longer hides anything — did the breakpoint move?");
  for (const cls of hidden) {
    const el = new RegExp(`className="[^"]*\\b${cls}\\b[^"]*"[^>]*?style=\\{\\{[^}]*display:`, "s");
    ok(!el.test(source), `.${cls} is hidden by the media query but sets display inline, which wins`);
  }
  return hidden.map((c) => "." + c).join(", ");
});

check("every row still leads to the shop, but only a real gap asks", () => {
  // Owning enough tops doesn't stop anyone wanting new ones, so every item can
  // be shopped from its own sheet. The list itself only says "Find" for
  // something FLY was told is missing.
  const own = (o) => ({ need: 4, have: 0, missing: 0, unsure: false, ...o });
  ok(/Find 4</.test(packRow(own({ missing: 4 }))), "a gap has no button");
  ok(!/Find|Got/.test(packRow(own({ have: 4 }))), "a covered row asks for something");
  const item = A.STARTER_SUGGESTED.find((i) => i.id === "s1");
  const question = A.ownedQuestions([{ item, need: 4 }], [], [], {})[0];
  const sheet = (o, shopping) => render(A.ItemSheet, { item, rec: { reason: "warm" }, own: { ...own(o), question }, options: [], matches: [], shopping });
  ok(/See pieces to shop/.test(sheet({ have: 4 })) && !/Search Amazon/.test(sheet({ have: 4 })), "a covered item has no way to the shop");
  ok(/Search Amazon/.test(sheet({ missing: 4 })) && /rel="sponsored/.test(sheet({ missing: 4 })), "a gap doesn't show where to find it");
});

check("shopping for a row stays in Trips and reports itself", () => {
  // It jumped straight to the Feed for a while. Packing is a task; losing your
  // place in the list to browse is the wrong direction for a gap.
  ok(/onFind=\{\(\) => openShopping\(item\)\}/.test(source), "the row no longer opens its own sheet");
  ok(/surface: "packing", kind: item\.kind \|\| "unknown", covered: owned\.get\(item\.id\)\.missing === 0/.test(source),
    "it no longer reports itself as a packing find_it");
  ok(/m\.item\.kind === openItem\.kind/.test(source), "gloves could be answered with sunglasses");
});

check("the picker offers Browse more as the way to the Feed", () => {
  ok(/Browse more in the Feed/.test(source), "no escape hatch from the shortlist");
  ok(/surface: "browse_more"/.test(source), "browse_more is not distinguishable from a row tap");
});

check("the packing filter needs a trip to exist", () => {
  // "Everything else" essentials are ungated, so allItems was 28 on a blank
  // canvas and the All/Packed/Needed control rendered above an empty state.
  ok(/\{timeline\.length > 0 && allItems\.length > 0 && \(/.test(source),
    "the filter no longer waits for an itinerary");
});

check("the gateway uses .fly-page and NEVER .fly-shell", () => {
  // It shared .fly-shell once. When that became flex-direction: row for the
  // desktop rail, the landing page laid its hero, feature cards and sign-in
  // card out side by side.
  const html = render(A.Gateway, { onEnter() {} });
  ok(/class="fly-page"/.test(html), "gateway lost .fly-page");
  ok(!/class="fly-shell"/.test(html), "gateway must not inherit the app shell's layout");
});

check("full-screen sheets carry .fly-sheet", () => {
  ok(/class="fly-sheet"/.test(render(A.ShopTheLook, { item: awinItem })), "Shop the look");
  ok(/class="fly-sheet"/.test(render(A.GarmentDetail, { garment: { id: "g", photo: null } })), "Garment detail");
});

check("feed titles are clamped to two lines", () => {
  // Unclamped titles made card heights alternate and every CTA sat at a
  // different height down the grid.
  const html = render(A.FeedScreen, { liked: [], setLiked() {}, products: A.CATALOG });
  ok(/-webkit-line-clamp:2/.test(html), "the two-line title clamp is gone");
  ok(/-webkit-box-orient:vertical/.test(html), "line-clamp needs box-orient to work");
});

check("feed photos are in a definite box, not sized by their own ratio", () => {
  const html = render(A.FeedScreen, { liked: [], setLiked() {}, products: A.CATALOG });
  ok(/position:absolute/.test(html), "photos need an absolutely positioned box or they overflow");
});

check("starting a trip enters guided setup, from either place", () => {
  // The first-run button once opened the itinerary with `guided` still false,
  // so the brand-new user — the only person the two-step setup exists for —
  // never saw it. Nothing looked broken.
  ok(/const startTripAt = \(place\) => \{[\s\S]{0,420}setGuided\(true\); setShowItinerary\(true\);/.test(source), "the empty Trips tab");
  ok(/<TripStart onPick=\{startTripAt\} \/>/.test(source), "the empty Trips tab no longer starts a trip");
  const html = render(A.TripPlannerScreen, { pins: [], wardrobe: [], setWardrobe() {}, garments: [], startPlace: A.QUICK_PLACES[0] });
  ok(/Step 1 of 2/.test(html) && /Canc\u00fan/.test(html), "a place from the landing page doesn't open step 1");
  ok(/setGuided\(true\);\s*\n\s*setShowItinerary\(true\);/.test(source), "startFreshTrip no longer turns on guided mode");
});

check("the landing page opens on a trip, with sign-in one tap away", () => {
  const trip = render(A.Gateway, { onEnter() {} });
  ok(/Where are you going\?/.test(trip), "no place search");
  ok(!/type="password"/.test(trip), "the account form is back in the way");
  ok(/>Sign in</.test(trip), "no way to sign in");
  ok(/type="password"/.test(render(A.Gateway, { onEnter() {}, startOn: "account" })), "the account form is gone");
});

group("Planning a trip");

const place = (name, country, extra = {}) => ({ name, country, countryCode: "xx", lat: 1, lon: 2, label: `${name}, ${country}`, ...extra });
const nightsOf = (p) => A.planStops(p.countries, p.legs).map((x) => x.nights);

check("nights always add up to the trip", () => {
  let p = A.addPlace([], [], place("Lisbon", "Portugal"), 7, 1);
  eq(nightsOf(p), [7], "the first stop gets every night");
  p = A.addPlace(p.countries, p.legs, place("Rome", "Italy"), 7, 2);
  p = A.addPlace(p.countries, p.legs, place("Porto", "Portugal"), 7, 3);
  eq(A.planStops(p.countries, p.legs).map((x) => x.label), ["Lisbon", "Porto", "Rome"], "stops group by country");
  eq(nightsOf(p), [3, 2, 2], "adding re-splits evenly");
  const n = A.moveNight(nightsOf(p), 0, 1);
  eq(n, [4, 1, 2], "a night moves to a neighbour");
  eq(A.moveNight(n, 0, 1), [4, 1, 2], "a stop can't drop below one night");
  eq(A.moveNight([7], 0, 1), [7], "one stop has nowhere to take a night from");
  p = A.applyNights(p.countries, p.legs, n);
  eq(p.countries.map((c) => c.nights), [5, 2], "country nights follow their stops");
  p = A.removeStop(p.countries, p.legs, { kind: "leg", id: "leg-2", country: "Italy" }, 7);
  eq(p.countries.map((c) => c.name), ["Portugal"], "a country leaves with its last stop");
  eq(nightsOf(p).reduce((a, b) => a + b), 7, "removing hands the nights back");
});

check("changing dates keeps a split someone adjusted", () => {
  eq(A.fitNights([4, 3], 10), [5, 5], "an even split stays even");
  eq(A.fitNights([5, 2], 10), [5, 5], "extra nights go to the last stop");
  eq(A.fitNights([5, 2], 4), [3, 1], "lost nights come off the end, never below one");
  eq(A.fitNights([1, 1, 1], 2), [1, 1, 1], "more stops than nights still gives each one");
});

check("popular destinations come first, islands and regions included", () => {
  const top = (q, bias) => A.matchPlaces(q, bias)[0]?.label;
  eq(["porto", "athens", "bali", "Vancouver", "cancun", "santor", "samui", "st barts", "firenze", "NYC", "Athens, Greece", "tromso", "cote dazur"].map((q) => top(q)),
    ["Porto, Portugal", "Athens, Greece", "Bali, Indonesia", "Vancouver, Canada", "Cancún, Mexico", "Santorini, Greece", "Koh Samui, Thailand", "Saint Barts, Saint Barthélemy", "Florence, Italy", "New York, United States", "Athens, Greece", "Tromsø, Norway", "Nice, France"]);
  ok(A.matchPlaces("greece").every((d) => d.country === "Greece") && A.matchPlaces("greece").length > 3, "a country lists its places");
  eq([A.matchPlaces("p"), A.matchPlaces("springfield"), A.matchPlaces("")], [[], [], []]);
  eq([top("vic"), top("san", ["cr"])], ["Victoria, Canada", "San José, Costa Rica"], "countries already on the trip win ties");
});
check("the service adds to popular places without repeating them", () => {
  const at = (name, country, lat, lon) => ({ name, country, lat, lon, label: `${name}, ${country}` });
  const merged = (q, found) => A.mergePlaces(q, A.matchPlaces(q), found).map((p) => p.label);
  eq(merged("phuket", [at("Phuket City Municipality", "Thailand", 7.89, 98.39), at("Pa Tong", "Thailand", 7.9, 98.3)]), ["Phuket, Thailand", "Pa Tong, Thailand"]);
  eq(merged("athens", [at("Athens", "United States", 33.96, -83.38), at("Athens", "Greece", 37.98, 23.73)]), ["Athens, Greece", "Athens, United States"], "the other Athens is still there");
  eq(merged("zadar", [at("Zadarska", "Croatia", 1, 1), at("Zadar", "Croatia", 44.1, 15.2), at("Zadar", "Croatia", 44.1, 15.2)]), ["Zadar, Croatia", "Zadarska, Croatia"], "exact name first, duplicates dropped");
});
check("every destination is complete", () => {
  const bad = A.DESTINATIONS.filter((d) => !d.name || !d.country || !/^[a-z]{2}$/.test(d.countryCode) || !(Math.abs(d.lat) <= 90) || !(Math.abs(d.lon) <= 180) || typeof d.coastal !== "boolean");
  eq(bad.map((d) => d.label), []);
  eq(new Set(A.DESTINATIONS.map((d) => d.id)).size, A.DESTINATIONS.length, "listed twice");
  eq(A.DESTINATIONS.filter((d) => A.matchPlaces(d.name)[0] !== d).map((d) => d.label), [], "typing its name doesn't bring it up first");
  eq(A.QUICK_PLACES.filter(Boolean).length, 4);
  return `${A.DESTINATIONS.length} places`;
});

check("two taps set both dates, and every tap leaves a valid trip", () => {
  const S = "2027-01-06", E = "2027-01-13";
  eq(A.pickTripDay("start", "2027-01-08", S, E), { start: "2027-01-08", end: E, picking: "end" }, "leave, keeping the return");
  eq(A.pickTripDay("start", "2027-02-01", S, E), { start: "2027-02-01", end: "2027-02-08", picking: "end" }, "leaving after the old return keeps the length");
  eq(A.pickTripDay("end", "2027-01-20", S, E), { start: S, end: "2027-01-20", picking: null }, "the leave day never moves when picking the return");
  eq(A.pickTripDay("end", "2027-01-02", S, E), { start: "2027-01-02", end: E, picking: "end" }, "an earlier day starts again");
  eq(A.pickTripDay("end", S, S, E).end > S, true, "never a trip of no nights");
  const feb = A.monthPage("2028-02");
  eq([feb.label, feb.blanks, feb.days.length, feb.days[28]], ["February 2028", 2, 29, "2028-02-29"], "a leap month");
  eq([A.shiftMonth("2026-12", 1), A.shiftMonth("2027-01", -1)], ["2027-01", "2026-12"]);
});

check("a country with no city is one approximate block", () => {
  let p = A.addPlace([], [], place("Japan", "Japan", { wholeCountry: true }), 6, 1);
  eq(p.legs.length, 0); eq(nightsOf(p), [6]);
  p = A.addPlace(p.countries, p.legs, place("Kyoto", "Japan"), 6, 2);
  eq(A.planStops(p.countries, p.legs).map((x) => [x.kind, x.nights]), [["leg", 6]], "naming a city replaces the block");
});

const rowOf = (id) => A.STARTER_SUGGESTED.find((x) => x.id === id);
const askAbout = (rows, wardrobe, garments, exact) => A.ownedQuestions(rows.map(([id, need]) => ({ item: rowOf(id), need })), wardrobe, garments, exact);

check("every clothing row's answer lands on a closet type that counts for it", () => {
  for (const item of A.STARTER_SUGGESTED.filter((x) => x.category)) {
    eq(A.ownedCountFor(item, [{ ...A.archetypeFor(item), qty: 3 }]), 3, item.label);
  }
});

check("Yes means at least this many, so a longer trip asks again", () => {
  const owned = [{ ...tankArch, qty: 4 }];
  const status = (need, w, exact) => askAbout([["s1", need]], w, [], exact)[0].status;
  eq(status(4, []), "ask"); eq(status(4, owned), "yes"); eq(status(2, owned), "yes");
  eq(status(6, owned), "more", "4 or more isn't proof of a gap at 6");
  eq(status(6, owned, { [tankArch.id]: 4 }), "short", "exactly 4 is");
  eq(status(4, [], { [tankArch.id]: 0 }), "short", "none is an answer too");
  eq(status(6, owned, { [tankArch.id]: 2 }), "more", "an exact number the closet no longer matches is stale");
});

check("rows that share a closet type are asked about once", () => {
  const q = askAbout([["s19", 1], ["o-shoes2", 1]], []);
  eq(q.length, 1); eq(q[0].need, 2);
});

check("photos settle a question", () => {
  const q = askAbout([["s1", 4]], [], [{ id: "g1", kind: "tank", category: "tops", climate: "warm" }]);
  eq(q[0].status, "photos"); eq(q[0].fromPhotos, 1);
});

const statusOf = (rows, wardrobe, garments, exact) => {
  const list = rows.map(([id, need, more]) => ({ item: { ...rowOf(id), ...more }, need }));
  const m = A.ownershipByRow(list, wardrobe, garments, exact);
  return rows.map(([id]) => { const { have, missing, unsure } = m.get(id); return [have, missing, unsure]; });
};
const tankPhoto = { id: "g1", kind: "tank", category: "tops", climate: "warm" };
check("a skipped question is never called missing", () => {
  eq(statusOf([["s1", 4]], []), [[0, 0, true]], "never answered");
  eq(statusOf([["s1", 6]], [{ ...tankArch, qty: 4 }]), [[4, 0, true]], "at least 4 doesn't prove 2 are missing");
  eq(statusOf([["s1", 4]], [], [tankPhoto]), [[1, 0, true]], "one photo doesn't prove the closet stops there");
  eq(statusOf([["s1", 4]], [], [], { [tankArch.id]: 0 }), [[0, 4, false]], "told none");
  eq(statusOf([["s1", 6]], [{ ...tankArch, qty: 4 }], [], { [tankArch.id]: 4 }), [[4, 2, false]], "told exactly 4");
  eq(statusOf([["s1", 4]], [{ ...tankArch, qty: 5 }]), [[4, 0, false]], "has enough");
  ok(/Got these\?/.test(packRow({ need: 4, unsure: true })) && !/Find/.test(packRow({ need: 4, unsure: true })), "the list asks instead of selling");
});
check("an answer for one trip wins, photos or not", () => {
  eq(statusOf([["s1", 4, { haveQty: 2 }]], [], [tankPhoto]), [[2, 2, false]]);
  eq(statusOf([["s1", 9, { haveQty: 99 }]], [], [tankPhoto]), [[9, 0, false]], "Yes survives a longer trip");
});
check("rows that share a type share its pieces", () => {
  const sneakers = { ...A.archetypeFor(rowOf("s19")), qty: 1 };
  eq(statusOf([["s19", 1], ["o-shoes2", 1]], [sneakers], [], { [sneakers.id]: 1 }), [[1, 0, false], [0, 1, false]]);
});
check("a cold trip asks for legs, feet and hands; a hot one doesn't", () => {
  const shown = (c) => A.STARTER_SUGGESTED.filter((r) => A.recommendFor(r, c, inlandLegs, 7, []).show).map((r) => r.id);
  const winter = shown(cold), basics = ["s26", "s27", "s28", "s29", "s30", "s31"];
  eq(basics.filter((id) => !winter.includes(id)), [], "missing on a cold trip");
  eq(basics.filter((id) => shown(hot).includes(id)), [], "shown on a hot trip");
  eq(A.recommendFor(rowOf("s28"), { ...hot, minLo: 11 }, inlandLegs, 7).qty, 1, "hot days, cool nights: one is enough");
  eq(A.recommendFor(rowOf("s28"), cold, inlandLegs, 7).qty, 4);
});
check("far-off weather is never called a forecast", () => {
  const f = A.tripForecast([
    { label: "Vienna", start: "2027-02-06", lat: 48, weather: { source: "seasonal", days: [{ date: "2026-02-06", hi: 6, lo: -1, icon: "rain" }, { date: "2026-02-07", hi: 4, lo: 0, icon: "sun" }] } },
    { label: "Graz", start: "2027-02-08", lat: 47, weather: "error" },
  ]);
  eq(f.days.map((d) => d.date), ["2027-02-06", "2027-02-07"], "last year's dates leaked through");
  eq([f.typical, f.failed, f.loading], [true, ["Graz"], false]);
  const c = A.conditionsFrom(f);
  eq([c.minLo, c.maxHi, c.rainDays], [-1, 6, 1]);
  eq(A.recommendFor(rowOf("s10"), c, inlandLegs, 7).reason, "usually about 1 rainy day");
  const html = render(A.WeatherStrip, { forecast: f });
  const over = render(A.WeatherStrip, { past: true, forecast: { ...f, typical: false, days: f.days.map((d) => ({ ...d, typical: false })) } });
  ok(/Rain on 1 day/.test(over) && !/likely|Forecast/.test(over), "a finished trip talks about the future");
  ok(/Cold days, freezing nights/.test(html) && /Based on past weather/.test(html) && /Try again/.test(html), "the summary is missing");
  ok(!/>Forecast</.test(html) && !/Day by day/.test(html), "last year's days are drawn as if they were a forecast");
  const long = render(A.WeatherStrip, { past: true, forecast: f });
  ok(/Usual weather then/.test(long) && /too long ago/.test(long) && !/weather you had/.test(long), "usual weather passed off as the weather they had");
  // Everything about a day has to be readable without tapping it.
  const soon = render(A.WeatherStrip, { forecast: { days: [{ city: "Vienna", date: "2027-01-06", hi: 17, lo: 9, icon: "sun" }, { city: "Vienna", date: "2027-01-07", hi: 14, lo: 8, icon: "rain" }], loading: false, failed: [], unplaced: [] } });
  ok(/Mild days, cool nights/.test(soon) && /Up to 17° by day and down to 8° at night\. Rain likely on 1 day\./.test(soon), "the forecast isn't summed up");
  eq(A.feelOf(-1, -5), "freezing days and nights");
  ok(/Wed/.test(soon) && /aria-label="Rain"/.test(soon) && />14°</.test(soon) && !/<button/.test(soon), "a day's weather is missing or needs a tap");
});
check("reopening a trip keeps what you chose, and gains new rows", () => {
  const saved = [{ id: "s1", label: "Old name", packed: true, pieces: ["g1"], haveQty: 2 }, { id: "s3", out: true }];
  const rows = A.mergeRows(saved, A.STARTER_SUGGESTED);
  const s1 = rows.find((r) => r.id === "s1");
  eq([s1.label, s1.packed, s1.pieces, s1.haveQty], ["Tops & tanks", true, ["g1"], 2]);
  eq([rows.find((r) => r.id === "s3").out, rows.length], [true, A.STARTER_SUGGESTED.length]);
  eq(A.mergeRows(saved, A.STARTER_SUGGESTED, true).map((r) => r.id), ["s1", "s3"], "a finished trip gained things she never took");
});

const suggestFor = (names, start, end = start) => A.suggestPlans(names.map((n) => A.DESTINATIONS.find((d) => d.name === n)), start, end);
check("plans are suggested by place and season", () => {
  eq(suggestFor(["Bali"], "2027-01-10").slice(0, 3), ["beach", "sites", "watersports"]);
  eq(suggestFor(["Innsbruck"], "2027-02-10")[0], "snow"); ok(!suggestFor(["Innsbruck"], "2027-07-10").includes("snow"), "skiing in July");
  eq(suggestFor(["Innsbruck"], "2027-07-10")[0], "hiking");
  eq([suggestFor(["Queenstown"], "2027-07-10")[0], suggestFor(["Queenstown"], "2027-01-10").includes("snow")], ["snow", false], "seasons flip in the south");
  ok(!suggestFor(["Mykonos"], "2027-01-10").includes("beach") && suggestFor(["Mykonos"], "2027-07-10")[0] === "beach", "beach days in a Greek January");
  const two = suggestFor(["Vienna", "Mykonos"], "2027-07-01", "2027-07-14");
  ok(two.includes("walking") && two.includes("beach") && two.length <= 6, "both stops count");
  const unknown = A.suggestPlans([{ lat: 49.6, lon: 34.5, countryCode: "ua", coastal: true }], "2027-07-01", "2027-07-05");
  ok(unknown.length === 5 && !unknown.includes("beach"), "a guess about somewhere FLY doesn't know");
  eq([A.knowsPlace({ lat: 49.6, lon: 34.5, countryCode: "ua" }), A.knowsPlace(A.DESTINATIONS[0])], [false, true], "claims to know what's popular there");
  const greece = A.suggestPlans([{ lat: 39, lon: 22, countryCode: "gr", whole: true }], "2027-07-01", "2027-07-05");
  eq(greece[0], "beach", "a whole country");
});
check("every destination has plans that exist", () => {
  const ids = A.OCCASIONS.map((o) => o.id);
  eq(A.DESTINATIONS.filter((d) => d.plans.length < 3 || d.plans.some((p) => !ids.includes(p))).map((d) => d.name), []);
  eq(A.DESTINATIONS.filter((d) => !d.coastal && d.plans[0] === "beach").map((d) => d.name), [], "inland, but known for its beach");
  for (const d of A.DESTINATIONS) for (const m of ["01", "04", "07", "10"]) ok(A.suggestPlans([d], `2027-${m}-10`, `2027-${m}-12`).length >= 4, `${d.name} in month ${m}`);
});
const SECRET = "PRIVATE-7391";
const shareable = {
  title: "Vienna", places: ["Vienna, Austria"], startDate: "2027-07-10", endDate: "2027-07-15", nights: 5, occasions: ["hiking"], ended: true,
  days: [{ city: "Vienna", hi: 24, lo: 14, icon: "rain", date: "2027-07-10" }, { city: "Vienna", hi: 26, lo: 16, icon: "sun", date: "2027-07-11" }],
  rows: [...A.STARTER_SUGGESTED, { id: "custom-1", label: SECRET, category: null }].map((item) => ({ item: { ...item, pieces: [SECRET], haveQty: 77, packed: true }, qty: 2, group: "Clothes" })),
  extras: [{ id: "g1", kind: "blouse", name: SECRET, photo: SECRET }, { id: "g2", name: SECRET }], dnu: ["s1", "g1"], notes: SECRET,
};
check("a shared copy leaves out everything personal", () => {
  const copy = A.shareCopy(shareable), text = JSON.stringify(copy);
  ok(!text.includes(SECRET) && !text.includes("77"), "something private got out");
  for (const word of [/underwear/i, /medicine/i, /passport/i, /laptop/i, /sleepwear/i, /sunscreen/i, /repellent/i, /"pieces"/, /"packed"/]) ok(!word.test(text), `it includes ${word}`);
  ok(!/2027-07-1/.test(text) && copy.month === "2027-07" && !("name" in copy), "dates or a name went out without being turned on");
  const more = A.shareCopy(shareable, { name: "  Maya ", dates: true });
  eq([more.name, more.start, more.end], ["Maya", "2027-07-10", "2027-07-15"]);
});
check("a shared copy only uses fields the database accepts", () => {
  const sql = readFileSync(join(ROOT, "supabase", "006_trip_shares.sql"), "utf8");
  const allowed = (re) => sql.match(re)[1].split(",").map((x) => x.trim().replace(/'/g, ""));
  const copy = A.shareCopy(shareable, { name: "Maya", dates: true });
  const extra = (o, list) => Object.keys(o).filter((k) => !list.includes(k));
  eq(extra(copy, allowed(/\(p - array\[([^\]]+)\]/)), []);
  eq(copy.items.flatMap((i) => extra(i, allowed(/'items', array\[([^\]]+)\]/))), []);
  eq(copy.weather.flatMap((w) => extra(w, allowed(/'weather', array\[([^\]]+)\]/))), []);
  eq(A.SHARED_GEAR.filter((id) => !A.STARTER_SUGGESTED.some((r) => r.id === id)), [], "gear that doesn't exist");
});
check("a shared trip shows the list and what went unused", () => {
  const html = render(A.SharedTrip, { trip: A.shareCopy(shareable, { name: "Maya" }) });
  ok(/Packed by Maya/.test(html) && /July 2027, 5 nights/.test(html) && /Warm days, mild nights/.test(html) && /Hiking boots/.test(html));
  ok(/Didn(&#x27;|')t use it/.test(html) && /2 items/.test(html), "unused items aren't marked");
  ok(!/href=/.test(html) && !/<button/.test(html), "the preview on the share screen shouldn't be tappable");
  const open = render(A.SharedTrip, { trip: A.shareCopy(shareable), onItem() {} });
  eq((open.match(/<button/g) || []).length, A.shareCopy(shareable).items.length, "every item should open");
  ok(!/unused/.test(JSON.stringify(A.shareCopy({ ...shareable, ended: false }))), "marked unused before the trip is over");
  render(A.SharedTrip, { trip: { title: "Bare", items: [] } });
});
check("what you took can be added, counted and taken off", () => {
  const jeans = rowOf("s26"), jacket = A.takenRow(A.GARMENT_TYPES.find((t) => t.kind === "denim-jacket"));
  let rows = A.setTaken(A.setTaken(A.STARTER_SUGGESTED, jeans, 3), jacket, 1);
  const at = (id) => rows.find((r) => r.id === id);
  eq([A.takenQty(at("s26"), 2), at("took-denim-jacket").label, A.wasTaken(at("s1"))], [3, "Denim jacket", false]);
  eq(A.mergeRows(JSON.parse(JSON.stringify(rows)), A.STARTER_SUGGESTED, true).filter(A.wasTaken).map((r) => [r.id, r.tookQty]), [["s26", 3], ["took-denim-jacket", 1]], "lost on refresh");
  const share = (list) => A.shareCopy({ ...shareable, extras: [], dnu: [], rows: list.map((item) => ({ item, qty: 1, group: "Clothes" })) }).items.map((i) => i.label);
  eq(share(rows), ["Jeans", "Denim jacket"], "a shared finished trip must hold only what was taken");
  eq(share([{ id: "took-secret", label: SECRET, packed: true }, { ...at("took-denim-jacket"), label: SECRET }]), ["Denim jacket"], "someone's own words were shared");
  rows = A.setTaken(A.setTaken(rows, jeans, 0), jacket, 0);
  eq([rows.filter(A.wasTaken).length, rows.length], [0, A.STARTER_SUGGESTED.length]);
  eq([A.takenQty({ packed: true }, 4), A.takenQty({ pieces: ["a", "b"] }, 4), A.takenQty({ packed: true, tookQty: 1, pieces: ["a", "b"] }, 4)], [4, 2, 2]);
  const sheet = render(A.TookSheet, { rows: [jeans], qtyOf: () => 2, onQty() {}, garments: [topPiece], takenPieces: new Set(["g1"]), onPiece() {}, count: 2, onDone() {}, onClose() {} });
  ok(/What did you take\?/.test(sheet) && /type="search"/.test(sheet) && /aria-label="One more: Jeans"/.test(sheet) && /aria-pressed="true" aria-label="Sun top"/.test(sheet));
});
check("Find similar shows the right type of thing, or only a search", () => {
  const feed = ["Raffia Crossbody Bag", "Crossbody Phone Pouch", "Laptop Briefcase & Backpack", "Clutch Wallet"].map((title, i) => ({ id: `p${i}`, title, category: "bags", store: "Shop", price: 65, sourceUrl: `https://awin.test/${i}` }));
  const bag = { label: "Day bag", kind: "crossbody", qty: 1 }, coat = { label: "Warm coat", kind: "coat", qty: 1 };
  eq(A.similarProducts(bag, feed).map((p) => p.id), ["p0"]);
  eq([A.similarProducts(coat, feed), A.similarProducts(bag, A.CATALOG), A.similarProducts({ label: "Compact umbrella" }, feed)], [[], [], []], "wrong, sample or unrelated products");
  eq([A.searchTitle(bag, "Black"), A.searchTitle(coat), A.searchTitle({ label: "Compact umbrella" }), A.searchTitle({ label: "Ski socks" })],
    ["womens black crossbody bags", "womens warm coat", "compact travel umbrella windproof", "womens merino ski socks"]);
  // Everything that can be shared has to turn into sensible words.
  const all = [...A.STARTER_SUGGESTED.filter(A.canShareRow), ...A.GARMENT_TYPES].map((r) => A.searchWords({ label: r.label, kind: r.kind }));
  eq(all.filter((w) => !w || /[/&]|\bother\b|undefined/.test(w)), []);
  const html = render(A.SharedItem, { item: bag, products: feed, onClose() {} });
  ok(/Raffia Crossbody Bag/.test(html) && /tag=feellikeyou-20/.test(html) && /earn a commission/.test(html), "links, or their notice, are missing");
  ok((html.match(/<a /g) || []).length === 2 && (html.match(/rel="sponsored/g) || []).length === 2, "a paid link isn't labelled");
});
check("the share screen is private until a link is made", () => {
  const base = { build: (c) => A.shareCopy(shareable, c), onSave() {}, onOff() {}, onSignIn() {}, onCopyText() {}, onClose() {} };
  const before = globalThis.window; globalThis.window = { location: { origin: "https://x.test" } };
  try {
    ok(/Sign in or create an account/.test(render(A.ShareSheet, base)) && !/Create link/.test(render(A.ShareSheet, base)), "a guest can't turn a link off later");
    const off = render(A.ShareSheet, { ...base, signedIn: true });
    ok(/Create link/.test(off) && !/x\.test\/t\//.test(off) && (off.match(/aria-checked="false"/g) || []).length === 2, "name and dates must start off");
    ok(/Checking the forecast/.test(render(A.ShareSheet, { ...base, signedIn: true, waiting: true })), "sharing a list the forecast hasn't shaped yet");
    const live = { token: "a".repeat(32), client_id: "t1", payload: A.shareCopy(shareable) };
    const on = render(A.ShareSheet, { ...base, signedIn: true, share: live });
    ok(/Turn off/.test(on) && /Copy link/.test(on) && !/Update link/.test(on));
    ok(/Update link/.test(render(A.ShareSheet, { ...base, signedIn: true, share: { ...live, payload: { ...live.payload, title: "Old" } } })), "a stale link looks up to date");
    ok(/Vienna/.test(render(A.SharedLinks, { shares: [live], onOff() {} })) && render(A.SharedLinks, { shares: [], onOff() {} }) === "");
  } finally { globalThis.window = before; }
});
check("a shared link's address is read strictly and kept out of analytics", () => {
  const t = "0123456789abcdef".repeat(2);
  eq([A.sharedTokenFrom("/"), A.sharedTokenFrom("/about/"), A.sharedTokenFrom(`/t/${t}`), A.sharedTokenFrom(`/t/${t}/`), A.sharedTokenFrom("/t/nope")], [null, null, t, t, ""]);
  eq(A.hideToken(`https://x.test/t/${t}?a=1`), "https://x.test/t/shared?a=1");
  ok(/beforeSend=\{[^}]*\{[^}]*hideToken\(event\.url\)/.test(readFileSync(join(ROOT, "src", "main.jsx"), "utf8")), "analytics would receive the link");
  ok(/noindex/.test(readFileSync(join(ROOT, "vercel.json"), "utf8")), "search engines could list shared trips");
});
check("the four tabs are intact", () => {
  eq(A.TABS.map((t) => t.id), ["trips", "feed", "closet", "shelf"], "tab order");
});

check("the palette tokens still exist", () => {
  for (const k of ["canvas", "wash", "ink", "muted", "line", "accent"]) {
    ok(typeof A.C[k] === "string" && A.C[k].startsWith("#"), `C.${k} is not a hex`);
  }
});

/* =============================================== 6. STATIC / SECURITY/ SEO */

group("Things outside App.jsx that a redesign tends to flatten");

const indexHtml = readFileSync(join(ROOT, "index.html"), "utf8");

check("the crawler fallback survives in index.html", () => {
  // This is what non-JS crawlers and affiliate reviewers see.
  ok(/<noscript|id="root"[\s\S]*?<a /.test(indexHtml) || /guides/.test(indexHtml),
    "the no-JS fallback content is gone");
  ok(/guides/.test(indexHtml), "the fallback lost its guide links");
});
check("no public page sells a feature that isn't in the app", () => {
  // Discover and Price watching were advertised for months after they left the
  // nav, on the first page a visitor or an affiliate reviewer reads.
  const pages = {
    gateway: render(A.Gateway, { onEnter() {} }),
    "index.html": indexHtml,
    about: readFileSync(join(ROOT, "public", "about", "index.html"), "utf8"),
  };
  for (const [name, html] of Object.entries(pages)) {
    const hit = /\bDiscover\b|price[- ](watch|drop|track|actually)|swipe/i.exec(html);
    ok(!hit, `${name} mentions "${hit?.[0]}"`);
  }
});
check("the fonts are loaded from index.html", () => {
  ok(/Bricolage\+Grotesque/.test(indexHtml), "Bricolage Grotesque link missing");
  ok(/Inter/.test(indexHtml), "Inter link missing");
});
check("the viewport meta is intact", () => {
  ok(/name="viewport"/.test(indexHtml), "no viewport meta — mobile layout will not work");
});
check("the trust pages still exist", () => {
  const pages = ["privacy", "terms", "affiliate-disclosure", "about", "contact", "guides"];
  for (const p of pages) readFileSync(join(ROOT, "public", p, "index.html"));
  return pages.length + " pages";
});
check("no server-only key material in src/", () => {
  // Comments are stripped first: lib/supabase.js legitimately contains a
  // comment WARNING about service_role, and flagging the warning about the
  // thing is how a security check trains you to ignore it.
  const files = ["App.jsx", "main.jsx", "lib/supabase.js", "lib/closet.js", "lib/trips.js", "lib/taste.js", "lib/garments.js",
    // Listed from disk, so a module added here later is scanned without anyone
    // remembering to add it.
    ...["data", "engine"].flatMap((d) =>
      readdirSync(join(ROOT, "src", d)).filter((f) => /\.jsx?$/.test(f)).map((f) => `${d}/${f}`))];
  for (const f of files) {
    const code = readFileSync(join(ROOT, "src", f), "utf8")
      .replace(/\/\*[\s\S]*?\*\//g, "")
      .replace(/(^|[^:])\/\/.*$/gm, "$1");
    ok(!/service_role|sb_secret_/.test(code), `${f} uses a server-only key`);
    // A Supabase service key is a JWT; the publishable key is not.
    ok(!/["'`]eyJ[A-Za-z0-9_-]{20,}/.test(code), `${f} has a JWT-shaped literal — that's a secret, not a publishable key`);
  }
  return files.length + " files";
});
check("the preview sign-in bypass is still host-gated", () => {
  ok(/shopfeellikeyou\.com/.test(source) && /previewBypass/.test(source),
    "previewBypass must stay pinned to the production hostname");
});

/* ========================================================= 7. ADD BY LINK */

group("Add by link — reading strangers' pages, and links that earn nothing");

const { parseProduct, parsePrice, isPublicAddress, assertAllowedUrl, fetchPage, default: unfurlHandler } =
  await import(pathToFileURL(join(ROOT, "api", "unfurl.js")).href);
const ld = (o) => `<script type="application/ld+json">${JSON.stringify(o)}</script>`;
const PAGE = "https://shop.example/p/1";

check("unfurl reads the price from JSON-LD, ahead of meta tags", () => {
  const r = parseProduct(`<head><title>Tank | Shop</title><meta property="og:title" content="Buy Tank">
    <meta property="og:site_name" content="Shop &amp; Co"><meta property="product:price:amount" content="99">
    ${ld({ "@graph": [{ "@type": "BreadcrumbList" }, { "@type": "Product", name: "Ribbed tank", image: ["/a.jpg"],
      offers: { "@type": "Offer", price: "24.50", priceCurrency: "GBP" } }] })}</head>`, PAGE);
  eq(r, { title: "Ribbed tank", image: "https://shop.example/a.jpg", price: 24.5, currency: "GBP", siteName: "Shop & Co", url: PAGE });
});
check("unfurl falls back to Open Graph, then <title>, then null", () => {
  const og = parseProduct(`<meta content="Coat" property="og:title"><meta property="product:price:amount" content="1,299.00"><meta property="product:price:currency" content="usd">`, PAGE);
  eq([og.title, og.price, og.currency], ["Coat", 1299, "USD"]);
  eq(parseProduct("<title>Just a page</title>", PAGE),
    { title: "Just a page", image: null, price: null, currency: null, siteName: null, url: PAGE });
});
check("unfurl never guesses a price", () => {
  const price = (offers) => parseProduct(ld({ "@type": "Product", name: "X", offers }), PAGE).price;
  eq(price({ "@type": "AggregateOffer", lowPrice: 10, highPrice: 40 }), null, "a price range");
  eq(price([{ price: 10 }, { price: 12 }]), null, "variants at different prices");
  eq(price([{ price: 10 }, { price: "10.00" }]), 10, "variants that agree");
  eq(price({ price: 0 }), null, "a zero placeholder");
  eq(parsePrice("1.299"), null, "1299 or 1.30? unknowable");
  const two = parseProduct(ld([{ "@type": "Product", name: "A", offers: { price: 1 } }, { "@type": "Product", name: "B", offers: { price: 2 } }]), PAGE);
  eq(two.price, null, "two products, neither known to be this page's");
});
check("private, loopback and link-local addresses are rejected", () => {
  const bad = ["127.0.0.1", "127.9.9.9", "10.0.0.1", "172.16.0.1", "172.31.255.255", "192.168.1.1", "169.254.169.254",
    "0.0.0.0", "100.64.0.1", "::1", "::", "fc00::1", "fd12::1", "fe80::1", "::ffff:127.0.0.1", "::ffff:a00:1", "64:ff9b::7f00:1", "2002:7f00:1::", "nonsense"];
  eq(bad.filter(isPublicAddress), [], "addresses wrongly treated as public");
  eq(["8.8.8.8", "172.32.0.1", "2606:4700::1111"].filter((a) => !isPublicAddress(a)), [], "public addresses wrongly blocked");
  return `${bad.length} addresses`;
});
check("odd spellings of a private address, and non-web schemes, are rejected", () => {
  // Node does no DNS lookup for a literal IP, so these must fail at the URL.
  for (const u of ["http://127.1/", "http://2130706433/", "http://0x7f000001/", "http://[::1]/", "http://[::ffff:127.0.0.1]/",
    "file:///etc/passwd", "ftp://example.com/", "javascript:alert(1)", "http://user:pw@example.com/", "http://example.com:22/"]) {
    let refused = false;
    try { assertAllowedUrl(u); } catch { refused = true; }
    ok(refused, `${u} was allowed`);
  }
});

// The real fetch path, against a real server. Only this test's policy allows
// 127.0.0.1; every other private address is still refused, which is what lets
// a redirect to one be tested.
const { createServer } = await import("node:http");
const { fetchImage, default: imageHandler } = await import(pathToFileURL(join(ROOT, "api", "image.js")).href);
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64");
const { gzipSync } = await import("node:zlib");
const page = `<title>ok</title>`;
const site = createServer((req, res) => {
  const go = (to) => { res.writeHead(302, { location: to }); res.end(); };
  const html = (body, extra = {}) => { res.writeHead(200, { "content-type": "text/html", ...extra }); res.end(body); };
  const hop = /^\/hop(\d)/.exec(req.url);
  if (hop) return Number(hop[1]) ? go(`/hop${hop[1] - 1}`) : html(page);
  if (req.url === "/to-metadata") return go("http://169.254.169.254/latest/meta-data/");
  if (req.url === "/to-file") return go("file:///etc/passwd");
  if (req.url === "/json") { res.writeHead(200, { "content-type": "application/json" }); return res.end("{}"); }
  if (req.url === "/bomb") return html(gzipSync(Buffer.alloc(20 * 1024 * 1024, "a")), { "content-encoding": "gzip" });
  if (req.url === "/hang") return; // never answers
  const img = (type, body) => { res.writeHead(200, { "content-type": type }); res.end(body); };
  if (req.url === "/png") return img("application/octet-stream", PNG);
  if (req.url === "/svg") return img("image/svg+xml", `<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>`);
  if (req.url === "/lying") return img("image/png", "<html><script>alert(1)</script></html>");
  if (req.url === "/huge") return img("image/png", Buffer.concat([PNG, Buffer.alloc(5 * 1024 * 1024)]));
  html(page);
});
await new Promise((r) => site.listen(0, "127.0.0.1", r));
const origin = `http://127.0.0.1:${site.address().port}`;
const policy = { addressOk: (a) => a === "127.0.0.1" || isPublicAddress(a), portOk: () => true };
const tryFetch = (url, opts) => fetchPage(url, opts).then((r) => r, (e) => ({ code: e.code }));
const got = {
  hop3: await tryFetch(`${origin}/hop3`, { policy }), hop4: await tryFetch(`${origin}/hop4`, { policy }),
  metadata: await tryFetch(`${origin}/to-metadata`, { policy }), file: await tryFetch(`${origin}/to-file`, { policy }),
  json: await tryFetch(`${origin}/json`, { policy }), bomb: await tryFetch(`${origin}/bomb`, { policy }),
  hang: await tryFetch(`${origin}/hang`, { policy, timeoutMs: 200 }),
  // Default policy, by NAME: this is the DNS guard, not the literal-IP one.
  localhost: await tryFetch("http://localhost/"),
};
const tryImage = (path, opts) => fetchImage(origin + path, { policy, ...opts }).then((r) => r, (e) => ({ code: e.code }));
const img = {
  png: await tryImage("/png"), svg: await tryImage("/svg"), lying: await tryImage("/lying"),
  html: await tryImage("/"), huge: await tryImage("/huge"), metadata: await tryImage("/to-metadata"),
};
const callImage = (headers) => new Promise((resolve) => {
  const res = { setHeader() {}, end(body) { resolve({ status: this.statusCode, ...JSON.parse(body) }); } };
  imageHandler({ method: "GET", headers, url: "/api/image?url=" + encodeURIComponent(origin + "/png") }, res);
});
const imageStrict = await callImage({}), imageCrossSite = await callImage({ "sec-fetch-site": "cross-site" });
const viaHandler = await new Promise((resolve) => {
  const res = { setHeader() {}, end(body) { resolve({ status: this.statusCode, ...JSON.parse(body) }); } };
  unfurlHandler({ method: "GET", url: "/api/unfurl?url=" + encodeURIComponent(origin) }, res);
});
site.closeAllConnections();
site.close();

check("a redirect to a private address is refused, not followed", () => {
  eq([got.metadata.code, got.file.code], ["blocked", "bad_url"], "redirect targets");
});
check("a hostname that resolves to a private address is refused", () => eq(got.localhost.code, "blocked"));
check("the live endpoint uses the strict policy", () => eq([viaHandler.status, viaHandler.error], [400, "blocked"]));
check("three redirects are followed and a fourth isn't", () => {
  ok(got.hop3.html === page, "a page three redirects away should load");
  eq(got.hop4.code, "redirects");
});
check("size, time and content-type limits hold", () => {
  eq(got.bomb.html?.length, 2 * 1024 * 1024, "characters kept from a 20MB page sent as a small gzip");
  eq(got.hang.code, "timeout");
  eq(got.json.code, "not_html");
});

check("the image endpoint returns real photos only, typed by their bytes", () => {
  // Served from our domain: an SVG or a disguised HTML page would run as us.
  eq([img.png.type, img.png.body?.equals(PNG)], ["image/png", true], "a real PNG with a vague label");
  eq([img.svg.code, img.lying.code, img.html.code], ["not_image", "not_image", "not_image"], "SVG, HTML labelled PNG, HTML");
  eq(img.huge.code, "too_big");
});
check("the image endpoint has the same address protection", () => {
  eq([img.metadata.code, imageStrict.error], ["blocked", "blocked"], "redirect to metadata, and the live handler's policy");
  eq([imageCrossSite.status, imageCrossSite.message], [403, "Not available here."], "embedding from another site");
});

const linkGarment = A.garmentFromLink("g-link", {
  title: "Ribbed tank", image: "https://cdn.shop.example/a.jpg", price: 24.5, currency: "GBP", siteName: "Shop", url: PAGE });
const cameraGarment = { id: "g-cam", photo: "data:image/jpeg;base64,AAAA", name: "", kind: null, category: null, climate: null, colour: null };

check("a link you added is exact but NOT tracked", () => {
  eq(A.buyLinkFor(linkGarment), { url: PAGE, tracked: false, exact: true });
  eq(A.hasRealPrice(linkGarment), true, "hasRealPrice");
});
check("its real price shows, and it is never marked sponsored", () => {
  const html = render(A.GarmentDetail, { garment: linkGarment });
  ok(html.includes("£24.50"), "the real price is missing");
  ok(html.includes(`href="${PAGE}"`), "no link back to the product page");
  ok(/rel="noopener noreferrer"/.test(html), "missing noopener noreferrer");
  ok(!/sponsored/.test(html), "rel=sponsored on a link that earns nothing");
});
check("a pasted Amazon link can't quietly earn", () => {
  const g = A.garmentFromLink("a", { url: "https://www.amazon.com/dp/B01?tag=feellikeyou-20&th=1" });
  eq(A.buyLinkFor(g), { url: "https://www.amazon.com/dp/B01?th=1", tracked: false, exact: true });
});
check("a javascript: link never becomes an href", () => {
  const bad = { ...linkGarment, linkUrl: "javascript:alert(1)" };
  eq(A.hasRealPrice(bad), false, "hasRealPrice");
  ok(!/javascript:/.test(render(A.GarmentDetail, { garment: bad })), "javascript: URL rendered");
});
// The app's own lookup, with only the network replaced.
const lookUp = async (link, status, body) => {
  const real = globalThis.fetch;
  globalThis.fetch = async () => ({ ok: status === 200, status, json: async () => body });
  try { return await A.unfurlLink(link); } catch (err) { return { threw: err.message }; } finally { globalThis.fetch = real; }
};
const DRESS = "https://www.zara.com/us/en/ribbed-midi-dress-p03067310.html";
const blank = { title: null, image: null, price: null, currency: null, siteName: null, url: DRESS };
const refusedPage = await lookUp(DRESS, 502, { error: "refused", message: "no" });
const others = {
  timeout: await lookUp(DRESS, 504, { error: "timeout" }),
  gone: await lookUp(DRESS, 502, { error: "gone" }),
  empty: await lookUp(DRESS, 200, blank),
  botCheck: await lookUp(DRESS, 200, { ...blank, title: "Access Denied" }),
  blocked: await lookUp("http://10.0.0.1/a-b", 400, { error: "blocked", message: "That address can't be used." }),
  noSite: await lookUp("https://nope.example/a-b", 502, { error: "no_site", message: "Couldn't find that site." }),
  read: await lookUp(PAGE, 200, { ...blank, title: "Tank", url: PAGE }),
};
check("a shop that refuses us still leaves a piece you can finish", () => {
  const { note, ...rest } = refusedPage;
  ok(note, "no explanation");
  eq(rest, { ...blank, title: "Ribbed midi dress" });
  for (const k of ["timeout", "gone", "empty", "botCheck"]) eq([others[k].title, !!others[k].note], ["Ribbed midi dress", true], k);
  eq([others.read.title, others.read.note], ["Tank", undefined], "a readable page");
  const g = A.garmentFromLink("x", { ...refusedPage, image: cameraGarment.photo });
  eq([g.photo, g.price, A.buyLinkFor(g)], [cameraGarment.photo, null, { url: DRESS, tracked: false, exact: true }], "the saved piece");
});
check("a bad or private address is still an error, not a piece", () => {
  eq([others.blocked.threw, others.noSite.threw], ["That address can't be used.", "Couldn't find that site."]);
});
// Paste a link, look it up, press "Use a different link".
const sheet = mount(A.AddByLink);
const paste = async (link, status, body) => {
  const real = globalThis.fetch;
  globalThis.fetch = async () => ({ ok: status === 200, status, json: async () => body });
  try {
    sheet.byId("fly-link").props.onChange({ target: { value: link } });
    await sheet.find((e) => e.type === "form").props.onSubmit({ preventDefault() {} });
  } finally { globalThis.fetch = real; }
};
const result = () => sheet.find((e) => e.type === A.LinkResult);
const errorShown = () => sheet.find((e) => e.props.role === "status").props.children;
const recovery = {};
await paste("nope", 400, { error: "bad_url", message: "Not a link." });
recovery.failed = [errorShown(), !!result()];
for (const [k, status, body] of [["read", 200, { ...blank, title: "Tank", image: "https://x.example/a.jpg" }], ["gone", 502, { error: "gone" }]]) {
  await paste(DRESS, status, body);
  const shown = result();
  recovery[k] = [shown?.props.page.title];
  mount(A.LinkResult, shown.props).button("Use a different link").props.onClick();
  recovery[k].push(!!result(), sheet.byId("fly-link").props.value, errorShown());
}
check('"use a different link" leaves the URL field empty', () => {
  eq(recovery.failed, ["Not a link.", false], "a bad link");
  eq(recovery.read, ["Tank", false, "", ""], "title, result still open, URL, error after a read page");
  eq(recovery.gone, ["Ribbed midi dress", false, "", ""], "the same after a page we couldn't open");
});
const readPage = { ...blank, title: "Tank", image: "https://x.example/a.jpg", price: 5, currency: "GBP" };
check("a page we read in full still gives an editable name", () => {
  const saved = [];
  const form = mount(A.LinkResult, { page: readPage, onSave: (g) => saved.push(g) });
  const input = form.byId("fly-link-name");
  eq([input?.type, input?.props.value, !!input?.props.readOnly], ["input", "Tank", false]);
  input.props.onChange({ target: { value: "  White tank " } });
  form.button("Add to closet").props.onClick();
  eq([saved[0].name, saved[0].photo, saved[0].price, saved[0].linkUrl], ["White tank", readPage.image, 5, DRESS], "what was saved");
});
check("saving needs a name, whether or not the page was read", () => {
  for (const [k, page] of [["read", readPage], ["refused", refusedPage], ["refused, with a photo", { ...refusedPage, image: cameraGarment.photo }]]) {
    const form = mount(A.LinkResult, { page });
    const off = [form.button("Add to closet").props.disabled];
    for (const value of ["", "   ", "Tank"]) {
      form.byId("fly-link-name").props.onChange({ target: { value } });
      off.push(form.button("Add to closet").props.disabled);
    }
    eq(off, [false, true, true, false], k);
  }
});
const wiki = await lookUp("https://en.wikipedia.org/wiki/Trench_coat", 200, { ...blank, title: "Trench coat - Wikipedia", url: "https://en.wikipedia.org/wiki/Trench_coat" });
check("a title loses its tail only when the tail is the site's name", () => {
  const t = (title, siteName = null, url = PAGE) => A.withoutSiteName(title, siteName, url);
  eq(wiki.title, "Trench coat", "through the real lookup");
  eq(t("Wool coat - Navy"), "Wool coat - Navy", "a colour");
  eq(t("Wool coat - Navy", "Old Navy", "https://oldnavy.gap.com/x"), "Wool coat - Navy", "a colour that is part of the site's name");
  eq([t("Tank | Shop & Co", "Shop & Co"), t("Tank – asos.com", null, "https://www.asos.com/x"), t("Tank | Next", null, "https://www.next.co.uk/x")], ["Tank", "Tank", "Tank"]);
  eq([t("Tank | White | Everlane", "Everlane"), t("Tank-Shop", "Shop"), t(" - Shop", "Shop"), t(null)], ["Tank | White", "Tank-Shop", " - Shop", null]);
});
check("the form asks for what's missing and never for a price", () => {
  const manual = render(A.LinkResult, { page: refusedPage });
  ok(/value="Ribbed midi dress"/.test(manual) && /type="file"/.test(manual), "name or photo input missing");
  ok(!/[$£€]\d/.test(manual), "a price appeared from nowhere");
  const read = render(A.LinkResult, { page: readPage });
  ok(read.includes("£5.00"), "a page we read in full should show its price");
});
check("a photo can always be added or replaced, in the link form and in the closet", () => {
  // The button used to appear only when the page named no photo. A shop that
  // names one and then refuses to serve it left a blank tile and no way out.
  ok(/Add a photo or screenshot/.test(render(A.LinkResult, { page: refusedPage })), "no photo found");
  ok(/Use a different photo/.test(render(A.LinkResult, { page: readPage })), "photo found");
  const form = mount(A.LinkResult, { page: readPage });
  form.find((e) => e.props.onFail).props.onFail();
  eq([!!form.find((e) => e.props.onFail), form.find((e) => e.props.onPhoto).props.empty], [false, true], "photo found but it won't load");
  ok(/Add a photo or screenshot/.test(render(A.GarmentDetail, { garment: { ...linkGarment, photo: null } })), "already in the closet");
});
check("choosing a type sets what packing needs, and skipping it is fine", () => {
  const saved = [];
  const form = mount(A.LinkResult, { page: readPage, onSave: (g) => saved.push(g) });
  form.button("Add to closet").props.onClick();
  form.find((e) => e.props.onPick).props.onPick("sandals");
  form.button("Add to closet").props.onClick();
  eq(saved.map((g) => [g.kind, g.category, g.climate]), [[null, null, null], ["sandals", "shoes", "warm"]]);
});
check("item types can be found by everyday words", () => {
  const kinds = (q) => A.searchTypes(q).map((t) => t.kind);
  const first = (q) => kinds(q)[0];
  eq(["t-shirt", "tee", "maxi", "raincoat", "bathing suit", "hoodie", "boots", "leggings", "parka"].map(first),
    ["t-shirt", "t-shirt", "maxi-dress", "rain-jacket", "bikini", "hoodie", "ankle-boots", "leggings", "parka"]);
  const pants = kinds("pants");
  for (const k of ["wide-leg-pants", "jeans", "trousers", "linen-pants", "leggings", "joggers", "casual-pants"]) ok(pants.includes(k), `"pants" misses ${k}`);
  ok(kinds("dress pants").includes("trousers") && kinds("purse").includes("crossbody"));
  eq(A.searchTypes("top").at(-1).kind, "other-tops", "Other comes last");
  eq(A.searchTypes("").length, A.GARMENT_TYPES.length, "an empty search lists everything");
  eq(A.searchTypes("toaster"), []);
  return `${A.GARMENT_TYPES.length} types, ${pants.length} for "pants"`;
});
check("the type list is sound", () => {
  const kinds = A.GARMENT_TYPES.map((t) => t.kind);
  eq(new Set(kinds).size, kinds.length, "a kind is listed twice");
  eq(A.WARDROBE_ARCHETYPES.filter((a) => !kinds.includes(a.kind)), [], "a quick-count type is missing");
  ok(A.GARMENT_TYPES.every((t) => t.label && t.climate && typeof t.words === "string" && A.CLOSET_CATEGORY_ORDER.includes(t.category)), "a type is missing a field");
  const rows = new Set(A.STARTER_SUGGESTED.map((r) => r.kind).filter(Boolean));
  eq(A.GARMENT_TYPES.filter((t) => t.fills && !rows.has(t.fills)).map((t) => t.kind), [], "fills a row that doesn't exist");
  eq(A.GARMENT_TYPES.filter((t) => t.fills && rows.has(t.kind)).map((t) => t.kind), [], "would be counted in two rows");
});
check("a photographed piece counts toward the row it really covers", () => {
  const piece = (kind) => { const t = A.GARMENT_TYPES.find((x) => x.kind === kind); return { id: kind, kind, category: t.category, climate: t.climate }; };
  const owns = (row, kind) => A.ownedCountFor(rowOf(row), [], [piece(kind)]);
  for (const t of A.GARMENT_TYPES.filter((x) => x.fills)) {
    for (const row of A.STARTER_SUGGESTED.filter((r) => r.kind === t.fills)) eq(A.ownedCountFor(row, [], [piece(t.kind)]), 1, `${t.label} for ${row.label}`);
  }
  eq([owns("s15", "one-piece"), owns("o-dress", "jumpsuit"), owns("s20", "backpack")], [1, 1, 1]);
  eq([owns("s15", "rash-guard"), owns("s19", "ankle-boots"), owns("s1", "other-tops")], [0, 0, 0], "not the same thing");
});
check("a related photo never lowers a number someone gave", () => {
  const four = [{ ...tankArch, qty: 4 }], tee = { id: "g", kind: "t-shirt", category: "tops", climate: "any" };
  eq(A.ownedCountFor(rowOf("s1"), four, [tee]), 4);
  eq(askAbout([["s1", 4]], four, [tee])[0].status, "yes");
  eq(askAbout([["s1", 4]], [], [tee])[0].status, "ask", "one T-shirt doesn't answer for four tops");
  eq(A.ownedCountFor(rowOf("s1"), four, [tee, { ...tee, kind: "tank" }]), 2, "real tanks still win");
});
check("names come from the words in a link, never its ids", () => {
  const n = (path) => A.nameFromLink("https://shop.example" + path);
  eq(n("/us/asos-design/asos-design-midi-dress-in-black/prd/203456789?x=1"), "Asos design midi dress in black");
  eq(n("/p/womens-leggings/Align-Pant-2/_/prod2020012"), "Align Pant 2");
  eq(n("/Ribcage-Straight-Jeans/dp/B08XYZ1234"), "Ribcage Straight Jeans");
  eq(n("/robe-c%C3%B4tel%C3%A9e/123"), "Robe côtelée");
  eq([n("/en-us/productpage.0970819001.html"), n("/us/en/products/E422992-000/00"), n("/"), n("/%E0%A4%A"), A.nameFromLink("nope")], ["", "", "", "", ""]);
});
check("an unknown currency is not shown as dollars", () => eq(A.formatPrice(24.5, null), "24.50"));
check("link photos go through /api/image and camera photos don't", () => {
  const html = render(A.ClosetScreen, { garments: [linkGarment, cameraGarment] });
  ok(html.includes(`src="/api/image?url=${encodeURIComponent(linkGarment.photo)}"`), "link photo skips our image endpoint");
  ok(!html.includes(`src="${linkGarment.photo}"`), "the browser would hit the retailer directly");
  ok(html.includes(`src="${cameraGarment.photo}"`), "camera photo src changed");
});

// The real persistence module, with only the Supabase client replaced.
const garmentsDb = stub("garmentsdb.mjs", `
  export const sent = []; export const rows = [];
  const q = { select: () => q, eq: () => q, order: async () => ({ data: rows }), insert: async (r) => { sent.push(...r); return {}; } };
  export const supabase = { from: () => q };`);
const lib = await import(stub("garments.mjs",
  readFileSync(join(ROOT, "src", "lib", "garments.js"), "utf8").replace(/from "\.\/supabase\.js"/, `from "${garmentsDb}"`)));
const db = await import(garmentsDb);
await lib.addGarments("u1", [cameraGarment, linkGarment]);
db.rows.push({ ...db.sent[0], source_url: null, source_price: null, source_currency: null }, db.sent[1]);
const [cameraBack, linkBack] = await lib.fetchGarments("u1");

check("a camera garment is stored exactly as before", () => {
  // Naming a missing column fails the whole insert, so these keys must not be
  // sent for camera photos or they'd stop saving until migration 005 is run.
  eq(Object.keys(db.sent[0]), ["id", "user_id", "photo", "name", "kind", "category", "climate", "colour"], "columns sent");
  eq(Object.keys(cameraBack), ["id", "photo", "name", "kind", "category", "climate", "colour", "createdAt"], "fields read back");
  ok(!/<a /.test(render(A.GarmentDetail, { garment: cameraBack })), "a camera garment gained a source link");
});
check("a link garment survives the round trip", () => {
  eq([linkBack.linkUrl, linkBack.price, linkBack.currency, linkBack.photo], [PAGE, 24.5, "GBP", linkGarment.photo]);
});

/* ------------------------------------------------------------------ report */

console.log("\n" + "─".repeat(64));
if (failures.length === 0) {
  console.log(`${pass} checks passed.`);
  process.exit(0);
}
console.log(`${pass} passed, ${failures.length} FAILED:\n`);
for (const f of failures) console.log(`  • ${f.label}\n      ${f.message}`);
console.log("\nIf a failure is an intentional change, update the check in the same commit.");
process.exit(1);
