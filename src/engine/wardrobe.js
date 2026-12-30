import { CLOSET_COLORS } from "../data/catalog.js";
import { withoutAmazonTag } from "./affiliate.js";
import { WARDROBE_ARCHETYPES, TYPE_WORDS } from "../data/packing-rows.js";

// A closet piece is an archetype ("Jeans") by default, but it can optionally be
// linked to a real product so the closet shows an actual photo and a buy link
// that earns commission when someone shops it from a public closet. The link is
// a lightweight snapshot of the feed/catalog item — crucially it carries
// `sourceUrl`, the tracked affiliate deep link, when one exists. Until the
// product feed is populated, catalog stand-ins have no sourceUrl and buyLinkFor
// degrades to a retailer search, so the UI works now and monetises later.
export function productRefFrom(item) {
  if (!item) return null;
  return {
    title: item.title,
    store: item.store,
    price: item.price,
    color: item.color,
    kind: item.kind || null,
    imageUrl: item.imageUrl || null,
    sourceUrl: item.sourceUrl || null,
  };
}

// A garment built from what /api/unfurl read off a product page. Same shape as
// a photographed one plus where it came from. `photo` holds the REMOTE image
// URL, not base64. Kind and category start empty, like a camera photo's: the
// page's own wording isn't reliable enough to tell a trip what you own.
export function garmentFromLink(id, page) {
  return {
    id, photo: page.image || null, name: page.title || "",
    kind: null, category: null, climate: null, colour: null,
    linkUrl: withoutAmazonTag(page.url),
    price: page.price ?? null,
    currency: page.currency ?? null,
  };
}

// The visual colour for a piece: the linked product's colour if it has one,
// otherwise the category swatch.
export function pieceColor(w) {
  return (w.product && w.product.color) || CLOSET_COLORS[w.category] || "#8A8172";
}

export function requiredClimateFor(item) {
  // Items declare their own climate now; fall back to a category default.
  if (item.climate) return item.climate;
  switch (item.category) {
    case "tops": return "warm";
    case "knitwear": return "cool";
    case "outerwear": return "cool";
    case "swimwear": return "water";
    default: return "any";
  }
}

export function pieceSuits(piece, climate) {
  return climate === "any" || piece.climate === "any" || piece.climate === climate;
}

export function closetMatchesFor(item, wardrobe) {
  if (!item.category) return [];
  const climate = requiredClimateFor(item);
  // Match on the fine-grained kind when both sides declare one, so an owned belt
  // doesn't get counted as owning sunglasses just because both are "accessories".
  // Fall back to category only when kind data is missing.
  return wardrobe.filter((w) => {
    if (!pieceSuits(w, climate)) return false;
    if (item.kind && w.kind) return w.kind === item.kind;
    return w.category === item.category;
  });
}

// How many of a packing row the user actually owns, counting both models:
// archetype rows carry a quantity ("Tank tops ×3"), individual garments count
// one each. Someone who photographed three real tanks AND swiped "3 tank tops"
// during trip setup would otherwise be told they own six — so a kind that has
// real garments ignores the archetype estimate for that kind. Photographs are
// the better evidence.
export function ownedCountFor(item, wardrobe, garments = []) {
  const climate = requiredClimateFor(item);
  const matchesItem = (x) => {
    if (!pieceSuits(x, climate)) return false;
    if (item.kind && x.kind) return x.kind === item.kind;
    return x.category === item.category;
  };
  if (!item.category) return 0;
  const realPieces = garments.filter(matchesItem).length;
  if (realPieces > 0) return realPieces;
  return closetMatchesFor(item, wardrobe).reduce((n, w) => n + (w.qty || 0), 0);
}

// The closet type a packing row is answered with.
export function archetypeFor(item) {
  return (item.kind && WARDROBE_ARCHETYPES.find((a) => a.kind === item.kind)) ||
    WARDROBE_ARCHETYPES.find((a) => a.category === item.category) || null;
}

/* What to ask in "What do you already have?", one entry per closet type.

   Rows that share a type (sandals and flip-flops) become one question for the
   combined number, because one answer covers both.

   A stored quantity means "at least this many": it came from tapping Yes, or
   from an older count. `exact` holds the types where someone gave a number that
   fell short, so FLY knows the gap is real. An exact entry only counts while it
   still matches the closet; if the closet changed elsewhere, it's stale.

   status: photos  enough evidence already, nothing to ask
           yes     has enough
           short   told us an exact number, and it isn't enough
           more    had at least `have` before; this trip needs more
           ask     never answered */
export function ownedQuestions(rows, wardrobe, garments = [], exact = {}) {
  const byType = new Map();
  for (const { item, need } of rows) {
    const type = archetypeFor(item);
    if (!type) continue;
    const q = byType.get(type.id);
    if (q) { q.need += need; q.also.push(item.label); }
    else byType.set(type.id, { type, item, label: item.label, need, also: [] });
  }
  return [...byType.values()].map((q) => {
    const fromPhotos = ownedCountFor(q.item, [], garments);
    const have = (wardrobe.find((w) => w.id === q.type.id) || {}).qty || 0;
    const status = fromPhotos > 0 ? "photos"
      : have >= q.need ? "yes"
      : exact[q.type.id] === have ? "short"
      : have > 0 ? "more" : "ask";
    return { ...q, have, fromPhotos, status };
  });
}

const plainWords = (text) => text.toLowerCase().split(/[\s/]+/).flatMap((w) => [w.replace(/[^a-z0-9]/g, ""), ...w.split("-")]).filter(Boolean);

// Closet types matching what someone typed, best first: a match on the type's
// own name beats a match on its category or another word for it.
export function searchTypes(query) {
  const asked = query.toLowerCase().split(/[\s/]+/).map((w) => w.replace(/[^a-z0-9]/g, "")).filter(Boolean);
  if (asked.length === 0) return WARDROBE_ARCHETYPES;
  const hits = (words) => asked.every((q) => words.some((w) => w.startsWith(q) || (q.length > 3 && q.endsWith("s") && w.startsWith(q.slice(0, -1)))));
  const byName = WARDROBE_ARCHETYPES.filter((t) => hits(plainWords(t.label)));
  const byOther = WARDROBE_ARCHETYPES.filter((t) => !byName.includes(t) && hits(plainWords(`${t.label} ${t.category} ${TYPE_WORDS[t.kind] || ""}`)));
  return [...byName, ...byOther];
}
