import { CLOSET_COLORS } from "../data/catalog.js";
import { withoutAmazonTag } from "./affiliate.js";
import { WARDROBE_ARCHETYPES, GARMENT_TYPES, OTHER_TYPES } from "../data/packing-rows.js";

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

// The packing row a photographed piece also covers (see GARMENT_TYPES). Quick
// counts are left out: they answer one specific question, and a number someone
// gave for bikinis shouldn't change because of a number they gave for something
// else.
const FILLS = new Map(GARMENT_TYPES.filter((t) => t.fills).map((t) => [t.kind, t.fills]));
const fillsRow = (piece, item) => piece.qty == null && !!item.kind && FILLS.get(piece.kind) === item.kind;

export function closetMatchesFor(item, wardrobe) {
  if (!item.category) return [];
  const climate = requiredClimateFor(item);
  // Match on the fine-grained kind when both sides declare one, so an owned belt
  // doesn't get counted as owning sunglasses just because both are "accessories".
  // Fall back to category only when kind data is missing.
  return wardrobe.filter((w) => {
    if (fillsRow(w, item)) return true;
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
//
// A related piece is weaker evidence: one photographed T-shirt doesn't disprove
// "I have 4 tops". So with only related pieces, the larger number stands.
export function ownedCountFor(item, wardrobe, garments = []) {
  if (!item.category) return 0;
  const pieces = closetMatchesFor(item, garments);
  if (pieces.some((p) => !fillsRow(p, item))) return pieces.length;
  return Math.max(pieces.length, closetMatchesFor(item, wardrobe).reduce((n, w) => n + (w.qty || 0), 0));
}

// The closet type a packing row is answered with.
export function archetypeFor(item) {
  // Types outside the quick-count deck work too: same shape, their own id.
  return (item.kind && (WARDROBE_ARCHETYPES.find((a) => a.kind === item.kind) || GARMENT_TYPES.find((a) => a.kind === item.kind))) ||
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
    if (q) { q.need += need; q.also.push(item.label); q.rows.push({ item, need }); }
    else byType.set(type.id, { type, item, label: item.label, need, also: [], rows: [{ item, need }] });
  }
  return [...byType.values()].map((q) => {
    const pieces = closetMatchesFor(q.item, garments);
    // Only pieces of this very type settle it; see ownedCountFor.
    const fromPhotos = pieces.some((p) => !fillsRow(p, q.item)) ? pieces.length : 0;
    const have = (wardrobe.find((w) => w.id === q.type.id) || {}).qty || 0;
    const status = fromPhotos > 0 ? "photos"
      : Math.max(have, pieces.length) >= q.need ? "yes"
      : exact[q.type.id] === have ? "short"
      : have > 0 ? "more" : "ask";
    return { ...q, have, fromPhotos, status, related: pieces.length };
  });
}

/* What FLY can honestly say about each packing row:

   have     how many of the ones needed are known to be there
   missing  how many to find. Only above 0 when someone told us so.
   unsure   not enough is known, so ask. Never call these missing: skipping a
            question isn't the same as owning none, and a few photographed
            pieces don't prove the closet stops there.

   Rows that share a closet type share its pieces, first row first. `haveQty` is
   an answer given for this trip alone, and it wins. */
export function ownershipByRow(rows, wardrobe, garments = [], exact = {}) {
  const out = new Map();
  for (const q of ownedQuestions(rows, wardrobe, garments, exact)) {
    let left = q.status === "photos" ? q.fromPhotos : Math.max(q.have, q.related);
    for (const { item, need } of q.rows) {
      const told = item.haveQty != null;
      const have = Math.min(need, told ? item.haveQty : left);
      const known = told || have >= need || q.status === "short";
      left = Math.max(0, left - have);
      out.set(item.id, { need, have, missing: known ? need - have : 0, unsure: !known, question: q });
    }
  }
  return out;
}

const plainWords = (text) => text.toLowerCase().split(/[\s/]+/).flatMap((w) => [w.replace(/[^a-z0-9]/g, ""), ...w.split("-")]).filter(Boolean);

// Garment types matching what someone typed, best first: a match on the type's
// own name beats a match on its category or another word for it, and "Other …"
// always comes last.
export function searchTypes(query) {
  const asked = query.toLowerCase().split(/[\s/]+/).map((w) => w.replace(/[^a-z0-9]/g, "")).filter(Boolean);
  if (asked.length === 0) return GARMENT_TYPES;
  const hits = (text) => { const words = plainWords(text); return asked.every((q) => words.some((w) => w.startsWith(q) || (q.length > 3 && q.endsWith("s") && w.startsWith(q.slice(0, -1))))); };
  const rank = (t) => (!hits(`${t.label} ${t.category} ${t.words}`) ? 0 : OTHER_TYPES.includes(t) ? 1 : hits(t.label) ? 3 : 2);
  return GARMENT_TYPES.map((t) => [rank(t), t]).filter(([r]) => r > 0).sort((a, b) => b[0] - a[0]).map(([, t]) => t);
}
