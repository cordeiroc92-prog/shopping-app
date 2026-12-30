// Maps a store/feed category string onto the app's store-style taxonomy so the
// Discover filter, the closet, and shop matching all speak the same language.
// Feed products arrive with whatever wording the merchant uses ("Jackets",
// "T-Shirts"); this folds those into the nine categories the app understands.
export const CATEGORY_ALIASES = {
  top: "tops", tops: "tops", tee: "tops", "t-shirt": "tops", tshirt: "tops", shirt: "tops", shirts: "tops", blouse: "tops",
  knit: "knitwear", knitwear: "knitwear", sweater: "knitwear", jumper: "knitwear", cardigan: "knitwear",
  outerwear: "outerwear", jacket: "outerwear", jackets: "outerwear", coat: "outerwear", coats: "outerwear", raincoat: "outerwear", blazer: "outerwear",
  bottom: "bottoms", bottoms: "bottoms", trouser: "bottoms", trousers: "bottoms", pant: "bottoms", pants: "bottoms", jean: "bottoms", jeans: "bottoms", denim: "bottoms", short: "bottoms", shorts: "bottoms", skirt: "bottoms", tailoring: "bottoms",
  dress: "dresses", dresses: "dresses",
  shoe: "shoes", shoes: "shoes", footwear: "shoes", boot: "shoes", sneaker: "shoes", sandal: "shoes",
  swim: "swimwear", swimwear: "swimwear", swimsuit: "swimwear",
  bag: "bags", bags: "bags", handbag: "bags", tote: "bags", backpack: "bags",
  accessory: "accessories", accessories: "accessories", belt: "accessories", scarf: "accessories", hat: "accessories", sunglasses: "accessories",
};

// Keyword dictionary for auto-tagging climate from a product's name and
// description. Feed products arrive with no weather signal at all, only a
// merchant category, so this is what stops a wool sweater and a linen tank
// both defaulting to "any" and showing up on every trip regardless of
// forecast. Ordered rain > water > cool > warm on purpose: a "waterproof
// swim" item should read as rain gear before it reads as beachwear, since
// rain is the more specific, more actionable signal for packing.
export const CLIMATE_KEYWORDS = {
  rain: [
    "rain", "raincoat", "waterproof", "water-resistant", "water resistant",
    "showerproof", "anorak", "poncho", "storm", "weatherproof", "drizzle",
  ],
  water: [
    "swim", "swimsuit", "swimwear", "bikini", "board short", "boardshort",
    "trunks", "one-piece", "one piece", "rashguard", "rash guard", "bathing suit",
  ],
  cool: [
    "wool", "cashmere", "fleece", "thermal", "puffer", "parka", "quilted",
    "shearling", "corduroy", "flannel", "sherpa", "insulated", "heavyweight",
    "knit", "sweater", "jumper", "cardigan", "turtleneck", "overcoat",
    "peacoat", "wind-proof", "down jacket", "chunky knit", "fleece-lined",
  ],
  warm: [
    "linen", "seersucker", "lightweight", "breathable", "mesh", "tank",
    "sleeveless", "shorts", "sandal", "flip flop", "sundress", "poplin",
    "short sleeve", "crop top", "sun hat", "sunglasses", "beach", "tropical",
  ],
};

export const CLIMATE_PRIORITY = ["rain", "water", "cool", "warm"];

/* ---------------------------------------------------
   TRIP CONTEXT — what you'll be DOING, not just where you're going.

   The forecast tells FLY what the weather demands. It can't tell it that
   there's one nice dinner booked, or a wedding, or two days of meetings — and
   those are exactly the things people over- and under-pack for. Without this
   the app will never suggest a slip dress or heeled sandals, because nothing
   in the weather asks for them.

   Every plan here has to change the list; a check proves it. A plan does that
   through rows made for it (`occasions`) or by calling for a row the weather
   alone wouldn't (`alsoFor`, plan id -> the reason shown).
--------------------------------------------------- */
export const PLAN_GROUPS = ["Exploring", "Going out", "On the water", "Active", "Also"];
export const OCCASIONS = [
  { id: "walking", group: "Exploring", label: "Lots of walking", note: "sightseeing on foot" },
  { id: "hiking", group: "Exploring", label: "Hiking", note: "trails and uneven ground" },
  { id: "sites", group: "Exploring", label: "Temples or churches", note: "covered shoulders and knees" },
  { id: "safari", group: "Exploring", label: "Safari or wildlife", note: "neutral layers and long sleeves" },
  { id: "camping", group: "Exploring", label: "Camping", note: "nights outdoors" },
  { id: "dinners", group: "Going out", label: "Dinner plans", note: "one nicer look" },
  { id: "nights", group: "Going out", label: "Bars or dancing", note: "something for a night out" },
  { id: "festival", group: "Going out", label: "Concert or festival", note: "long days on your feet" },
  { id: "event", group: "Going out", label: "Wedding or event", note: "something formal" },
  { id: "beach", group: "On the water", label: "Beach days", note: "even if you're staying inland" },
  { id: "pool", group: "On the water", label: "Pool or spa", note: "swimwear in any season" },
  { id: "boat", group: "On the water", label: "Boat or cruise", note: "breezy decks" },
  { id: "watersports", group: "On the water", label: "Snorkeling or surfing", note: "time in the water" },
  { id: "workout", group: "Active", label: "Gym, running or yoga", note: "workout clothes" },
  { id: "cycling", group: "Active", label: "Cycling", note: "long rides" },
  { id: "snow", group: "Active", label: "Skiing or snow", note: "warm, dry layers" },
  { id: "work", group: "Also", label: "Work days", note: "smart enough for a meeting" },
  { id: "kids", group: "Also", label: "Traveling with kids", note: "a few extras for the journey" },
];

