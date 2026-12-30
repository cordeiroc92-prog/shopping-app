import { STARTER_SUGGESTED, GARMENT_TYPES } from "../data/packing-rows.js";

/* FIND SIMILAR
   What someone looking at a shared list can shop for: real products from the
   feed when there are any of that exact type, and always a search. */

// Labels that read well on a list but search badly.
const SEARCH_AS = {
  "Tops & tanks": "tank tops",
  "Blouses & linen shirts": "linen blouses",
  "Evening layer": "cardigans",
  "Nicer dress or jumpsuit": "dressy dresses",
  "Second pair of comfortable shoes": "comfortable walking shoes",
  "Day bag": "crossbody bags",
  "Trench / coat": "trench coats",
  "Smart flats or loafers": "flats and loafers",
};

// The words to search for. A colour goes in front of the item ("black jeans").
export function searchWords(item, colour = "") {
  const row = STARTER_SUGGESTED.find((r) => r.label === item.label && r.search);
  const words = row ? row.search.replace(/^womens /, "")
    : (SEARCH_AS[item.label] || item.label.replace(/^Other /, "").split(/ (?:\/|&|or) /)[0]).toLowerCase();
  return [colour.toLowerCase(), words].filter(Boolean).join(" ");
}
// Clothes, and gear whose own search says so, are searched as women's.
export const searchTitle = (item, colour = "") => {
  const gear = STARTER_SUGGESTED.find((r) => r.label === item.label && r.search);
  return `${!gear || gear.search.startsWith("womens ") ? "womens " : ""}${searchWords(item, colour)}`;
};

// Shops don't say what type a product is beyond "bags", so its title has to.
const NOT_A_BAG = /wallet|keychain|briefcase|laptop|cosmetic|toiletry|makeup|pouch|\binch|\bset\b/i;
const TITLE_SAYS = {
  crossbody: /cross-?body|messenger|sling/i,
  clutch: /clutch/i,
  backpack: /backpack/i,
  tote: /\btote/i,
  "straw-tote": /(straw|raffia).*tote/i,
  "shoulder-bag": /shoulder|handbag/i,
  watch: /\bwatch\b/i,
};
const BAGS = new Set(GARMENT_TYPES.filter((t) => t.category === "bags").map((t) => t.kind));

/* Real products of the same type, never a near miss: a raincoat must not open
   onto handbags because bags are all the feed has. `sourceUrl` is what makes a
   product real; the sample catalogue has none, and must never appear here. */
export function similarProducts(item, products, max = 6) {
  if (!item.kind) return [];
  const says = TITLE_SAYS[item.kind];
  return products.filter((p) => {
    if (!p.sourceUrl) return false;
    if (p.kind) return p.kind === item.kind;
    const title = p.title || "";
    return !!says && says.test(title) && !(BAGS.has(item.kind) && NOT_A_BAG.test(title));
  }).slice(0, max);
}
