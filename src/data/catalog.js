/* ---------------------------------------------------
   STARTER DATA
--------------------------------------------------- */

export const SWATCHES = [
  { hue: "#C79A44", name: "amber" }, { hue: "#74856A", name: "sage" },
  { hue: "#B85C38", name: "clay" }, { hue: "#5B6B8C", name: "denim" },
  { hue: "#8C6A5B", name: "umber" }, { hue: "#A8785B", name: "terracotta" },
  { hue: "#3E4A3D", name: "forest" }, { hue: "#C4A5A0", name: "rose dust" },
];

export const COLOUR_WORD_MAP = {
  black: "#2A2622", white: "#EDE8DE", cream: "#E4DAC4", ivory: "#EDE6D6",
  birch: "#D8CFBE", beige: "#D9C8AE", tan: "#C7A87A", brown: "#6B4B34",
  camel: "#C08A52", blue: "#5B6B8C", navy: "#2E3A52", denim: "#5B6B8C",
  green: "#3E4A3D", olive: "#5C5A3D", sage: "#74856A", red: "#8B3A2E",
  pink: "#C4A5A0", rose: "#C4A5A0", grey: "#8A8172", gray: "#8A8172",
  yellow: "#C79A44", gold: "#C79A44", amber: "#C79A44", orange: "#A8785B",
  terracotta: "#A8785B", rust: "#B85C38", clay: "#B85C38", purple: "#6B5B7A",
  lavender: "#9B8FA8", multi: "#8A8172", stripe: "#8A8172",
};

export const STARTER_PINS = [
  { id: 1, title: "Waffle-knit crewneck", store: "Arket", price: 68, color: "#C4A5A0", tag: "knitwear", category: "knitwear", h: 260, tilt: -2 },
  { id: 2, title: "Wide-leg wool trouser", store: "COS", price: 145, color: "#3E4A3D", tag: "bottoms", category: "bottoms", h: 320, tilt: 1.5 },
  { id: 3, title: "Suede desert boot", store: "Clarks", price: 130, color: "#8C6A5B", tag: "shoes", category: "shoes", h: 230, tilt: -1 },
  { id: 4, title: "Brushed wool overshirt", store: "Toast", price: 175, color: "#5B6B8C", tag: "outerwear", category: "outerwear", h: 300, tilt: 2 },
  { id: 5, title: "Cable-knit scarf", store: "Uniqlo", price: 35, color: "#A8785B", tag: "accessories", category: "accessories", h: 200, tilt: -1.5 },
  { id: 6, title: "Straight denim, raw hem", store: "Levi's", price: 98, color: "#5B6B8C", tag: "bottoms", category: "bottoms", h: 280, tilt: 1 },
];