// Candidate packing catalogue. This is deliberately broad — recommendFor()
// hides anything the weather/geography doesn't call for, so the *visible* list
// stays tight and specific to each trip (a hot beach week and a cold city break
// surface almost entirely different items from the same source list).
//
// Gating fields (all optional; any that are set must pass):
//   warmMin  show only if the daytime high reaches this (°C)
//   coolMax  show only if the nightly low drops to this or below (°C)
//   rain     show only if rain is forecast
//   sun      show only if it's sunny OR hot (UV matters even under cloud)
//   coastal  show only if the trip has coastal days
// Quantity fields: perDays / qtyMin / qtyMax / spare (one extra).
// why: picks a live, weather-driven subtitle ("warm days up to 32°C").
// climate: steers which shop products match this item.
export const STARTER_SUGGESTED = [
  // Warm-weather clothing. `kind` is the fine-grained type the shop picker
  // matches on (category alone lumps sunglasses, hats and belts together).
  { id: "s1", label: "Tops & tanks", reason: "everyday warm-weather basics", packed: false, category: "tops", kind: "tank", climate: "warm", warmMin: 22, perDays: 2, qtyMin: 3, qtyMax: 9, why: "warm" },
  { id: "s2", label: "Blouses & linen shirts", reason: "breathable for the heat", packed: false, category: "tops", kind: "blouse", climate: "warm", warmMin: 23, perDays: 2, qtyMin: 2, qtyMax: 6 },
  { id: "s3", label: "Shorts", reason: "hot daytime highs", packed: false, category: "bottoms", kind: "shorts", climate: "warm", warmMin: 23, perDays: 3, qtyMin: 2, qtyMax: 5 },
  { id: "s4", label: "Sundresses", reason: "easy warm-weather outfits", packed: false, category: "dresses", kind: "sundress", climate: "warm", warmMin: 24, perDays: 3, qtyMin: 1, qtyMax: 4 },
  { id: "s24", label: "Maxi dress", reason: "day-to-dinner in the heat", packed: false, category: "dresses", kind: "maxi-dress", climate: "warm", warmMin: 24, perDays: 5, qtyMin: 1, qtyMax: 2 },
  { id: "s5", label: "Sandals", reason: "warm-weather footwear", packed: false, category: "shoes", kind: "sandals", climate: "warm", warmMin: 23 },
  // Cool / cold clothing
  { id: "s6", label: "Knit sweaters", reason: "for the cold", packed: false, category: "knitwear", kind: "sweater", climate: "cool", coolMax: 13, perDays: 4, qtyMin: 1, qtyMax: 3, why: "cool" },
  { id: "s7", label: "Warm coat", reason: "cold days and nights", packed: false, category: "outerwear", kind: "coat", climate: "cool", coolMax: 6, alsoFor: { snow: "for the slopes and the cold" } },
  { id: "s8", label: "Evening layer", reason: "cooler evenings", packed: false, category: "knitwear", kind: "cardigan", climate: "cool", coolMax: 17, perDays: 5, qtyMin: 1, qtyMax: 2, why: "cool", alsoFor: { boat: "it gets breezy on deck", camping: "for sitting out after dark" } },
  { id: "s9", label: "Light scarf", reason: "cooler mornings", packed: false, category: "accessories", kind: "scarf", climate: "cool", coolMax: 12, why: "cool", alsoFor: { sites: "to cover your shoulders" } },
  // Cold-weather basics. `fewerIfWarm`: when the days are warm these are only
  // for cool evenings, so the smallest number is enough.
  { id: "s28", label: "Long-sleeve tops", reason: "layers for the cold", packed: false, category: "tops", kind: "long-sleeve", climate: "any", coolMax: 14, perDays: 2, qtyMin: 1, qtyMax: 5, fewerIfWarm: true, alsoFor: { safari: "covers your arms from sun and insects" } },
  { id: "s26", label: "Jeans", reason: "for cooler days", packed: false, category: "bottoms", kind: "jeans", climate: "any", coolMax: 14, perDays: 5, qtyMin: 1, qtyMax: 2, fewerIfWarm: true },
  { id: "s27", label: "Warm pants", reason: "for the coldest days", packed: false, category: "bottoms", kind: "casual-pants", climate: "any", coolMax: 8, perDays: 5, qtyMin: 1, qtyMax: 2, fewerIfWarm: true },
  { id: "s29", label: "Warm boots", reason: "cold or wet streets", packed: false, category: "shoes", kind: "ankle-boots", climate: "cool", coolMax: 3, alsoFor: { snow: "for snowy streets" } },
  { id: "s30", label: "Gloves", reason: "near freezing", packed: false, category: "accessories", kind: "gloves", climate: "cool", coolMax: 3, why: "cool", alsoFor: { snow: "for the snow" } },
  { id: "s31", label: "Warm hat", reason: "near freezing", packed: false, category: "accessories", kind: "beanie", climate: "cool", coolMax: 3, why: "cool", alsoFor: { snow: "for the snow" } },
  { id: "s32", label: "Thermal base layers", search: "womens thermal base layer set", reason: "below freezing", packed: false, category: null, coolMax: -3, perDays: 4, qtyMin: 1, qtyMax: 2, why: "cool", alsoFor: { snow: "under your ski layers" } },
  // Rain
  { id: "s10", label: "Light rain jacket", reason: "in case of rain", packed: false, category: "outerwear", kind: "rain-jacket", climate: "rain", rain: true, why: "rain", alsoFor: { hiking: "in case the weather turns", camping: "in case the weather turns", boat: "keeps spray and wind off" } },
  { id: "s11", label: "Compact umbrella", search: "compact travel umbrella windproof", reason: "in case of rain", packed: false, category: null, rain: true, why: "rain" },
  // Sun / UV
  { id: "s12", label: "Sunglasses", reason: "glare and UV protection", packed: false, category: "accessories", kind: "sunglasses", climate: "warm", sun: true, alsoFor: { snow: "snow reflects the sun", boat: "glare off the water" } },
  { id: "s13", label: "Sun hat", reason: "shade for your face in the heat", packed: false, category: "accessories", kind: "sun-hat", climate: "warm", sun: true, warmMin: 20, alsoFor: { safari: "shade on open drives", hiking: "shade on the trail" } },
  { id: "s14", label: "Sunscreen SPF 50", search: "sunscreen spf 50 travel size", reason: "strong UV, reapply near water", packed: false, category: null, sun: true, warmMin: 18, alsoFor: { snow: "snow reflects the sun", hiking: "hours outdoors", boat: "sun reflects off the water", safari: "hours outdoors" } },
  // Coastal / beach
  { id: "s15", label: "Swimwear", reason: "for beach and pool days", packed: false, category: "swimwear", kind: "bikini", climate: "water", coastal: true, warmMin: 20, perDays: 3, qtyMin: 2, qtyMax: 4, why: "coastal", alsoFor: { pool: "for the pool or spa", boat: "for a swim", watersports: "for time in the water" } },
  { id: "s25", label: "Beach cover-up", reason: "beach-to-bar throw-on", packed: false, category: "swimwear", kind: "coverup", climate: "water", coastal: true, warmMin: 22, perDays: 5, qtyMin: 1, qtyMax: 2, why: "coastal" },
  { id: "s16", label: "Quick-dry beach towel", search: "quick dry microfibre beach towel", reason: "for beach and pool days", packed: false, category: null, coastal: true },
  { id: "s17", label: "Flip-flops / water shoes", reason: "sand, pool decks, wet surfaces", packed: false, category: "shoes", kind: "sandals", climate: "warm", coastal: true, alsoFor: { pool: "for wet floors", watersports: "for rocks and hot sand" } },
  // Tropical extras
  { id: "s18", label: "Insect repellent", search: "insect repellent travel deet", reason: "mosquitoes near the coast and after rain", packed: false, category: null, warmMin: 24, alsoFor: { safari: "insects at dawn and dusk", camping: "insects at dusk" } },
  // Everyday essentials (always relevant)
  { id: "s19", label: "Comfortable walking shoes", reason: "daily walking and sightseeing", packed: false, category: "shoes", kind: "sneakers", climate: "any" },
  { id: "s20", label: "Day bag", reason: "daily essentials on the go", packed: false, category: "bags", kind: "crossbody", climate: "any" },
  { id: "s21", label: "Pairs of socks", search: "womens socks multipack", reason: "one per day plus a spare", packed: false, category: null, perDays: 1, qtyMin: 3, qtyMax: 16, spare: true },
  { id: "s22", label: "Underwear", search: "womens underwear multipack", reason: "one per day plus a spare", packed: false, category: null, perDays: 1, qtyMin: 3, qtyMax: 16, spare: true },
  { id: "s23", label: "Sleepwear", search: "womens pyjama set", reason: "comfortable for the room", packed: false, category: null, perDays: 4, qtyMin: 1, qtyMax: 3 },

  // --- Occasion rows. Gated on trip context rather than weather, so they stay
  // hidden entirely until the user says the occasion applies. `occasions` is a
  // list because heels, a clutch and earrings serve a dinner and a wedding
  // equally, and duplicating the rows per occasion would show them twice.
  // Every `kind` here has real products in CATALOG, so "Find it" can't dead-end.
  { id: "o-shoes2", label: "Second pair of comfortable shoes", reason: "to switch between on long days", packed: false, category: "shoes", kind: "sneakers", climate: "any", occasions: ["walking", "festival"] },
  { id: "o-dress", label: "Nicer dress or jumpsuit", reason: "for dinner plans", packed: false, category: "dresses", kind: "slip-dress", climate: "any", occasions: ["dinners"], perDays: 7, qtyMin: 1, qtyMax: 2, alsoFor: { nights: "for a night out" } },
  { id: "o-cocktail", label: "Cocktail dress", reason: "for the event", packed: false, category: "dresses", kind: "cocktail-dress", climate: "any", occasions: ["event"], qtyMin: 1, qtyMax: 2 },
  { id: "o-gown", label: "Formal gown", reason: "if the dress code is black tie", packed: false, category: "dresses", kind: "gown", climate: "any", occasions: ["event"] },
  { id: "o-heels", label: "Heeled sandals", reason: "to dress an outfit up", packed: false, category: "shoes", kind: "heeled-sandals", climate: "any", occasions: ["dinners", "event", "nights"], warmMin: 16 },
  { id: "o-clutch", label: "Evening clutch", reason: "for evenings out", packed: false, category: "bags", kind: "clutch", climate: "any", occasions: ["dinners", "event", "nights"] },
  { id: "o-earrings", label: "Statement earrings", reason: "one pair changes a whole look", packed: false, category: "accessories", kind: "earrings", climate: "any", occasions: ["dinners", "event", "nights"] },
  { id: "o-blazer", label: "Blazer", reason: "for work days", packed: false, category: "outerwear", kind: "blazer", climate: "any", occasions: ["work"] },
  { id: "o-trousers", label: "Smart trousers", reason: "for work days", packed: false, category: "bottoms", kind: "wide-leg-pants", climate: "any", occasions: ["work"], perDays: 4, qtyMin: 1, qtyMax: 3 },
  { id: "o-flats", label: "Smart flats or loafers", reason: "dressy, without open toes", packed: false, category: "shoes", kind: "flats", climate: "any", occasions: ["dinners", "event", "nights"], coolMax: 12, alsoFor: { work: "for work days" } },
  { id: "o-hike-boots", label: "Hiking boots or trail shoes", reason: "grip on uneven ground", packed: false, category: "shoes", kind: "hiking-boots", climate: "any", occasions: ["hiking", "camping"] },
  { id: "o-hike-pants", label: "Hiking pants", reason: "light, tough and quick to dry", packed: false, category: "bottoms", kind: "hiking-pants", climate: "any", occasions: ["hiking", "camping", "safari"], perDays: 4, qtyMin: 1, qtyMax: 2 },
  { id: "o-modest", label: "Skirt below the knee", reason: "loose pants work too", packed: false, category: "bottoms", kind: "skirt", climate: "any", occasions: ["sites"] },
  { id: "o-gym-top", label: "Workout tops", reason: "for exercise", packed: false, category: "tops", kind: "workout-top", climate: "any", occasions: ["workout", "cycling", "hiking"], perDays: 3, qtyMin: 1, qtyMax: 3 },
  { id: "o-gym-bra", label: "Sports bras", reason: "for exercise", packed: false, category: "tops", kind: "sports-bra", climate: "any", occasions: ["workout", "cycling", "hiking"], perDays: 4, qtyMin: 1, qtyMax: 3 },
  { id: "o-gym-legs", label: "Leggings", reason: "for exercise", packed: false, category: "bottoms", kind: "leggings", climate: "any", occasions: ["workout"], perDays: 4, qtyMin: 1, qtyMax: 2 },
  { id: "o-bike", label: "Bike shorts", reason: "padded ones for long rides", packed: false, category: "bottoms", kind: "bike-shorts", climate: "any", occasions: ["cycling"], perDays: 4, qtyMin: 1, qtyMax: 2 },
  { id: "o-rash", label: "Rash guard", reason: "sun and scrape protection", packed: false, category: "swimwear", kind: "rash-guard", climate: "water", occasions: ["watersports"] },
  // Not clothing, so these sit under "Everything else", in a group of their own.
  { id: "o-daypack", label: "Daypack", search: "lightweight hiking daypack", reason: "water, layers and snacks", packed: false, category: null, occasions: ["hiking"] },
  { id: "o-hike-socks", label: "Hiking socks", search: "womens merino hiking socks", reason: "they prevent blisters", packed: false, category: null, occasions: ["hiking", "camping"], perDays: 3, qtyMin: 2, qtyMax: 4 },
  { id: "o-blister", label: "Blister plasters", search: "blister plasters", reason: "for long days on foot", packed: false, category: null, occasions: ["walking", "hiking", "festival"] },
  { id: "o-binoculars", label: "Binoculars", search: "compact binoculars", reason: "for spotting wildlife", packed: false, category: null, occasions: ["safari"] },
  { id: "o-headlamp", label: "Headlamp", search: "rechargeable headlamp", reason: "hands-free light after dark", packed: false, category: null, occasions: ["camping"] },
  { id: "o-sleeping", label: "Sleeping bag or liner", search: "travel sleeping bag liner", reason: "check what your campsite provides", packed: false, category: null, occasions: ["camping"] },
  { id: "o-venue-bag", label: "Small bag the venue allows", search: "clear stadium bag", reason: "many have size or clear-bag rules", packed: false, category: null, occasions: ["festival"] },
  { id: "o-earplugs", label: "Concert earplugs", search: "concert earplugs high fidelity", reason: "they protect your hearing", packed: false, category: null, occasions: ["festival"] },
  { id: "o-ski-pants", label: "Ski or snow pants", search: "womens ski pants waterproof", reason: "or rent them there", packed: false, category: null, occasions: ["snow"] },
  { id: "o-ski-socks", label: "Ski socks", search: "womens merino ski socks", reason: "tall enough for your boots", packed: false, category: null, occasions: ["snow"], perDays: 2, qtyMin: 2, qtyMax: 4 },
  { id: "o-goggles", label: "Ski goggles", search: "womens ski goggles", reason: "or rent them there", packed: false, category: null, occasions: ["snow"] },
  { id: "o-helmet", label: "Bike helmet", search: "womens bike helmet", reason: "or rent one there", packed: false, category: null, occasions: ["cycling"] },
  { id: "o-laptop", label: "Laptop and charger", search: "laptop travel sleeve", reason: "for work days", packed: false, category: null, occasions: ["work"] },
  { id: "o-kid-fun", label: "Snacks and small activities", search: "travel activities for kids", reason: "for the journey", packed: false, category: null, occasions: ["kids"] },
  { id: "o-kid-change", label: "Spare outfit in your carry-on", search: "wet dry bag for kids clothes", reason: "for spills on the way", packed: false, category: null, occasions: ["kids"] },
  { id: "o-kid-meds", label: "Kids' medicine and wipes", search: "kids travel first aid kit", reason: "hard to find in a hurry", packed: false, category: null, occasions: ["kids"] },
];

