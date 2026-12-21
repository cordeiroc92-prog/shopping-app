import { CLOSET_COLORS } from "../data/catalog.js";
import { withoutAmazonTag } from "./affiliate.js";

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