// Interim shopping catalogue. Until Awin advertiser feeds are approved and
// populated (those bring real brands, deep links and product images), every
// item here is shoppable through our one live partner — Amazon — so the brand
// shown ("Amazon") matches where the link actually goes. buyLinkFor() turns
// each into a tagged Amazon search on its title. `kind` is the fine-grained
// type the shop picker filters on; `popular` seeds the trending fallback shown
// when a user hasn't built a style profile yet. When feed products arrive they
// lead and naturally crowd these out (see allProducts).
export const CATALOG = [
  // Tops
  { id: "tk1", title: "Ribbed scoop-neck tank", store: "Amazon", price: 20, was: 26, color: "#EDE8DE", kind: "tank", tag: "tops", category: "tops", climate: "warm", popular: true },
  { id: "tk2", title: "Linen-blend cami", store: "Amazon", price: 24, was: 24, color: "#E4DAC4", kind: "tank", tag: "tops", category: "tops", climate: "warm" },
  { id: "bl1", title: "Eyelet flutter-sleeve blouse", store: "Amazon", price: 38, was: 48, color: "#EDE8DE", kind: "blouse", tag: "tops", category: "tops", climate: "warm", popular: true },
  { id: "bl2", title: "Off-shoulder linen blouse", store: "Amazon", price: 42, was: 42, color: "#E9D98A", kind: "blouse", tag: "tops", category: "tops", climate: "warm" },
  { id: "bl3", title: "Gauze tie-front top", store: "Amazon", price: 32, was: 40, color: "#A9C3D6", kind: "blouse", tag: "tops", category: "tops", climate: "warm" },
  { id: "cr1", title: "Crochet knit halter top", store: "Amazon", price: 34, was: 34, color: "#E4DAC4", kind: "crochet-top", tag: "tops", category: "tops", climate: "warm", popular: true },
  { id: "cr2", title: "Open-knit crochet cami", store: "Amazon", price: 30, was: 38, color: "#EDE8DE", kind: "crochet-top", tag: "tops", category: "tops", climate: "warm" },
  // Knitwear (cool evenings / city layers)
  { id: "kn1", title: "Fine-knit crew sweater", store: "Amazon", price: 45, was: 45, color: "#A7B49E", kind: "sweater", tag: "knitwear", category: "knitwear", climate: "cool" },
  { id: "kn2", title: "Longline knit cardigan", store: "Amazon", price: 52, was: 68, color: "#E4DAC4", kind: "cardigan", tag: "knitwear", category: "knitwear", climate: "cool", popular: true },
  // Dresses — day
  { id: "sd1", title: "Tiered smocked mini sundress", store: "Amazon", price: 46, was: 58, color: "#C0392B", kind: "sundress", tag: "dresses", category: "dresses", climate: "warm", popular: true },
  { id: "sd2", title: "Gingham babydoll sundress", store: "Amazon", price: 42, was: 42, color: "#E8896B", kind: "sundress", tag: "dresses", category: "dresses", climate: "warm" },
  { id: "sd3", title: "Bell-sleeve cotton mini dress", store: "Amazon", price: 48, was: 48, color: "#EDE8DE", kind: "sundress", tag: "dresses", category: "dresses", climate: "warm" },
  { id: "mx1", title: "Halter-neck flowy maxi dress", store: "Amazon", price: 62, was: 78, color: "#EDE8DE", kind: "maxi-dress", tag: "dresses", category: "dresses", climate: "warm", popular: true },
  { id: "mx2", title: "One-shoulder linen maxi", store: "Amazon", price: 72, was: 72, color: "#E9D98A", kind: "maxi-dress", tag: "dresses", category: "dresses", climate: "warm" },
  { id: "mx3", title: "Embroidered white maxi dress", store: "Amazon", price: 88, was: 110, color: "#EDE8DE", kind: "maxi-dress", tag: "dresses", category: "dresses", climate: "warm" },
  // Dresses — evening / cruise
  { id: "sl1", title: "Satin bias slip dress", store: "Amazon", price: 54, was: 54, color: "#D9B8B0", kind: "slip-dress", tag: "dresses", category: "dresses", climate: "any", popular: true },
  { id: "sl2", title: "Midi slip dress", store: "Amazon", price: 48, was: 60, color: "#A7B49E", kind: "slip-dress", tag: "dresses", category: "dresses", climate: "any" },
  { id: "ck1", title: "Ruched cocktail midi dress", store: "Amazon", price: 68, was: 84, color: "#C0392B", kind: "cocktail-dress", tag: "dresses", category: "dresses", climate: "any", popular: true },
  { id: "ck2", title: "Cut-out jersey midi dress", store: "Amazon", price: 58, was: 58, color: "#2A2622", kind: "cocktail-dress", tag: "dresses", category: "dresses", climate: "any" },
  { id: "gw1", title: "Sequin slip gown", store: "Amazon", price: 118, was: 148, color: "#C9A227", kind: "gown", tag: "dresses", category: "dresses", climate: "any", popular: true },
  { id: "gw2", title: "Draped one-shoulder gown", store: "Amazon", price: 98, was: 98, color: "#2E3A52", kind: "gown", tag: "dresses", category: "dresses", climate: "any" },
  // One-piece outfits & sets
  { id: "rm1", title: "Linen tie-strap romper", store: "Amazon", price: 44, was: 52, color: "#E4DAC4", kind: "romper", tag: "dresses", category: "dresses", climate: "warm", popular: true },
  { id: "rm2", title: "Halter playsuit romper", store: "Amazon", price: 40, was: 40, color: "#E8896B", kind: "romper", tag: "dresses", category: "dresses", climate: "warm" },
  { id: "jp1", title: "Wide-leg palazzo jumpsuit", store: "Amazon", price: 64, was: 80, color: "#2A2622", kind: "jumpsuit", tag: "dresses", category: "dresses", climate: "any", popular: true },
  { id: "jp2", title: "Halter culotte jumpsuit", store: "Amazon", price: 58, was: 58, color: "#4FB0A5", kind: "jumpsuit", tag: "dresses", category: "dresses", climate: "any" },
  { id: "co1", title: "Linen top & shorts co-ord", store: "Amazon", price: 56, was: 70, color: "#E4DAC4", kind: "coord", tag: "dresses", category: "dresses", climate: "warm", popular: true },
  { id: "co2", title: "Crochet top & skirt set", store: "Amazon", price: 62, was: 62, color: "#EDE8DE", kind: "coord", tag: "dresses", category: "dresses", climate: "warm" },
  // Swimwear
  { id: "bk1", title: "Triangle string bikini set", store: "Amazon", price: 34, was: 44, color: "#C0392B", kind: "bikini", tag: "swimwear", category: "swimwear", climate: "water", popular: true },
  { id: "bk2", title: "High-waisted bikini set", store: "Amazon", price: 38, was: 38, color: "#A7B49E", kind: "bikini", tag: "swimwear", category: "swimwear", climate: "water" },
  { id: "bk3", title: "Bandeau bikini set", store: "Amazon", price: 36, was: 46, color: "#E9D98A", kind: "bikini", tag: "swimwear", category: "swimwear", climate: "water" },
  { id: "bk4", title: "Crochet triangle bikini", store: "Amazon", price: 42, was: 42, color: "#E4DAC4", kind: "bikini", tag: "swimwear", category: "swimwear", climate: "water" },
  { id: "op1", title: "Minimalist one-piece swimsuit", store: "Amazon", price: 46, was: 58, color: "#EDE8DE", kind: "one-piece", tag: "swimwear", category: "swimwear", climate: "water", popular: true },
  { id: "op2", title: "Cut-out one-piece swimsuit", store: "Amazon", price: 52, was: 52, color: "#2A2622", kind: "one-piece", tag: "swimwear", category: "swimwear", climate: "water" },
  { id: "op3", title: "Textured scoop-back maillot", store: "Amazon", price: 48, was: 60, color: "#E8896B", kind: "one-piece", tag: "swimwear", category: "swimwear", climate: "water" },
  { id: "cv1", title: "Crochet beach cover-up dress", store: "Amazon", price: 40, was: 52, color: "#E4DAC4", kind: "coverup", tag: "swimwear", category: "swimwear", climate: "water", popular: true },
  { id: "cv2", title: "Sheer chiffon sarong", store: "Amazon", price: 24, was: 24, color: "#EDE8DE", kind: "coverup", tag: "swimwear", category: "swimwear", climate: "water" },
  { id: "cv3", title: "Mesh cover-up maxi skirt", store: "Amazon", price: 32, was: 40, color: "#A9C3D6", kind: "coverup", tag: "swimwear", category: "swimwear", climate: "water" },
  { id: "kf1", title: "Embroidered kaftan", store: "Amazon", price: 58, was: 72, color: "#EDE8DE", kind: "kaftan", tag: "swimwear", category: "swimwear", climate: "warm", popular: true },
  { id: "kf2", title: "Printed silk-feel kaftan", store: "Amazon", price: 48, was: 48, color: "#4FB0A5", kind: "kaftan", tag: "swimwear", category: "swimwear", climate: "warm" },
  // Bottoms
  { id: "wp1", title: "Wide-leg linen trousers", store: "Amazon", price: 48, was: 60, color: "#E4DAC4", kind: "wide-leg-pants", tag: "bottoms", category: "bottoms", climate: "warm", popular: true },
  { id: "wp2", title: "Palazzo pull-on pants", store: "Amazon", price: 42, was: 42, color: "#2A2622", kind: "wide-leg-pants", tag: "bottoms", category: "bottoms", climate: "warm" },
  { id: "sh1", title: "High-rise linen shorts", store: "Amazon", price: 32, was: 32, color: "#E9D98A", kind: "shorts", tag: "bottoms", category: "bottoms", climate: "warm", popular: true },
  { id: "sh2", title: "Denim cut-off shorts", store: "Amazon", price: 36, was: 46, color: "#A9C3D6", kind: "shorts", tag: "bottoms", category: "bottoms", climate: "warm" },
  { id: "jn1", title: "High-rise straight-leg jeans", store: "Amazon", price: 52, was: 52, color: "#5B6B8C", kind: "jeans", tag: "bottoms", category: "bottoms", climate: "any", popular: true },
  { id: "jn2", title: "Wide-leg cropped jeans", store: "Amazon", price: 56, was: 70, color: "#2E3A52", kind: "jeans", tag: "bottoms", category: "bottoms", climate: "any" },
  { id: "sk1", title: "Flowy midi skirt", store: "Amazon", price: 40, was: 40, color: "#E8896B", kind: "skirt", tag: "bottoms", category: "bottoms", climate: "warm", popular: true },
  { id: "sk2", title: "Linen wrap maxi skirt", store: "Amazon", price: 46, was: 58, color: "#E4DAC4", kind: "skirt", tag: "bottoms", category: "bottoms", climate: "warm" },
  { id: "sk3", title: "Sequin midi skirt", store: "Amazon", price: 54, was: 54, color: "#C9A227", kind: "skirt", tag: "bottoms", category: "bottoms", climate: "any" },
  // Outerwear / layers
  { id: "bz1", title: "Relaxed linen blazer", store: "Amazon", price: 72, was: 90, color: "#E4DAC4", kind: "blazer", tag: "outerwear", category: "outerwear", climate: "any", popular: true },
  { id: "bz2", title: "Cropped tailored blazer", store: "Amazon", price: 68, was: 68, color: "#2E3A52", kind: "blazer", tag: "outerwear", category: "outerwear", climate: "any" },
  { id: "dj1", title: "Classic cropped denim jacket", store: "Amazon", price: 54, was: 68, color: "#5B6B8C", kind: "denim-jacket", tag: "outerwear", category: "outerwear", climate: "any", popular: true },
  { id: "ct1", title: "Lightweight trench coat", store: "Amazon", price: 88, was: 110, color: "#C7A87A", kind: "coat", tag: "outerwear", category: "outerwear", climate: "cool" },
  { id: "rn1", title: "Packable rain jacket", store: "Amazon", price: 48, was: 48, color: "#A7B49E", kind: "rain-jacket", tag: "outerwear", category: "outerwear", climate: "rain", popular: true },
  // Shoes
  { id: "sn1", title: "Clean leather low-top sneakers", store: "Amazon", price: 62, was: 78, color: "#EDE8DE", kind: "sneakers", tag: "shoes", category: "shoes", climate: "any", popular: true },
  { id: "sa1", title: "Strappy flat sandals", store: "Amazon", price: 34, was: 44, color: "#C7A87A", kind: "sandals", tag: "shoes", category: "shoes", climate: "warm", popular: true },
  { id: "sa2", title: "Square-toe slide sandals", store: "Amazon", price: 38, was: 38, color: "#6B4B34", kind: "sandals", tag: "shoes", category: "shoes", climate: "warm" },
  { id: "es1", title: "Espadrille wedge sandals", store: "Amazon", price: 52, was: 66, color: "#C7A87A", kind: "espadrilles", tag: "shoes", category: "shoes", climate: "warm", popular: true },
  { id: "es2", title: "Flat lace-up espadrilles", store: "Amazon", price: 42, was: 42, color: "#E4DAC4", kind: "espadrilles", tag: "shoes", category: "shoes", climate: "warm" },
  { id: "hs1", title: "Strappy block-heel sandals", store: "Amazon", price: 58, was: 72, color: "#C9A227", kind: "heeled-sandals", tag: "shoes", category: "shoes", climate: "any", popular: true },
  { id: "hs2", title: "Barely-there stiletto sandals", store: "Amazon", price: 62, was: 62, color: "#2A2622", kind: "heeled-sandals", tag: "shoes", category: "shoes", climate: "any" },
  // Bags
  { id: "st1", title: "Oversized raffia straw tote", store: "Amazon", price: 44, was: 56, color: "#E4DAC4", kind: "straw-tote", tag: "bags", category: "bags", climate: "warm", popular: true },
  { id: "st2", title: "Woven crochet beach bag", store: "Amazon", price: 38, was: 38, color: "#EDE8DE", kind: "straw-tote", tag: "bags", category: "bags", climate: "warm" },
  { id: "cb1", title: "Leather crossbody bag", store: "Amazon", price: 58, was: 74, color: "#6B4B34", kind: "crossbody", tag: "bags", category: "bags", climate: "any", popular: true },
  { id: "cb2", title: "Quilted chain crossbody", store: "Amazon", price: 64, was: 64, color: "#2A2622", kind: "crossbody", tag: "bags", category: "bags", climate: "any" },
  { id: "cl1", title: "Embellished evening clutch", store: "Amazon", price: 42, was: 54, color: "#C9A227", kind: "clutch", tag: "bags", category: "bags", climate: "any", popular: true },
  { id: "cl2", title: "Satin envelope clutch", store: "Amazon", price: 34, was: 34, color: "#D9B8B0", kind: "clutch", tag: "bags", category: "bags", climate: "any" },
  // Accessories
  { id: "sg1", title: "Oversized square sunglasses", store: "Amazon", price: 26, was: 34, color: "#2A2622", kind: "sunglasses", tag: "accessories", category: "accessories", climate: "warm", popular: true },
  { id: "sg2", title: "Cat-eye acetate sunglasses", store: "Amazon", price: 28, was: 28, color: "#6B4B34", kind: "sunglasses", tag: "accessories", category: "accessories", climate: "warm" },
  { id: "hat1", title: "Wide-brim straw sun hat", store: "Amazon", price: 34, was: 44, color: "#C79A44", kind: "sun-hat", tag: "accessories", category: "accessories", climate: "warm", popular: true },
  { id: "hat2", title: "Packable panama hat", store: "Amazon", price: 30, was: 30, color: "#E4DAC4", kind: "sun-hat", tag: "accessories", category: "accessories", climate: "warm" },
  { id: "scf1", title: "Silk hair scarf", store: "Amazon", price: 18, was: 24, color: "#E8896B", kind: "scarf", tag: "accessories", category: "accessories", climate: "any", popular: true },
  { id: "scf2", title: "Lightweight woven scarf", store: "Amazon", price: 24, was: 24, color: "#A9C3D6", kind: "scarf", tag: "accessories", category: "accessories", climate: "cool" },
  { id: "er1", title: "Statement drop earrings", store: "Amazon", price: 22, was: 28, color: "#C9A227", kind: "earrings", tag: "accessories", category: "accessories", climate: "any", popular: true },
  { id: "er2", title: "Shell hoop earrings", store: "Amazon", price: 18, was: 18, color: "#EDE8DE", kind: "earrings", tag: "accessories", category: "accessories", climate: "warm" },
];

// Card background per category for the closet swipe (no product images for
// archetypes, so the category colour carries the visual).
export const CLOSET_COLORS = {
  tops: "#C4A5A0", knitwear: "#C79A44", outerwear: "#5B6B8C", bottoms: "#3E4A3D",
  dresses: "#B85C38", shoes: "#8C6A5B", swimwear: "#74856A", accessories: "#A8785B", bags: "#6B5B7A",
};