/* ---------------------------------------------------
   "EVERYTHING ELSE" — non-clothing travel essentials.
   A grouped, mostly-static catalog that sits behind a collapsed dropdown so it
   never competes with the core clothing packing list. Items can be:
     • checklist-only (documents, medication) — nothing sensible to sell, so no
       Shop button; or
     • shoppable (gear & consumables) — `shop: true` + a generic `search` term we
       turn into a tagged Amazon search so a purchase can earn commission.
   Gating fields mirror the clothing list (warmMin / coolMax / rain / coastal)
   plus `longMin` (trips of at least N days) so extras only appear when the
   destination and dates actually call for them. These items are deliberately
   kept OUT of Discover and Watch — they live only here on the trip planner.
--------------------------------------------------- */

// Group order + display labels for the dropdown.
export const ESSENTIAL_GROUP_META = [
  { id: "documents", label: "Documents & money" },
  { id: "tech", label: "Tech & power" },
  { id: "health", label: "Health & toiletries" },
  { id: "comfort", label: "Comfort & flight" },
  { id: "organization", label: "Bags & organization" },
];

export const STARTER_OTHER = [
  // Documents & money — checklist only (nothing to sensibly shop)
  { id: "e-passport", group: "documents", label: "Passport & travel documents", packed: false, shop: false },
  { id: "e-tickets", group: "documents", label: "Boarding passes & tickets", packed: false, shop: false },
  { id: "e-insurance", group: "documents", label: "Travel insurance details", packed: false, shop: false },
  { id: "e-money", group: "documents", label: "Cards & a little local cash", packed: false, shop: false },
  { id: "e-copies", group: "documents", label: "Backup copies of key documents", packed: false, shop: false, note: "a photo or printout, kept separately" },
  { id: "e-wallet", group: "documents", label: "RFID passport wallet", packed: false, shop: true, search: "rfid travel passport wallet organizer" },
  // Tech & power
  { id: "e-phone", group: "tech", label: "Phone & charger", packed: false, shop: false },
  { id: "e-adapter", group: "tech", label: "Travel power adapter", packed: false, shop: true, adapter: true },
  { id: "e-powerbank", group: "tech", label: "Portable power bank", packed: false, shop: true, search: "portable power bank travel usb c" },
  { id: "e-cables", group: "tech", label: "Charging cables", packed: false, shop: true, search: "usb c charging cable 2 pack" },
  { id: "e-earbuds", group: "tech", label: "Headphones or earbuds", packed: false, shop: true, search: "wireless bluetooth earbuds travel" },
  // Health & toiletries
  { id: "e-toiletries", group: "health", label: "Toiletries bag", packed: false, shop: true, search: "hanging travel toiletry bag women" },
  { id: "e-medication", group: "health", label: "Medication & prescriptions", packed: false, shop: false, note: "in original packaging; check destination rules" },
  { id: "e-firstaid", group: "health", label: "Mini first-aid kit", packed: false, shop: true, search: "compact travel first aid kit" },
  { id: "e-sanitizer", group: "health", label: "Hand sanitizer & wipes", packed: false, shop: true, search: "travel hand sanitizer and wipes" },
  { id: "e-sunscreen", group: "health", label: "Sunscreen SPF 50", packed: false, shop: true, search: "travel size sunscreen spf 50", warmMin: 20 },
  { id: "e-aftersun", group: "health", label: "After-sun / aloe gel", packed: false, shop: true, search: "aloe vera after sun gel", warmMin: 25 },
  { id: "e-repellent", group: "health", label: "Insect repellent", packed: false, shop: true, search: "travel insect repellent", warmMin: 24 },
  { id: "e-lips", group: "health", label: "Lip balm & hand cream", packed: false, shop: true, search: "lip balm and hand cream travel", coolMax: 8 },
  { id: "e-motion", group: "health", label: "Motion-sickness remedy", packed: false, shop: true, search: "motion sickness relief bands tablets", coastal: true, note: "handy for boats, ferries & cruises", plans: ["boat"] },
  // Comfort & flight
  { id: "e-pillow", group: "comfort", label: "Neck pillow", packed: false, shop: true, search: "memory foam travel neck pillow" },
  { id: "e-eyemask", group: "comfort", label: "Eye mask & earplugs", packed: false, shop: true, search: "travel eye mask and earplugs set" },
  { id: "e-bottle", group: "comfort", label: "Reusable water bottle", packed: false, shop: true, search: "collapsible reusable water bottle travel" },
  { id: "e-snacks", group: "comfort", label: "Snacks for the journey", packed: false, shop: false },
  // Bags & organization
  { id: "e-cubes", group: "organization", label: "Packing cubes", packed: false, shop: true, search: "packing cubes set for suitcase" },
  { id: "e-laundry", group: "organization", label: "Laundry / shoe bag", packed: false, shop: true, search: "travel laundry bag drawstring" },
  { id: "e-daybag", group: "organization", label: "Foldable day bag", packed: false, shop: true, search: "packable foldable tote day bag" },
  { id: "e-detergent", group: "organization", label: "Laundry detergent sheets", packed: false, shop: true, search: "travel laundry detergent sheets", longMin: 8 },
  { id: "e-umbrella", group: "organization", label: "Compact umbrella", packed: false, shop: true, search: "compact windproof travel umbrella", rain: true },
  { id: "e-drybag", group: "organization", label: "Waterproof phone pouch", packed: false, shop: true, search: "waterproof phone pouch dry bag", coastal: true },
];

/* ---------------------------------------------------
   OWNED WARDROBE
   The closet the user owns, seeded via the setup grid. Packing checks this
   first: an owned piece that suits the weather reads as "in your closet",
   otherwise the row is a gap. Either way the shop match stays one tap away,
   so the flow stays shopping-centric.
--------------------------------------------------- */

// `kind` mirrors the catalogue's fine-grained type so an owned belt counts as a
// belt (not as "accessories" writ large) when we check what a user already has.
export const WARDROBE_ARCHETYPES = [
  // Tops & knitwear
  { id: "w-tank", label: "Tank tops / camis", kind: "tank", category: "tops", climate: "warm" },
  { id: "w-blouse", label: "Blouses", kind: "blouse", category: "tops", climate: "warm" },
  { id: "w-crochet-top", label: "Crochet top", kind: "crochet-top", category: "tops", climate: "warm" },
  { id: "w-long-sleeve", label: "Long-sleeve tops", kind: "long-sleeve", category: "tops", climate: "any" },
  { id: "w-sweater", label: "Knit sweater", kind: "sweater", category: "knitwear", climate: "cool" },
  { id: "w-cardigan", label: "Cardigan", kind: "cardigan", category: "knitwear", climate: "cool" },
  // Dresses & one-piece outfits
  { id: "w-sundress", label: "Sundress", kind: "sundress", category: "dresses", climate: "warm" },
  { id: "w-maxi-dress", label: "Maxi dress", kind: "maxi-dress", category: "dresses", climate: "warm" },
  { id: "w-slip-dress", label: "Slip dress", kind: "slip-dress", category: "dresses", climate: "any" },
  { id: "w-cocktail-dress", label: "Cocktail dress", kind: "cocktail-dress", category: "dresses", climate: "any" },
  { id: "w-gown", label: "Formal gown", kind: "gown", category: "dresses", climate: "any" },
  { id: "w-romper", label: "Romper / playsuit", kind: "romper", category: "dresses", climate: "warm" },
  { id: "w-jumpsuit", label: "Jumpsuit", kind: "jumpsuit", category: "dresses", climate: "any" },
  { id: "w-coord", label: "Matching set / co-ord", kind: "coord", category: "dresses", climate: "warm" },
  // Swim & beach
  { id: "w-bikini", label: "Bikini", kind: "bikini", category: "swimwear", climate: "water" },
  { id: "w-one-piece", label: "One-piece swimsuit", kind: "one-piece", category: "swimwear", climate: "water" },
  { id: "w-coverup", label: "Beach cover-up", kind: "coverup", category: "swimwear", climate: "water" },
  { id: "w-kaftan", label: "Kaftan", kind: "kaftan", category: "swimwear", climate: "warm" },
  // Bottoms
  { id: "w-wide-leg-pants", label: "Wide-leg trousers", kind: "wide-leg-pants", category: "bottoms", climate: "warm" },
  { id: "w-shorts", label: "Shorts", kind: "shorts", category: "bottoms", climate: "warm" },
  { id: "w-jeans", label: "Jeans", kind: "jeans", category: "bottoms", climate: "any" },
  { id: "w-casual-pants", label: "Casual pants", kind: "casual-pants", category: "bottoms", climate: "any" },
  { id: "w-skirt", label: "Skirt", kind: "skirt", category: "bottoms", climate: "warm" },
  // Outerwear / layers
  { id: "w-blazer", label: "Blazer", kind: "blazer", category: "outerwear", climate: "any" },
  { id: "w-denim-jacket", label: "Denim jacket", kind: "denim-jacket", category: "outerwear", climate: "any" },
  { id: "w-coat", label: "Trench / coat", kind: "coat", category: "outerwear", climate: "cool" },
  { id: "w-rain", label: "Rain jacket", kind: "rain-jacket", category: "outerwear", climate: "rain" },
  // Shoes
  { id: "w-sandals", label: "Flat sandals", kind: "sandals", category: "shoes", climate: "warm" },
  { id: "w-espadrilles", label: "Espadrilles / wedges", kind: "espadrilles", category: "shoes", climate: "warm" },
  { id: "w-heeled-sandals", label: "Heeled sandals", kind: "heeled-sandals", category: "shoes", climate: "any" },
  { id: "w-sneakers", label: "Sneakers", kind: "sneakers", category: "shoes", climate: "any" },
  { id: "w-ankle-boots", label: "Ankle boots", kind: "ankle-boots", category: "shoes", climate: "any" },
  // Bags
  { id: "w-straw-tote", label: "Straw tote", kind: "straw-tote", category: "bags", climate: "warm" },
  { id: "w-crossbody", label: "Crossbody bag", kind: "crossbody", category: "bags", climate: "any" },
  { id: "w-clutch", label: "Evening clutch", kind: "clutch", category: "bags", climate: "any" },
  // Accessories
  { id: "w-sunglasses", label: "Sunglasses", kind: "sunglasses", category: "accessories", climate: "warm" },
  { id: "w-sun-hat", label: "Sun hat", kind: "sun-hat", category: "accessories", climate: "warm" },
  { id: "w-scarf", label: "Scarf", kind: "scarf", category: "accessories", climate: "any" },
  { id: "w-gloves", label: "Gloves", kind: "gloves", category: "accessories", climate: "cool" },
  { id: "w-beanie", label: "Beanie", kind: "beanie", category: "accessories", climate: "cool" },
  { id: "w-earrings", label: "Statement earrings", kind: "earrings", category: "accessories", climate: "any" },
];

// Order categories consistently wherever the closet is listed, so the same
// piece always lives in the same place.
export const CLOSET_CATEGORY_ORDER = ["tops", "knitwear", "outerwear", "bottoms", "dresses", "shoes", "swimwear", "accessories", "bags"];

/* Everything a single garment can be. WARDROBE_ARCHETYPES stays short on
   purpose: it's the quick-count deck, and every card there is a question. This
   is a searchable list, so it can be as long as a real wardrobe.

   `fills` is the packing row (by kind) that a piece also answers: a one-piece
   is swimwear, a backpack is a day bag. One row at most, so a piece is never
   counted twice. Leave it out unless the piece really does that job; types
   without one are still kept and sorted, they just don't cover a row. */
const EXTRA_TYPES = [
  { label: "T-shirt", kind: "t-shirt", category: "tops", climate: "any", fills: "tank", words: "tee tshirt shirt" },
  { label: "Crop top", kind: "crop-top", category: "tops", climate: "warm", fills: "tank", words: "cropped" },
  { label: "Button-up shirt", kind: "button-up", category: "tops", climate: "any", fills: "blouse", words: "button-down oxford linen" },
  { label: "Polo shirt", kind: "polo", category: "tops", climate: "any", fills: "tank", words: "" },
  { label: "Bodysuit", kind: "bodysuit", category: "tops", climate: "any", fills: "tank", words: "" },
  { label: "Workout top", kind: "workout-top", category: "tops", climate: "any", words: "gym sports activewear athletic running yoga" },
  { label: "Sports bra", kind: "sports-bra", category: "tops", climate: "any", words: "gym activewear athletic bralette workout yoga" },
  { label: "Hoodie / sweatshirt", kind: "hoodie", category: "knitwear", climate: "cool", fills: "sweater", words: "sweater crewneck pullover" },
  { label: "Turtleneck", kind: "turtleneck", category: "knitwear", climate: "cool", fills: "sweater", words: "sweater roll polo neck" },
  { label: "Fleece", kind: "fleece", category: "outerwear", climate: "cool", fills: "cardigan", words: "jacket sweater zip" },

  { label: "Smart trousers", kind: "trousers", category: "bottoms", climate: "any", fills: "wide-leg-pants", words: "dress pants slacks suit work tailored" },
  { label: "Linen pants", kind: "linen-pants", category: "bottoms", climate: "warm", fills: "wide-leg-pants", words: "trousers" },
  { label: "Chinos / khakis", kind: "chinos", category: "bottoms", climate: "any", fills: "casual-pants", words: "pants trousers" },
  { label: "Cargo pants", kind: "cargo-pants", category: "bottoms", climate: "any", fills: "casual-pants", words: "trousers utility" },
  { label: "Cropped pants / capris", kind: "capris", category: "bottoms", climate: "warm", words: "trousers culottes" },
  { label: "Leggings", kind: "leggings", category: "bottoms", climate: "any", words: "pants tights yoga gym workout activewear" },
  { label: "Joggers / sweatpants", kind: "joggers", category: "bottoms", climate: "any", fills: "casual-pants", words: "pants track lounge sweats" },
  { label: "Hiking pants", kind: "hiking-pants", category: "bottoms", climate: "any", words: "trousers outdoor trekking" },
  { label: "Leather pants", kind: "leather-pants", category: "bottoms", climate: "any", fills: "casual-pants", words: "trousers faux" },
  { label: "Bike shorts", kind: "bike-shorts", category: "bottoms", climate: "any", words: "gym workout activewear cycling" },
  { label: "Overalls", kind: "overalls", category: "bottoms", climate: "any", words: "dungarees denim pants" },

  { label: "Mini dress", kind: "mini-dress", category: "dresses", climate: "warm", fills: "sundress", words: "short" },
  { label: "Midi dress", kind: "midi-dress", category: "dresses", climate: "warm", fills: "sundress", words: "" },
  { label: "Shirt dress", kind: "shirt-dress", category: "dresses", climate: "any", fills: "sundress", words: "button-up" },
  { label: "Wrap dress", kind: "wrap-dress", category: "dresses", climate: "any", fills: "slip-dress", words: "" },
  { label: "Sweater dress", kind: "sweater-dress", category: "dresses", climate: "cool", words: "knit winter" },

  { label: "Sarong", kind: "sarong", category: "swimwear", climate: "water", fills: "coverup", words: "pareo wrap beach cover-up" },
  { label: "Rash guard", kind: "rash-guard", category: "swimwear", climate: "water", words: "surf swim top" },
  { label: "Swim shorts", kind: "swim-shorts", category: "swimwear", climate: "water", words: "board boardshorts" },

  { label: "Leather jacket", kind: "leather-jacket", category: "outerwear", climate: "any", fills: "cardigan", words: "biker moto faux" },
  { label: "Light jacket / bomber", kind: "light-jacket", category: "outerwear", climate: "any", fills: "cardigan", words: "shacket utility" },
  { label: "Puffer jacket", kind: "puffer", category: "outerwear", climate: "cool", fills: "coat", words: "down coat winter" },
  { label: "Winter coat / parka", kind: "parka", category: "outerwear", climate: "cool", fills: "coat", words: "jacket wool warm" },
  { label: "Vest / gilet", kind: "vest", category: "outerwear", climate: "cool", words: "puffer sleeveless waistcoat" },

  { label: "Flip-flops / slides", kind: "flip-flops", category: "shoes", climate: "warm", fills: "sandals", words: "sandals thongs" },
  { label: "Water shoes", kind: "water-shoes", category: "shoes", climate: "warm", fills: "sandals", words: "aqua swim" },
  { label: "Heels / pumps", kind: "heels", category: "shoes", climate: "any", fills: "heeled-sandals", words: "stilettos" },
  { label: "Ballet flats", kind: "flats", category: "shoes", climate: "any", words: "ballerina mary janes" },
  { label: "Loafers", kind: "loafers", category: "shoes", climate: "any", fills: "flats", words: "oxfords flats moccasins" },
  { label: "Mules / clogs", kind: "mules", category: "shoes", climate: "any", words: "slip-on" },
  { label: "Tall boots", kind: "tall-boots", category: "shoes", climate: "cool", fills: "ankle-boots", words: "knee high" },
  { label: "Hiking boots", kind: "hiking-boots", category: "shoes", climate: "any", words: "walking trail" },
  { label: "Winter / snow boots", kind: "snow-boots", category: "shoes", climate: "cool", fills: "ankle-boots", words: "" },
  { label: "Rain boots", kind: "rain-boots", category: "shoes", climate: "rain", words: "wellies wellington rubber" },

  { label: "Backpack", kind: "backpack", category: "bags", climate: "any", fills: "crossbody", words: "rucksack day bag" },
  { label: "Tote bag", kind: "tote", category: "bags", climate: "any", fills: "crossbody", words: "canvas shopper" },
  { label: "Shoulder bag / handbag", kind: "shoulder-bag", category: "bags", climate: "any", fills: "crossbody", words: "purse satchel" },
  { label: "Belt bag / fanny pack", kind: "belt-bag", category: "bags", climate: "any", fills: "crossbody", words: "bum waist" },
  { label: "Weekender / duffel", kind: "weekender", category: "bags", climate: "any", words: "overnight carry-on travel" },

  { label: "Baseball cap", kind: "cap", category: "accessories", climate: "any", fills: "sun-hat", words: "hat" },
  { label: "Belt", kind: "belt", category: "accessories", climate: "any", words: "" },
  { label: "Necklace", kind: "necklace", category: "accessories", climate: "any", words: "jewelry jewellery pendant chain" },
  { label: "Bracelet", kind: "bracelet", category: "accessories", climate: "any", words: "jewelry jewellery bangle" },
  { label: "Watch", kind: "watch", category: "accessories", climate: "any", words: "" },
  { label: "Tights", kind: "tights", category: "accessories", climate: "cool", words: "hosiery stockings" },
  { label: "Hair accessory", kind: "hair-accessory", category: "accessories", climate: "any", words: "headband clip scrunchie" },
];

// The same two facts for the types in WARDROBE_ARCHETYPES. Search words only
// cover what the type really is.
const ARCHETYPE_EXTRAS = {
  tank: { words: "top camisole sleeveless" }, blouse: { words: "shirt linen" }, "crochet-top": { fills: "tank", words: "knit" },
  sweater: { words: "jumper pullover" }, cardigan: { words: "sweater knit" }, sundress: { words: "summer dress" },
  "maxi-dress": { words: "long" }, "slip-dress": { words: "satin silk midi" }, "cocktail-dress": { words: "party evening mini" },
  gown: { words: "evening dress black tie" }, romper: { words: "one-piece" }, jumpsuit: { fills: "slip-dress", words: "one-piece" },
  coord: { words: "two-piece outfit" }, bikini: { words: "swimsuit bathing suit" }, "one-piece": { fills: "bikini", words: "bathing suit" },
  coverup: { words: "" }, kaftan: { fills: "coverup", words: "caftan cover-up" }, "wide-leg-pants": { words: "pants palazzo" },
  shorts: { words: "denim linen" }, jeans: { words: "denim pants trousers" }, skirt: { words: "mini midi maxi" },
  blazer: { words: "jacket suit" }, "denim-jacket": { fills: "cardigan", words: "jean" }, coat: { words: "jacket wool" },
  "rain-jacket": { words: "raincoat waterproof windbreaker" }, sandals: { words: "strappy" }, espadrilles: { fills: "sandals", words: "heels" },
  "heeled-sandals": { words: "heels" }, sneakers: { words: "trainers running walking" }, "straw-tote": { fills: "crossbody", words: "beach basket" },
  crossbody: { words: "purse handbag day" }, clutch: { words: "purse" }, sunglasses: { words: "shades" }, "sun-hat": { words: "bucket straw" },
  "long-sleeve": { words: "shirt longsleeve base layer thermal" }, "casual-pants": { words: "trousers pull-on" },
  "ankle-boots": { words: "booties chelsea" }, gloves: { words: "mittens winter" }, beanie: { words: "hat toque winter" },
  scarf: { words: "shawl wrap pashmina" }, earrings: { words: "jewelry jewellery hoops" },
};

// The way out when nothing fits. Sorted into the right part of the closet, but
// covering no row, because FLY can't know what it is.
const OTHER_LABELS = { tops: "Other top", knitwear: "Other knitwear", outerwear: "Other jacket or layer", bottoms: "Other bottoms", dresses: "Other dress or one-piece outfit", shoes: "Other shoes", swimwear: "Other swimwear", accessories: "Other accessory", bags: "Other bag" };
export const OTHER_TYPES = CLOSET_CATEGORY_ORDER.map((category) => ({ id: `t-other-${category}`, label: OTHER_LABELS[category], kind: `other-${category}`, category, climate: "any", words: "" }));

export const GARMENT_TYPES = CLOSET_CATEGORY_ORDER.flatMap((category) => [
  ...WARDROBE_ARCHETYPES.map((t) => ({ ...t, ...ARCHETYPE_EXTRAS[t.kind] })),
  ...EXTRA_TYPES.map((t) => ({ id: `t-${t.kind}`, ...t })),
  ...OTHER_TYPES,
].filter((t) => t.category === category));
