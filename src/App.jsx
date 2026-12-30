import React, { useState, useMemo, useCallback, useRef, useEffect, useId } from "react";
import { track } from "@vercel/analytics";
import { supabase, supabaseReady } from "./lib/supabase.js";
import { fetchCloset, pushClosetDiff, adoptLocalCloset, fetchClosetPublic, pushClosetPublic } from "./lib/closet.js";
import { fetchTrips, upsertTrip, deleteTrip, adoptLocalTrips } from "./lib/trips.js";
import { fetchShares, createShare, updateShare, deleteShare, openShare } from "./lib/shares.js";
import { fetchLiked, addLiked, removeLiked, adoptLocalLiked, fetchTaste, pushTaste } from "./lib/taste.js";
import { newGarmentId, fetchGarments, addGarments, updateGarment, deleteGarment, adoptLocalGarments } from "./lib/garments.js";
import { CATALOG, CLOSET_COLORS } from "./data/catalog.js";
import { OCCASIONS, PLAN_GROUPS, STARTER_SUGGESTED, ESSENTIAL_GROUP_META, STARTER_OTHER, WARDROBE_ARCHETYPES, CLOSET_CATEGORY_ORDER, GARMENT_TYPES, OTHER_TYPES } from "./data/packing-rows.js";
import { QUICK_PLACES } from "./data/places.js";
import { buyLinkFor, hasRealPrice, formatPrice, siteFromUrl } from "./engine/affiliate.js";
import { similarProducts, searchWords, searchTitle } from "./engine/similar.js";
import { occasionSummary, planStops, fitNights, moveNight, applyNights, addPlace, removeStop, adapterEssentialFor, essentialShows, recommendFor, mergeRows, tripForecast, typicalByCity, weatherByCity, feelOf, conditionsFrom, planAdds, wasTaken, takenRow, takenQty, setTaken } from "./engine/packing.js";
import { shareCopy, sameCopy, canShareRow, plannedTripIsOver } from "./engine/share.js";
import { productRefFrom, pieceColor, closetMatchesFor, archetypeFor, ownedQuestions, ownershipByRow, searchTypes, garmentFromLink } from "./engine/wardrobe.js";
import { matchPlaces, mergePlaces, suggestPlans, knowsPlace } from "./engine/places.js";
import { scoreAgainstBoard, shopMatchesFor } from "./engine/scoring.js";
import { searchPlaces, fetchWeather, fetchFeedProducts, toISO, addDays, daysBetween, prettyDate, localToday, monthPage, shiftMonth, pickTripDay, garmentPhotoSrc, unfurlLink, isOver } from "./engine/api.js";
import {
  Plus, X, Sparkles, ExternalLink,
  Bell, ChevronDown, Check,
  Sun, Cloud, CloudRain, CloudSun, MapPin, Luggage, ChevronRight, ShoppingBag,
  Heart, ArrowLeft, Plane, Search,
  RotateCcw, Compass,
} from "lucide-react";

/* ---------------------------------------------------
   ANALYTICS
   Hobby plan allows 2,500 events a month and pageviews count toward it, so
   this tracks four questions rather than everything:
     entered      — does opening the gate actually get people in, and do they
                    sign in or browse as a guest?
     find_it      — the revenue action. `tracked` says whether that click could
                    earn, which is the difference between a click and a click
                    worth having.
     closet_add   — the input that makes every recommendation better.
     trip_save    — the signal someone got far enough to have a real trip.
   Wrapped so a blocked or failed analytics call can never take a screen down.
--------------------------------------------------- */
function fly(event, props) {
  try { track(event, props); } catch {}
}

/* ---------------------------------------------------
   SHARED TOKENS + HELPERS
   paper #FFFFFF, ink #171512, sage #171512 (matched/good),
   clay #9E3B52 (sale/alert), gold #171512 (accent)
--------------------------------------------------- */

const FONT_DISPLAY = "'Bricolage Grotesque', system-ui, sans-serif";
const FONT_BODY = "'Inter', system-ui, sans-serif";
// Eyebrows, labels, nav and prices are Inter uppercase with wide tracking per the
// design system. Kept under the old name so the ~100 existing call sites still
// resolve; drop the alias once each one is rewritten in the component pass.
const FONT_MONO = FONT_BODY;
// Aliases matching the feed brief's vocabulary.
const F = { disp: FONT_DISPLAY, sans: FONT_BODY };

/* ---------------------------------------------------
   PALETTE — editorial design system.
   Six colours, one accent. Lacquer appears on 1-2 elements
   per screen and never as a background fill.
   NOTE: these are UI chrome only. Garment/product colours
   (SWATCHES, COLOUR_WORD_MAP, CATALOG, CLOSET_COLORS) are
   data — they feed colorDistance()/scoreAgainstBoard() and
   must never be swapped for palette tokens.
--------------------------------------------------- */
const C = {
  paper:   "#FFFFFF", // alias of canvas, kept for existing call sites
  ink:     "#171512", // text and primary buttons
  lacquer: "#9E3B52", // alias of accent
  stone:   "#8C8880", // alias of muted
  haze:    "#ECEAE6", // alias of line
  cloud:   "#F6F5F3", // alias of wash
  // Feed-direction tokens (FLY-design-feed-direction.html)
  canvas:  "#FFFFFF", // card/page canvas
  wash:    "#F6F5F3", // card fill
  muted:   "#8C8880", // caption text
  soft:    "#6E6A62", // secondary text that has to be read: passes 4.5:1 on canvas and wash
  line:    "#ECEAE6", // hairline borders
  accent:  "#9E3B52", // muted berry — saved / active only
};

/* Component styles from the design system. One primary action per screen —
   everything else is secondary or a text link. Corners stay square and
   separation comes from space and hairlines, never elevation. */
const EYEBROW = {
  fontFamily: FONT_BODY, fontSize: 10.5, fontWeight: 600,
  letterSpacing: "0.22em", textTransform: "uppercase",
};
const BTN_PRIMARY = {
  display: "block", width: "100%", textAlign: "center",
  background: C.ink, color: C.paper, border: "none", borderRadius: 0,
  padding: "15px 18px", fontFamily: FONT_BODY, fontSize: 12, fontWeight: 600,
  letterSpacing: "0.16em", textTransform: "uppercase", textDecoration: "none",
};
const BTN_SECONDARY = {
  ...BTN_PRIMARY, background: "transparent", color: C.ink,
  border: `1px solid ${C.ink}`,
};
const CHIP = {
  display: "inline-flex", alignItems: "center", gap: 6,
  background: C.wash, border: `1px solid ${C.line}`, borderRadius: 999,
  padding: "5px 11px", fontFamily: FONT_BODY, fontSize: 12, fontWeight: 600,
  color: C.ink, whiteSpace: "nowrap",
};
const TEXT_LINK = {
  color: C.lacquer, background: "none", border: "none", padding: 0,
  fontFamily: FONT_BODY, fontSize: 13, textDecoration: "none",
};


// A new trip's starting dates: a week, a week from now, so it lands inside the
// forecast window rather than on last year's weather.
const DEMO_START = addDays(toISO(new Date()), 7);
const DEMO_END = addDays(DEMO_START, 7);

/* ---------------------------------------------------
   SHARED SUBCOMPONENTS
--------------------------------------------------- */

function RouteStrip({ cities, w = 100 }) {
  const pad = 8;
  const n = cities.length;
  const step = n > 1 ? (w - pad * 2) / (n - 1) : 0;
  return (
    <svg width={w} height={14} style={{ overflow: "visible" }}>
      {n > 1 && <line x1={pad} y1={7} x2={w - pad} y2={7} stroke="#ECEAE6" strokeWidth="1.2" />}
      {cities.map((c, i) => (
        <circle key={c} cx={pad + step * i} cy={7} r={i === 0 || i === n - 1 ? 3.2 : 2.4} fill="#171512" />
      ))}
    </svg>
  );
}

// The kinds we ship a local placeholder photo for. Drop a square image at
// public/products/<kind>.jpg (e.g. public/products/sunglasses.jpg) and it shows
// for every item of that kind that doesn't yet have a real feed photo. Keeping
// this as an explicit set means we never request a file we know won't exist
// (avoids console 404s); anything not listed simply falls back to the swatch.
const PRODUCT_IMAGE_KINDS = new Set([
  // Tops & knitwear
  "tank", "blouse", "crochet-top", "sweater", "cardigan",
  // Dresses & one-piece outfits
  "sundress", "maxi-dress", "slip-dress", "cocktail-dress", "gown",
  "romper", "jumpsuit", "coord",
  // Swim & beach
  "bikini", "one-piece", "coverup", "kaftan",
  // Bottoms
  "wide-leg-pants", "shorts", "jeans", "skirt",
  // Outerwear
  "blazer", "denim-jacket", "coat", "rain-jacket",
  // Shoes
  "sandals", "espadrilles", "heeled-sandals", "sneakers",
  // Bags
  "straw-tote", "crossbody", "clutch",
  // Accessories
  "sunglasses", "sun-hat", "scarf", "earrings",
]);

// Path to the local placeholder photo for a kind, or "" if we don't ship one.
function kindImage(kind) {
  return kind && PRODUCT_IMAGE_KINDS.has(kind) ? `/products/${kind}.jpg` : "";
}

// Interim line-art icons, one per kind, drawn inline as SVG (no files to host,
// crisp at any size). Shown only when no photo is available yet — i.e. the feed
// hasn't supplied one and no local /products/<kind>.jpg has been added. The
// moment a real photo exists for a kind, ProductVisual prefers it and the icon
// steps aside, so this is a temporary layer, not something to remove later.
// Each value is the inner artwork; KindIcon wraps it in a sized, tinted frame.
const KIND_ICON_ART = {
  // Tops & knitwear
  tank: (<><path d="M20 15 L20 37 L28 37 L28 15" /><path d="M20 15 L21 11" /><path d="M28 15 L27 11" /><path d="M21 12 Q24 15 27 12" /></>),
  blouse: (<><path d="M18 12 L18 37 L30 37 L30 12" /><polyline points="18,12 24,17 30,12" /><line x1="24" y1="17" x2="24" y2="37" /></>),
  "crochet-top": (<><path d="M18 16 L30 16 L29 29 L19 29 Z" /><line x1="20" y1="16" x2="21" y2="11" /><line x1="28" y1="16" x2="27" y2="11" /><line x1="18" y1="20" x2="30" y2="23" /><line x1="18" y1="24" x2="30" y2="27" /><line x1="22" y1="16" x2="20" y2="29" /><line x1="27" y1="16" x2="28" y2="29" /></>),
  sweater: (<path d="M17 13 L14 16 L17 19 L17 37 L31 37 L31 19 L34 16 L31 13 L27 13 Q24 16 21 13 Z" />),
  cardigan: (<><path d="M23 13 L17 13 L14 16 L17 19 L17 37 L23 37" /><path d="M25 13 L31 13 L34 16 L31 19 L31 37 L25 37" /><line x1="24" y1="14" x2="24" y2="37" /><circle cx="24" cy="22" r="1" /><circle cx="24" cy="29" r="1" /></>),
  // Dresses & one-piece outfits
  sundress: (<><path d="M20 12 L28 12 L30 20 L32 32 L16 32 L18 20 Z" /><polyline points="21,12 24,15 27,12" /></>),
  "maxi-dress": (<><path d="M20 12 L28 12 L27 20 L31 40 L17 40 L21 20 Z" /><polyline points="21,12 24,15 27,12" /></>),
  "slip-dress": (<><path d="M20 13 L28 13 L27 22 L29 38 L19 38 L21 22 Z" /><line x1="20" y1="13" x2="21" y2="10" /><line x1="28" y1="13" x2="27" y2="10" /></>),
  "cocktail-dress": (<><path d="M19 13 L29 13 L28 23 L20 23 Z" /><path d="M20 23 L28 23 L31 36 L17 36 Z" /><line x1="19" y1="13" x2="21" y2="16" /><line x1="29" y1="13" x2="27" y2="16" /></>),
  gown: (<><path d="M19 14 Q24 17 29 14 L28 26 L32 41 L16 41 L20 26 Z" /><line x1="19" y1="14" x2="20" y2="11" /><line x1="29" y1="14" x2="28" y2="11" /></>),
  romper: (<><path d="M19 14 L29 14 L29 25 L25 25 L25 31 L23 31 L23 25 L19 25 Z" /><line x1="21" y1="14" x2="22" y2="11" /><line x1="27" y1="14" x2="26" y2="11" /></>),
  jumpsuit: (<><path d="M21 12 L27 12 L28 23 L20 23 Z" /><path d="M20 23 L28 23 L30 37 L25 37 L24 27 L23 37 L18 37 Z" /><line x1="24" y1="12" x2="24" y2="9" /></>),
  coord: (<><path d="M19 12 L29 12 L29 20 L19 20 Z" /><line x1="21" y1="12" x2="22" y2="10" /><line x1="27" y1="12" x2="26" y2="10" /><path d="M20 24 L28 24 L30 34 L18 34 Z" /></>),
  // Swim & beach
  bikini: (<><path d="M15 19 L21 19 L18 25 Z" /><path d="M27 19 L33 19 L30 25 Z" /><line x1="21" y1="20" x2="27" y2="20" /><line x1="15" y1="19" x2="13" y2="17" /><line x1="33" y1="19" x2="35" y2="17" /><path d="M19 30 L29 30 L26 36 L24 34 L22 36 Z" /></>),
  "one-piece": (<><path d="M18 14 L30 14 L29 24 Q27 30 24 31 Q21 30 19 24 Z" /><path d="M22 30 Q24 27 26 30" /><line x1="19" y1="14" x2="20" y2="11" /><line x1="29" y1="14" x2="28" y2="11" /></>),
  coverup: (<><path d="M16 14 L32 14 L34 37 L14 37 Z" /><line x1="24" y1="14" x2="24" y2="37" /><line x1="20" y1="16" x2="20" y2="35" /><line x1="28" y1="16" x2="28" y2="35" /></>),
  kaftan: (<><path d="M10 18 L18 15 L30 15 L38 18 L34 22 L31 20 L32 38 L16 38 L17 20 L14 22 Z" /><line x1="24" y1="15" x2="24" y2="20" /><line x1="20" y1="24" x2="28" y2="24" /></>),
  // Bottoms
  "wide-leg-pants": (<><path d="M17 12 L31 12 L33 37 L25 37 L24 20 L23 37 L15 37 Z" /><line x1="17" y1="16" x2="31" y2="16" /></>),
  shorts: (<><path d="M17 14 L31 14 L31 30 L26 30 L26 20 L22 20 L22 30 L17 30 Z" /><line x1="17" y1="18" x2="31" y2="18" /></>),
  jeans: (<><path d="M17 12 L31 12 L31 37 L26 37 L26 18 L22 18 L22 37 L17 37 Z" /><line x1="17" y1="16" x2="31" y2="16" /></>),
  skirt: (<><path d="M18 15 L30 15 L34 36 L14 36 Z" /><line x1="18" y1="18" x2="30" y2="18" /></>),
  // Outerwear
  blazer: (<><path d="M17 13 L14 17 L17 37 L31 37 L34 17 L31 13" /><polyline points="20,13 24,25 20,33" /><polyline points="28,13 24,25 28,33" /><circle cx="24" cy="30" r="1" /></>),
  "denim-jacket": (<><path d="M17 13 L13 16 L16 20 L16 37 L32 37 L32 20 L35 16 L31 13" /><line x1="24" y1="15" x2="24" y2="37" /><rect x="18" y="23" width="5" height="4" /><rect x="25" y="23" width="5" height="4" /></>),
  coat: (<><path d="M17 13 L14 17 L16 20 L16 40 L32 40 L32 20 L34 17 L31 13" /><polyline points="21,13 24,16 27,13" /><line x1="24" y1="16" x2="24" y2="40" /><circle cx="24" cy="24" r="1" /><circle cx="24" cy="30" r="1" /></>),
  "rain-jacket": (<><path d="M18 16 Q24 10 30 16" /><path d="M17 16 L14 19 L17 22 L17 38 L31 38 L31 22 L34 19 L31 16" /><line x1="24" y1="16" x2="24" y2="38" /></>),
  // Shoes
  sandals: (<><ellipse cx="24" cy="32" rx="12" ry="3.5" /><path d="M16 30 L24 24 L32 30" /><line x1="24" y1="24" x2="24" y2="32" /></>),
  espadrilles: (<><path d="M13 30 Q13 25 19 25 L30 25 Q35 26 35 30 Z" /><path d="M13 30 L35 30 L34 34 Q24 36 14 34 Z" /><line x1="15" y1="32" x2="17" y2="34" /><line x1="20" y1="32" x2="22" y2="34" /><line x1="25" y1="32" x2="27" y2="34" /><line x1="30" y1="32" x2="32" y2="34" /></>),
  "heeled-sandals": (<><path d="M14 29 L33 29 L33 32 L18 32 Q14 32 14 29 Z" /><path d="M31 32 L31 38 L28 38" /><path d="M16 29 Q20 23 27 27" /></>),
  sneakers: (<><path d="M12 33 L12 27 Q15 25 19 26 L27 28 Q31 29 35 31 L36 33 Z" /><line x1="12" y1="33" x2="36" y2="33" /><line x1="19" y1="27" x2="21" y2="30" /><line x1="22" y1="27" x2="24" y2="30" /></>),
  "long-sleeve": (<><path d="M19 13 L14 17 L12 33 L16 33 L18 22 L18 37 L30 37 L30 22 L32 33 L36 33 L34 17 L29 13" /><path d="M19 13 Q24 18 29 13" /></>),
  "casual-pants": (<><path d="M17 12 L31 12 L30 37 L26 37 L24 20 L22 37 L18 37 Z" /><line x1="17" y1="16" x2="31" y2="16" /></>),
  "ankle-boots": (<><path d="M17 13 L27 13 L27 26 Q35 28 35 34 L17 34 Z" /><line x1="16" y1="37" x2="36" y2="37" /><line x1="17" y1="18" x2="27" y2="18" /></>),
  gloves: (<><path d="M18 37 L18 21 Q18 12 24 12 Q30 12 30 21 L30 24 Q35 19 36 23 Q35 29 30 32 L30 37 Z" /><line x1="18" y1="33" x2="30" y2="33" /></>),
  beanie: (<><path d="M13 29 Q13 15 24 15 Q35 15 35 29" /><path d="M12 29 L36 29 L36 35 L12 35 Z" /><circle cx="24" cy="12" r="2.5" /></>),
  // Bags
  "straw-tote": (<><path d="M15 20 L33 20 L35 36 L13 36 Z" /><path d="M20 20 Q20 13 24 13 Q28 13 28 20" /><line x1="15" y1="26" x2="33" y2="26" /><line x1="18" y1="20" x2="20" y2="36" /><line x1="24" y1="20" x2="24" y2="36" /><line x1="30" y1="20" x2="28" y2="36" /></>),
  crossbody: (<><path d="M17 22 L31 22 L30 33 L18 33 Z" /><path d="M17 22 L15 15 L28 12" /><line x1="17" y1="25" x2="31" y2="25" /><rect x="22" y="27" width="4" height="3" rx="1" /></>),
  clutch: (<><path d="M13 24 L35 24 L35 33 L13 33 Z" /><path d="M13 24 L24 29 L35 24" /><circle cx="24" cy="29" r="1" /></>),
  // Accessories
  sunglasses: (<><rect x="10" y="22" width="11" height="8" rx="4" /><rect x="27" y="22" width="11" height="8" rx="4" /><line x1="21" y1="24" x2="27" y2="24" /></>),
  "sun-hat": (<><path d="M16 29 Q24 20 32 29" /><ellipse cx="24" cy="30" rx="15" ry="3.5" /></>),
  scarf: (<><path d="M18 12 Q22 24 18 36" /><path d="M26 12 Q30 24 26 36" /><line x1="18" y1="12" x2="26" y2="12" /></>),
  earrings: (<><circle cx="19" cy="15" r="1.6" /><path d="M19 16.5 L19 22" /><path d="M15 22 Q19 31 23 22 Z" /><circle cx="30" cy="15" r="1.6" /><path d="M30 16.5 L30 22" /><path d="M26 22 Q30 31 34 22 Z" /></>),
};

// The tinted icon frame used as the last resort before a flat swatch. Falls back
// to the swatch gradient when we have no icon for the kind (or no kind at all).
// Types close enough in outline to borrow another's drawing.
const ICON_LIKE = { "workout-top": "tank", "sports-bra": "crochet-top", leggings: "casual-pants", "hiking-pants": "casual-pants", "bike-shorts": "shorts", "hiking-boots": "ankle-boots", flats: "espadrilles", "rash-guard": "long-sleeve" };

function KindIcon({ kind, color = "#8C8880", height, radius = 0 }) {
  const art = KIND_ICON_ART[kind] || KIND_ICON_ART[ICON_LIKE[kind]];
  if (!art) {
    return <div style={{ height, borderRadius: radius, background: `linear-gradient(160deg, ${color}, ${color}CC)` }} />;
  }
  const size = height === "100%" ? "92%" : "58%"; // small row thumbnails need all the room
  return (
    <div style={{ height, width: "100%", borderRadius: radius, background: `${color}22`, display: "flex", alignItems: "center", justifyContent: "center", overflow: "hidden" }}>
      <svg viewBox="0 0 48 48" width={size} height={size} fill="none" stroke="#171512" strokeWidth={1.9} strokeLinecap="round" strokeLinejoin="round" style={{ opacity: 0.7, maxWidth: 120, maxHeight: 120 }}>
        {art}
      </svg>
    </div>
  );
}

// Renders the best available product image, walking a fallback chain until one
// loads: the merchant's own photo → Awin's resized copy → a local per-category
// placeholder (public/products/<kind>.jpg) → a colour-swatch gradient. This is
// the single place image logic lives, so every card behaves consistently, and
// it means dropping placeholder photos into public/products/ lights them up
// everywhere at once without touching any card. `kind` is optional — items
// without one (e.g. some liked feed items) just skip the placeholder step.
function ProductVisual({ imageUrl, imageFallback, color, kind, height, radius = 0, fit = "cover" }) {
  const sources = useMemo(
    () => [imageUrl, imageFallback, kindImage(kind)]
      .map((s) => (s ? String(s).trim() : ""))
      .filter(Boolean),
    [imageUrl, imageFallback, kind]
  );
  const [stage, setStage] = useState(0);
  // Reset to the top of the chain whenever the inputs change, so a broken image
  // on one card doesn't poison the next.
  useEffect(() => { setStage(0); }, [imageUrl, imageFallback, kind]);

  const src = stage < sources.length ? sources[stage] : null;

  if (src) {
    return (
      <img
        src={src}
        alt=""
        loading="lazy"
        onError={() => setStage((s) => s + 1)}
        style={{ width: "100%", height, borderRadius: radius, objectFit: fit, display: "block", background: fit === "contain" ? "transparent" : `${color}33` }}
      />
    );
  }
  // No usable photo: show the line-art icon for this kind (or, if we don't have
  // one, the plain colour swatch — handled inside KindIcon).
  return <KindIcon kind={kind} color={color} height={height} radius={radius} />;
}

function MatchCard({ item, factors, index }) {
  const realPrice = hasRealPrice(item);
  const onSale = realPrice && item.was && item.was > item.price;
  return (
    <div style={{ background: "#FFFFFF", borderRadius: 0, padding: 12, border: "1px solid #ECEAE6" }}>
      <div style={{ display: "flex", gap: 10 }}>
        <div style={{ width: 15, height: 15, borderRadius: "50%", background: "#171512", color: "#FFFFFF", fontSize: 10, fontFamily: FONT_MONO, fontWeight: 600, letterSpacing: "0.14em", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0, marginTop: 2 }}>
          {index + 1}
        </div>
        <div style={{ width: 42, height: 42, flexShrink: 0 }}>
          <ProductVisual imageUrl={item.imageUrl} imageFallback={item.imageFallback} color={item.color} kind={item.kind} height={42} fit="contain" />
        </div>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ fontSize: 13, fontWeight: 500, lineHeight: 1.5 }}>{item.title}</div>
          <div style={{ fontSize: 11, color: "#8C8880", marginTop: 1 }}>{item.store}</div>
        </div>
        <div style={{ textAlign: "right", flexShrink: 0 }}>
          <div style={{ fontFamily: FONT_MONO, fontWeight: 600, letterSpacing: "0.22em", fontSize: 10.5 }}>
            {realPrice && onSale && <span style={{ textDecoration: "line-through", color: "#8C8880", marginRight: 4, fontSize: 10.5 }}>${item.was}</span>}
            {realPrice && <span style={{ color: onSale ? "#9E3B52" : "#171512", fontWeight: 500 }}>${item.price}</span>}
          </div>
        </div>
      </div>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginTop: 9, paddingLeft: 25, flexWrap: "wrap", gap: 6 }}>
        <div style={{ display: "flex", flexWrap: "wrap", gap: 5 }}>
          {(realPrice ? factors : factors.filter((f) => !/% off/.test(f.detail))).slice(0, 2).map((f, j) => (
            <span key={j} style={{ fontSize: 10, background: "#F6F5F3", color: "#171512", padding: "3px 8px", borderRadius: 0, fontFamily: FONT_MONO, fontWeight: 600, letterSpacing: "0.14em" }}>
              {f.detail}
            </span>
          ))}
        </div>
        {(() => {
          const { url, tracked } = buyLinkFor(item);
          return (
            <a href={url} target="_blank" rel={tracked ? "noopener noreferrer sponsored" : "noopener noreferrer"} className="focus-ring" style={{ display: "inline-flex", alignItems: "center", gap: 5, background: C.ink, color: C.canvas, fontFamily: F.sans, fontSize: 11, fontWeight: 600, padding: "7px 12px", borderRadius: 10, textDecoration: "none", flexShrink: 0 }}>
              Find it <ExternalLink size={9} />
            </a>
          );
        })()}
      </div>
    </div>
  );
}

const GLOBAL_STYLES = `
  * { box-sizing: border-box; }
  button { font-family: inherit; cursor: pointer; }
  input, select { font-family: inherit; }
  .focus-ring:focus-visible { outline: 2px solid #9E3B52; outline-offset: 2px; }
  .mb-scroll::-webkit-scrollbar { width: 8px; }
  .mb-scroll::-webkit-scrollbar-thumb { background: #ECEAE6; border-radius: 0; }
  .pin-card { transition: transform 0.22s ease; }
  .pin-card:hover { transform: translateY(-4px) rotate(0deg) !important; z-index: 5; }
  .rec-card { transition: transform 0.2s ease; }
  .rec-card:hover { transform: translateY(-3px); }
  .tracked-row { transition: background 0.15s ease; }
  .tracked-row:hover { background: #F6F5F3; }
  .alert-card { animation: slideIn 0.35s ease; }
  @keyframes slideIn { from { opacity: 0; transform: translateY(-6px); } to { opacity: 1; transform: translateY(0); } }
  .item-row { transition: background 0.15s ease; }
  .item-row:hover { background: #F6F5F3; }
  .checkbox { transition: background 0.15s ease, border-color 0.15s ease; }
  .trip-card { transition: transform 0.2s ease; }
  .trip-card:hover { transform: translateY(-4px); }
  .like-btn { transition: transform 0.15s ease; }
  .like-btn:active { transform: scale(0.85); }
  .nav-tab { transition: background 0.15s ease, color 0.15s ease; }

  /* FLY is a phone app that happens to live on the web. Nothing had a
     max-width, so a 1280px laptop window stretched the feed into seven columns
     of 170px thumbnails — the first impression for anyone opening the link on a
     desktop. One centred column fixes every symptom at once: card size, CTA
     width, line length, the gateway hugging the left edge.
     Mobile is untouched — below 480px the column already fills the screen. */
  .fly-shell { width: 100%; max-width: 480px; margin-left: auto; margin-right: auto; display: flex; flex-direction: column; }
  /* Product grids. The column count is a layout decision, so it lives here
     rather than inline — that's what lets one media query widen every grid at
     once instead of threading a "wide" prop through five screens. */
  .fly-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(150px, 1fr)); }
  .fly-grid-lg { display: grid; grid-template-columns: repeat(auto-fill, minmax(200px, 1fr)); }
  /* The rail is desktop-only and the tab bar is phone-only. Both are rendered;
     display:none takes the unused one out of the accessibility tree too, so
     there are never two sets of tab buttons for a screen reader. */
  .fly-rail { display: none; }
  /* display lives here, not inline, so the desktop media query below can turn
     it off — an inline style would beat the stylesheet and the phone tab bar
     would sit under the desktop rail. */
  .fly-bottom-nav { display: flex; }
  .fly-desk-only { display: none; }
  .fly-main { flex: 1; min-width: 0; display: flex; flex-direction: column; }
  /* Pasting a screenshot is a mouse-and-keyboard habit; on a phone the hint
     would only be noise. */
  .fly-paste-hint { display: none; }
  @media (hover: hover) and (pointer: fine) { .fly-paste-hint { display: block; } }

  /* Full-screen sheets are position:fixed, so they sit outside the shell's box
     and have to be centred on their own. With left and right both 0, auto
     margins centre them inside the max-width. */
  .fly-sheet {
    position: fixed; inset: 0; max-width: 480px; margin-left: auto; margin-right: auto;
    display: flex; flex-direction: column; overflow-y: auto;
  }
  .fly-phone-only { display: block; }
  /* The gateway is a landing PAGE, not the app shell. It shared .fly-shell
     until that class became flex-direction: row on desktop and laid the hero,
     the feature cards and the sign-in card out side by side. Same centring,
     but it stays a normal block and gets its own desktop treatment. */
  .fly-page { width: 100%; max-width: 480px; margin-left: auto; margin-right: auto; }
  @media (min-width: 520px) and (max-width: 1023px) {
    /* Tablet and small laptops: still the phone column, but framed so it reads
       as deliberate rather than as a page that failed to fill the window. */
    body { background: #F6F5F3; }
    .fly-shell, .fly-sheet, .fly-page { border-left: 1px solid #ECEAE6; border-right: 1px solid #ECEAE6; }
    .fly-shell { box-shadow: 0 0 40px rgba(23, 21, 18, 0.05); }
  }

  /* ---- Desktop, 1024px and up ----------------------------------------
     A laptop gets a laptop layout: navigation moves to a left rail, the
     content column earns its width back, and product cards grow instead of
     multiplying. Everything below 1024px is untouched by this block, which is
     why the phone layout can't regress. */
  @media (min-width: 1024px) {
    .fly-shell { max-width: 1120px; flex-direction: row; align-items: stretch; }
    /* The rail replaces the bottom tab bar: sticky, full height, hairline
       edge. This is the change that stops the app reading as a phone. */
    .fly-rail {
      display: flex; flex-direction: column; gap: 2px;
      width: 216px; flex-shrink: 0; padding: 26px 14px 26px 20px;
      border-right: 1px solid #ECEAE6;
      position: sticky; top: 0; align-self: flex-start; height: 100dvh;
    }
    .fly-bottom-nav { display: none; }
    .fly-desk-only { display: block; }
    .fly-phone-only { display: none; }
    /* Cards grow rather than multiply: without this the same minmax(150px)
       would give five cramped columns instead of three generous ones. */
    .fly-grid { grid-template-columns: repeat(auto-fill, minmax(230px, 1fr)); }
    /* The trip body already caps at 820px, so without this the header chips
       would stretch past the packing rows beneath them. */
    .fly-trip-head { max-width: 820px; }
    /* Landing page: start a trip on the left, what FLY does on the right. */
    .fly-page { max-width: 1040px; }
    .fly-land { display: grid; grid-template-columns: minmax(0, 1fr) 380px; gap: 72px; align-items: start; }
    .fly-grid-lg { grid-template-columns: repeat(auto-fill, minmax(260px, 1fr)); }
    /* Sheets stop being full-bleed phone sheets and become centred panels.
       Centred with top/bottom insets and auto margins rather than a transform,
       because a transform would make the sheet the containing block for the
       fixed-position click shield below and it would collapse onto the sheet.
       The dimming is a huge box-shadow spread, which only ever paints outside
       the sheet. It can't be a background on ::before: the sheet is its own
       stacking context, so even at z-index -1 that paints over the sheet's own
       background and greys it out. ::before stays, with no colour, to stop
       clicks reaching the page behind, which a shadow doesn't do. */
    .fly-sheet {
      max-width: 560px; top: 6vh; bottom: 6vh;
      border-radius: 18px; box-shadow: 0 24px 70px rgba(23, 21, 18, 0.28), 0 0 0 100vmax rgba(33, 29, 24, 0.45);
    }
    .fly-sheet::before {
      content: ""; position: fixed; inset: 0; z-index: -1;
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .pin-card, .rec-card, .alert-card, .trip-card, .like-btn { transition: none !important; animation: none !important; }
  }
`;

/* ---------------------------------------------------
   PLACEHOLDER: COMING SOON
--------------------------------------------------- */

// A branded "coming soon" placeholder used for features that are built but
// waiting on real product data (Discover's taste engine, Watch's price alerts).
function ComingSoon({ icon: Icon, title, description, points = [] }) {
  return (
    <div style={{ padding: "44px 32px 88px", display: "flex", justifyContent: "center" }}>
      <div style={{ maxWidth: 540, width: "100%", textAlign: "center" }}>
        <div style={{ display: "inline-flex", alignItems: "center", gap: 6, background: "#F6F5F3", color: "#9E3B52", fontFamily: FONT_MONO, fontWeight: 600, fontSize: 10.5, letterSpacing: "0.22em", textTransform: "uppercase", borderRadius: 0, padding: "5px 12px", marginBottom: 22 }}>
          <Sparkles size={12} /> coming soon
        </div>
        <div style={{ display: "flex", justifyContent: "center", marginBottom: 18 }}>
          <div style={{ width: 66, height: 66, borderRadius: 0, background: "#F6F5F3", border: "1px solid #ECEAE6", display: "flex", alignItems: "center", justifyContent: "center", color: "#171512" }}>
            <Icon size={28} />
          </div>
        </div>
        <h1 style={{ fontFamily: FONT_DISPLAY, lineHeight: 1.05, fontWeight: 700, fontSize: 32, margin: "0 0 12px", letterSpacing: "-0.02em" }}>{title}</h1>
        <p style={{ fontSize: 15, lineHeight: 1.55, color: "#8C8880", margin: "0 auto 28px", maxWidth: 460 }}>{description}</p>
        {points.length > 0 && (
          <div style={{ display: "flex", flexDirection: "column", gap: 20, textAlign: "left", maxWidth: 400, margin: "0 auto" }}>
            {points.map((p, i) => (
              <div key={i} style={{ display: "flex", alignItems: "flex-start", gap: 11, background: "#F6F5F3", border: "1px solid #ECEAE6", borderRadius: 0, padding: "13px 15px" }}>
                <div style={{ width: 22, height: 22, borderRadius: "50%", flexShrink: 0, background: "#171512", color: "#F6F5F3", display: "flex", alignItems: "center", justifyContent: "center", marginTop: 1 }}>
                  <Check size={13} />
                </div>
                <div style={{ fontSize: 15, lineHeight: 1.55, color: "#171512" }}>{p}</div>
              </div>
            ))}
          </div>
        )}
        <p style={{ fontSize: 13, color: "#8C8880", margin: "26px 0 0", lineHeight: 1.5 }}>
          We're putting the finishing touches on this. Plan a trip and build your closet in the meantime — it all connects here.
        </p>
      </div>
    </div>
  );
}

// Debounced place search. Fires ~300ms after typing stops rather than on every
// keystroke — the API is rate-limited and per-character calls would burn quota.
function PlaceAutocomplete({ onSelect, placeholder, label, autoFocus, type = "city", bias = [] }) {
  const [value, setValue] = useState("");
  const [results, setResults] = useState([]);
  const [open, setOpen] = useState(false);
  const [status, setStatus] = useState("idle"); // idle | loading | done | error
  const [highlight, setHighlight] = useState(0);
  const boxRef = useRef(null);
  const listId = useId();
  // Array identity changes every render; a joined string is stable, which keeps
  // the effect below from re-firing on every parent render.
  const biasKey = bias.join(",");

  useEffect(() => {
    const q = value.trim();
    const near = biasKey ? biasKey.split(",") : [];
    // Popular places need no request, so they show at once and stay on top. The
    // service's answers are added underneath, never under a finger mid-tap.
    const popular = type === "city" ? matchPlaces(q, near) : [];
    setResults(popular);
    setOpen(popular.length > 0);
    setHighlight(0);
    if (q.length < 2) { setStatus("idle"); return; }
    setStatus("loading");
    // `stale` drops an answer that arrives after the next letter was typed.
    let stale = false;
    const timer = setTimeout(async () => {
      try {
        const r = mergePlaces(q, popular, await searchPlaces(q, type, near));
        if (stale) return;
        setResults(r);
        setOpen(r.length > 0);
        setStatus("done");
      } catch {
        if (!stale) setStatus("error");
      }
    }, 300);
    return () => { stale = true; clearTimeout(timer); };
  }, [value, type, biasKey]);

  // close on outside click
  useEffect(() => {
    const onDoc = (e) => {
      if (boxRef.current && !boxRef.current.contains(e.target)) setOpen(false);
    };
    document.addEventListener("mousedown", onDoc);
    return () => document.removeEventListener("mousedown", onDoc);
  }, []);

  const choose = (place) => {
    setValue("");
    setOpen(false);
    onSelect(place);
  };

  const onKeyDown = (e) => {
    if (!open || results.length === 0) return;
    if (e.key === "ArrowDown") { e.preventDefault(); setHighlight((h) => Math.min(h + 1, results.length - 1)); }
    if (e.key === "ArrowUp") { e.preventDefault(); setHighlight((h) => Math.max(h - 1, 0)); }
    if (e.key === "Enter") { e.preventDefault(); choose(results[highlight]); }
    // Closes the list only. Without stopping here it would close the sheet too.
    if (e.key === "Escape") { e.stopPropagation(); setOpen(false); }
  };

  const message = status === "error" && results.length === 0 ? "Couldn't search just now. Check your connection and try again."
    : status === "done" && results.length === 0 ? `No ${type === "country" ? "country" : "city or town"} found. Check the spelling, or try somewhere nearby.`
    : null;

  return (
    <div ref={boxRef}>
      <div style={{ position: "relative" }}>
        <Search size={18} color={C.soft} aria-hidden="true" style={{ position: "absolute", left: 16, top: 17, pointerEvents: "none" }} />
        <input
          className="focus-ring"
          type="text"
          role="combobox"
          aria-label={label || placeholder}
          aria-expanded={open}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={open ? `${listId}-${highlight}` : undefined}
          autoComplete="off"
          value={value}
          autoFocus={autoFocus}
          onChange={(e) => setValue(e.target.value)}
          onKeyDown={onKeyDown}
          onFocus={() => results.length > 0 && setOpen(true)}
          placeholder={placeholder}
          style={{ width: "100%", height: 52, padding: "0 16px 0 44px", borderRadius: 14, border: `1px solid ${C.line}`, fontFamily: F.sans, fontSize: 16, background: C.wash, color: C.ink }}
        />
      </div>
      <div role="status" style={{ fontFamily: F.sans, fontSize: 13, lineHeight: 1.45, color: C.soft }}>
        {message && <div style={{ padding: "8px 2px 0" }}>{message}</div>}
      </div>
      {/* In the page flow, not floating: a floating list was cut off by the
          sheet's scroll area and hid behind the phone keyboard. */}
      {open && results.length > 0 && (
        <div id={listId} role="listbox" style={{ marginTop: 8, background: C.canvas, border: `1px solid ${C.line}`, borderRadius: 14, overflow: "hidden" }}>
          {results.map((p, i) => {
            const rest = (p.label || "").startsWith(`${p.name}, `) ? p.label.slice(p.name.length + 2) : p.country;
            return (
              <button
                key={p.id || p.label}
                id={`${listId}-${i}`}
                type="button"
                role="option"
                aria-selected={i === highlight}
                onClick={() => choose(p)}
                onMouseEnter={() => setHighlight(i)}
                style={{ display: "flex", alignItems: "center", gap: 12, width: "100%", minHeight: 52, padding: "8px 14px", background: i === highlight ? C.wash : C.canvas, border: "none", borderTop: i ? `1px solid ${C.line}` : "none", textAlign: "left", fontFamily: F.sans, color: C.ink }}
              >
                <MapPin size={15} color={C.soft} style={{ flexShrink: 0 }} />
                <span style={{ minWidth: 0 }}>
                  <span style={{ display: "block", fontSize: 15, fontWeight: 600 }}>{p.name}</span>
                  {rest && rest !== p.name && <span style={{ display: "block", fontSize: 12.5, color: C.soft }}>{rest}</span>}
                </span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

// "Where are you going?" plus a few one-tap places. The landing page and the
// empty Trips tab both start a trip with this, so they can't drift apart.
function TripStart({ onPick }) {
  return (
    <div>
      <PlaceAutocomplete onSelect={onPick} placeholder="Where are you going?" label="Search a city or town" />
      <div style={{ fontFamily: F.sans, fontSize: 13, color: C.soft, margin: "16px 0 8px" }}>Or try one of these</div>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
        {QUICK_PLACES.map((p) => (
          <button key={p.name} type="button" className="focus-ring" onClick={() => onPick(p)}
            style={{ minHeight: 44, padding: "0 16px", borderRadius: 999, border: `1px solid ${C.line}`, background: C.canvas, color: C.ink, fontFamily: F.sans, fontSize: 14, fontWeight: 600 }}>
            {p.name}
          </button>
        ))}
      </div>
    </div>
  );
}

/* ---------------------------------------------------
   TRIP CONTEXT PICKER
   The plans that suit the place and the season come first; the rest are one tap
   away, in small groups. A line says what the chosen ones add. The same control
   is used when creating a trip and when editing it afterwards, so it can't
   drift between the two.
--------------------------------------------------- */
function ContextPicker({ value = [], onChange, suggested = [], place = null }) {
  const [more, setMore] = useState(false);
  const toggle = (id) =>
    onChange(value.includes(id) ? value.filter((x) => x !== id) : [...value, id]);
  const adds = planAdds(value, value.length > 2 ? 2 : 3);
  // What's been picked always shows. While the groups are open it stays in its
  // group, so nothing jumps away from under a finger.
  const first = [...suggested, ...(more ? [] : value.filter((id) => !suggested.includes(id)))];
  const label = { fontFamily: F.sans, fontSize: 13, color: C.soft, marginBottom: 7 };
  const row = { display: "flex", flexWrap: "wrap", gap: 8 };
  const chip = (id) => {
    const o = OCCASIONS.find((x) => x.id === id), on = value.includes(id);
    return o && (
      <button key={id} type="button" className="focus-ring" onClick={() => toggle(id)} aria-pressed={on}
        style={{ minHeight: 44, padding: "0 14px", borderRadius: 12, border: `1px solid ${on ? C.ink : C.line}`, background: on ? C.ink : C.canvas, color: on ? C.canvas : C.ink, fontFamily: F.sans, fontSize: 14, fontWeight: 600 }}>
        {o.label}
      </button>
    );
  };
  return (
    <div>
      <div role="group" aria-label="Suggested plans">
        <div style={label}>{place ? `Popular in ${place}` : "Popular plans"}</div>
        <div style={row}>{first.map(chip)}</div>
      </div>
      {more && PLAN_GROUPS.map((group) => {
        const rest = OCCASIONS.filter((o) => o.group === group && !suggested.includes(o.id));
        return rest.length > 0 && (
          <div key={group} role="group" aria-label={group} style={{ marginTop: 14 }}>
            <div style={label}>{group}</div>
            <div style={row}>{rest.map((o) => chip(o.id))}</div>
          </div>
        );
      })}
      <button type="button" className="focus-ring" aria-expanded={more} onClick={() => setMore(!more)}
        style={{ minHeight: 44, marginTop: 4, padding: 0, background: "none", border: "none", display: "flex", alignItems: "center", gap: 5, textAlign: "left", fontFamily: F.sans, fontSize: 14, fontWeight: 600, color: C.ink }}>
        {more ? "Show fewer" : "More plans, like work or a wedding"}
        <ChevronDown size={16} style={{ flexShrink: 0, transform: more ? "rotate(180deg)" : "none" }} />
      </button>
      <p aria-live="polite" style={{ fontFamily: F.sans, fontSize: 13, lineHeight: 1.45, color: C.soft, margin: "2px 0 0" }}>
        {adds.length > 0
          ? `Your list will include ${adds.slice(0, 6).join(", ")}${adds.length > 6 ? " and more" : ""}.`
          : "Pick any that apply, or skip this. You can change it later."}
      </p>
    </div>
  );
}

/* ---------------------------------------------------
   PLANNING A TRIP, IN TWO STEPS
   1. TripSetup: where, when, and what for.
   2. OwnedStep: what you already have.
   Both are full-screen sheets on a phone and centred panels on a desktop. The
   planner owns all the data; these only show it and report taps.
--------------------------------------------------- */
function StepSheet({ title, step, onBack, onClose, children, footer }) {
  const headingRef = useRef(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  useEffect(() => {
    headingRef.current?.focus({ preventScroll: true });
    const onKey = (e) => { if (e.key === "Escape") closeRef.current(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  const round = { width: 44, height: 44, borderRadius: "50%", border: "none", background: C.wash, color: C.ink, display: "grid", placeItems: "center", padding: 0 };
  return (
    <div className="fly-sheet" role="dialog" aria-modal="true" aria-label={title} style={{ zIndex: 60, background: C.canvas }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "14px 20px 0" }}>
        {onBack ? <button type="button" className="focus-ring" onClick={onBack} aria-label="Back" style={round}><ArrowLeft size={18} /></button> : <span style={{ width: 44 }} />}
        {step && <span style={{ fontFamily: F.sans, fontSize: 13, color: C.soft }}>Step {step} of 2</span>}
        <button type="button" className="focus-ring" onClick={onClose} aria-label="Close" style={round}><X size={18} /></button>
      </div>
      <div style={{ flex: 1, padding: "14px 20px 24px" }}>
        <h2 ref={headingRef} tabIndex={-1} style={{ outline: "none", fontFamily: F.disp, fontWeight: 700, fontSize: 28, lineHeight: 1.1, letterSpacing: "-0.02em", margin: 0 }}>{title}</h2>
        {children}
      </div>
      <div style={{ position: "sticky", bottom: 0, background: C.canvas, borderTop: `1px solid ${C.line}`, padding: "14px 20px calc(16px + env(safe-area-inset-bottom))" }}>
        {footer}
      </div>
    </div>
  );
}

const STEP_LABEL = { fontFamily: F.disp, fontSize: 16, fontWeight: 600, letterSpacing: "-0.01em", margin: "28px 0 10px" };
const STEP_BUTTON = { width: "100%", minHeight: 50, background: C.ink, color: C.canvas, border: "none", borderRadius: 14, fontFamily: F.sans, fontSize: 15, fontWeight: 600 };
const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

// Both dates on one calendar: tap the day you leave, then the day you come
// home. The two boxes say which one is being picked and stay filled in
// throughout, and tapping either one changes just that end.
// `past`: 'only' when adding a trip that's over, 'too' when editing one.
function TripDates({ start, end, onChange, past = null }) {
  const [picking, setPicking] = useState(null); // null | start | end
  const [month, setMonth] = useState(start.slice(0, 7));
  const [cursor, setCursor] = useState(start); // the one day Tab lands on
  const gridRef = useRef(null);
  const calRef = useRef(null);
  useEffect(() => {
    // The whole month clear of the sheet's sticky button, moving only if needed.
    if (picking) calRef.current?.scrollIntoView({ block: "nearest" });
  }, [!!picking, month]); // eslint-disable-line
  const today = localToday();
  const thisYear = Number(today.slice(0, 4));
  const earliest = past ? `${thisYear - 15}-01-01` : start < today ? start : today; // a trip already under way can still be edited
  const latest = past === "only" ? addDays(today, -1) : null;
  const page = monthPage(month);
  const full = (iso) => new Date(iso + "T00:00:00Z").toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric", timeZone: "UTC" });
  const short = (iso) => new Date(iso + "T00:00:00Z").toLocaleDateString("en-US", past ? { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" } : { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" });

  const open = (which) => {
    if (picking === which) { setPicking(null); return; }
    const day = which === "start" ? start : end;
    // Leave the page alone if the calendar is already open and shows this day.
    if (!picking || !page.days.includes(day)) setMonth(day.slice(0, 7));
    setCursor(day);
    setPicking(which);
  };
  const pick = (day) => {
    const next = pickTripDay(picking, day, start, end);
    onChange(latest && next.start === latest ? addDays(latest, -1) : next.start, latest && next.end > latest ? latest : next.end);
    setCursor(day);
    setPicking(next.picking);
  };
  const goTo = (m) => { setMonth(m); setCursor(m === earliest.slice(0, 7) ? earliest : `${m}-01`); };
  const turn = (n) => goTo(shiftMonth(month, n));
  const onKeyDown = (e) => {
    const step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[e.key];
    if (!step) return;
    e.preventDefault();
    const day = addDays(cursor, step);
    if (day < earliest || (latest && day > latest)) return;
    setCursor(day);
    setMonth(day.slice(0, 7));
    requestAnimationFrame(() => gridRef.current?.querySelector('[tabindex="0"]')?.focus());
  };

  const box = (which, label, iso) => (
    <button type="button" className="focus-ring" aria-expanded={picking === which} onClick={() => open(which)}
      style={{ flex: 1, minWidth: 0, textAlign: "left", background: picking === which ? C.canvas : C.wash, border: `1px solid ${picking === which ? C.ink : C.line}`, boxShadow: picking === which ? `inset 0 0 0 1px ${C.ink}` : "none", borderRadius: 14, padding: "10px 14px", fontFamily: F.sans, color: C.ink }}>
      <span style={{ display: "block", fontSize: 12.5, color: C.soft }}>{label}</span>
      <span style={{ display: "block", fontSize: 16, fontWeight: 600, marginTop: 3 }}>{short(iso)}</span>
    </button>
  );
  const arrow = { width: 44, height: 44, borderRadius: "50%", border: "none", background: "none", color: C.ink, display: "grid", placeItems: "center", padding: 0 };
  const atStart = month <= earliest.slice(0, 7), atEnd = !!latest && month >= latest.slice(0, 7);
  const pickMonth = { height: 44, border: `1px solid ${C.line}`, borderRadius: 10, background: C.canvas, color: C.ink, fontFamily: F.sans, fontSize: 16, fontWeight: 600, padding: "0 6px" };

  return (
    <div onKeyDown={(e) => { if (e.key === "Escape" && picking) { e.stopPropagation(); setPicking(null); } }}>
      <div style={{ display: "flex", gap: 8 }}>
        {box("start", past ? "Left" : "Leave", start)}
        {box("end", past ? "Came home" : "Come home", end)}
      </div>
      {picking && (
        <div ref={calRef} role="group" aria-label="Trip dates" style={{ scrollMarginBottom: 96, marginTop: 8, border: `1px solid ${C.line}`, borderRadius: 14, padding: "10px 8px 12px" }}>
          <p role="status" style={{ textAlign: "center", fontFamily: F.sans, fontSize: 13, color: C.soft, margin: "2px 0 4px" }}>
            {past ? (picking === "start" ? "Tap the day you left" : "Now tap the day you came home") : picking === "start" ? "Tap the day you leave" : "Now tap the day you come home"}
          </p>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
            <button type="button" className="focus-ring" aria-label="Previous month" disabled={atStart} onClick={() => turn(-1)} style={{ ...arrow, opacity: atStart ? 0.25 : 1 }}><ChevronRight size={18} style={{ transform: "rotate(180deg)" }} /></button>
            {past ? (
              // A trip from years ago is too many taps away with arrows alone.
              <span style={{ display: "flex", gap: 6 }}>
                <select className="focus-ring" aria-label="Month" value={month.slice(5)} onChange={(e) => goTo(`${month.slice(0, 4)}-${e.target.value}`)} style={pickMonth}>
                  {Array.from({ length: 12 }, (_, i) => String(i + 1).padStart(2, "0")).filter((m) => !latest || `${month.slice(0, 4)}-${m}` <= latest.slice(0, 7))
                    .map((m) => <option key={m} value={m}>{new Date(Date.UTC(2000, Number(m) - 1, 1)).toLocaleDateString("en-US", { month: "long", timeZone: "UTC" })}</option>)}
                </select>
                <select className="focus-ring" aria-label="Year" value={month.slice(0, 4)} onChange={(e) => { const m = `${e.target.value}${month.slice(4)}`; goTo(latest && m > latest.slice(0, 7) ? latest.slice(0, 7) : m); }} style={pickMonth}>
                  {Array.from({ length: latest ? 16 : 18 }, (_, i) => String((latest ? Number(latest.slice(0, 4)) : thisYear + 2) - i)).filter((y) => Number(y) >= thisYear - 15).map((y) => <option key={y} value={y}>{y}</option>)}
                </select>
              </span>
            ) : <span style={{ fontFamily: F.disp, fontSize: 16, fontWeight: 600, letterSpacing: "-0.01em" }}>{page.label}</span>}
            <button type="button" className="focus-ring" aria-label="Next month" disabled={atEnd} onClick={() => turn(1)} style={{ ...arrow, opacity: atEnd ? 0.25 : 1 }}><ChevronRight size={18} /></button>
          </div>
          <div aria-hidden="true" style={{ display: "grid", gridTemplateColumns: "repeat(7, 1fr)", textAlign: "center", fontFamily: F.sans, fontSize: 12, color: C.soft, padding: "4px 0" }}>
            {["S", "M", "T", "W", "T", "F", "S"].map((d, i) => <span key={i}>{d}</span>)}
          </div>
          <div ref={gridRef} onKeyDown={onKeyDown} style={{ display: "grid", gridTemplateColumns: "repeat(7, 1fr)", rowGap: 2 }}>
            {page.days.map((d, i) => {
              const isStart = d === start, isEnd = d === end, edge = isStart || isEnd;
              const off = d < earliest || (!!latest && d > latest);
              return (
                <button key={d} type="button" className="focus-ring" disabled={off} tabIndex={d === cursor ? 0 : -1} aria-pressed={edge}
                  aria-label={`${full(d)}${isStart ? (past ? ", left" : ", leave") : isEnd ? (past ? ", came home" : ", come home") : ""}`}
                  onClick={() => pick(d)}
                  style={{ gridColumnStart: i === 0 ? page.blanks + 1 : undefined, height: 44, padding: 0, border: "none", borderRadius: 0, color: C.ink,
                    background: isStart ? `linear-gradient(90deg, transparent 50%, ${C.line} 50%)` : isEnd ? `linear-gradient(90deg, ${C.line} 50%, transparent 50%)` : d > start && d < end ? C.line : "none" }}>
                  <span style={{ width: 42, height: 42, margin: "0 auto", borderRadius: "50%", display: "grid", placeItems: "center", background: edge ? C.ink : "transparent", color: edge ? C.canvas : off ? "#BDB9B1" : C.ink, fontFamily: F.sans, fontSize: 14.5, fontWeight: edge || d === today ? 700 : 500 }}>
                    {Number(d.slice(8))}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}

function TripSetup({ guided, stops, total, startDate, endDate, onDates, onAdd, onRemove, onNight, onMove, bias = [], occasions, setOccasions, plansFor, past = null, onNext, onClose }) {
  const [wholeCountry, setWholeCountry] = useState(false);
  const assigned = stops.reduce((n, x) => n + x.nights, 0);
  const small = { width: 40, height: 40, borderRadius: "50%", border: `1px solid ${C.line}`, background: C.canvas, color: C.ink, fontSize: 17, lineHeight: 1, padding: 0 };
  return (
    <StepSheet
      title={guided ? (past ? "Where did you go?" : "Where and when?") : "Your trip"}
      step={guided ? 1 : null}
      onClose={onClose}
      footer={
        <button type="button" className="focus-ring" disabled={guided && stops.length === 0} onClick={onNext} style={{ ...STEP_BUTTON, opacity: guided && stops.length === 0 ? 0.4 : 1 }}>
          {guided ? (past ? "Next: what you took" : "Next: what you own") : "Done"}
        </button>
      }
    >
      <div style={{ marginTop: 18 }}>
        <PlaceAutocomplete
          key={wholeCountry ? "country" : "city"}
          type={wholeCountry ? "country" : "city"}
          bias={wholeCountry ? [] : bias}
          autoFocus={wholeCountry}
          onSelect={(p) => { onAdd(wholeCountry ? { ...p, wholeCountry: true } : p); setWholeCountry(false); }}
          placeholder={wholeCountry ? "Search a country" : stops.length > 0 ? "Add another city" : "Search a city or town"}
        />
        <button type="button" className="focus-ring" onClick={() => setWholeCountry((v) => !v)}
          style={{ background: "none", border: "none", minHeight: 44, padding: "0 2px", fontFamily: F.sans, fontSize: 13, color: C.soft, textDecoration: "underline", textUnderlineOffset: 3 }}>
          {wholeCountry ? "Search for a city instead" : past ? "Add a whole country instead" : "Don't know the city yet? Add a country"}
        </button>
      </div>

      {stops.length > 0 && (
        <>
          <h3 style={{ ...STEP_LABEL, marginTop: 14 }}>{stops.length > 1 ? "Your stops" : "Your stop"}</h3>
          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            {stops.map((x, i) => (
              <div key={`${x.kind}:${x.id}`} style={{ background: C.wash, borderRadius: 14, padding: "8px 8px 8px 16px" }}>
                <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontFamily: F.sans, fontSize: 15, fontWeight: 600 }}>{x.label}</div>
                    <div style={{ fontFamily: F.sans, fontSize: 12.5, color: C.soft }}>
                      {x.kind === "country" ? "Rough weather for the whole country" : x.country}
                    </div>
                  </div>
                  <button type="button" className="focus-ring" onClick={() => onRemove(x)} aria-label={`Remove ${x.label}`} style={{ width: 44, height: 44, background: "none", border: "none", color: C.soft, display: "grid", placeItems: "center", padding: 0 }}><X size={16} /></button>
                </div>
                {stops.length > 1 && (
                  <div style={{ display: "flex", alignItems: "center", gap: 6, padding: "4px 0 6px" }}>
                    <button type="button" className="focus-ring" onClick={() => onNight(i, -1)} disabled={x.nights <= 1} aria-label={`One night less in ${x.label}`} style={{ ...small, opacity: x.nights <= 1 ? 0.35 : 1 }}>−</button>
                    <span style={{ minWidth: 66, textAlign: "center", fontFamily: F.sans, fontSize: 13.5, fontWeight: 600 }}>{plural(x.nights, "night")}</span>
                    <button type="button" className="focus-ring" onClick={() => onNight(i, 1)} aria-label={`One night more in ${x.label}`} style={small}>+</button>
                    <span style={{ flex: 1 }} />
                    {i > 0 && (
                      <button type="button" className="focus-ring" onClick={() => onMove(i)} aria-label={`Move ${x.label} earlier`}
                        style={{ background: "none", border: "none", minHeight: 40, padding: "0 10px", fontFamily: F.sans, fontSize: 13, color: C.soft, textDecoration: "underline", textUnderlineOffset: 3 }}>
                        Move up
                      </button>
                    )}
                  </div>
                )}
              </div>
            ))}
          </div>
        </>
      )}

      <h3 style={STEP_LABEL}>Dates</h3>
      <TripDates start={startDate} end={endDate} onChange={onDates} past={past} />
      <p style={{ fontFamily: F.sans, fontSize: 13, color: assigned > total ? C.accent : C.soft, margin: "8px 2px 0" }}>
        {assigned > total ? `${plural(stops.length, "stop")} won't fit in ${plural(total, "night")}. Add some days, or remove a stop.` : plural(total, "night")}
      </p>

      <h3 style={STEP_LABEL}>{past ? "What did you do there?" : "What will you be doing?"}</h3>
      <ContextPicker value={occasions} onChange={setOccasions} {...plansFor} />
    </StepSheet>
  );
}

// Which exact numbers people have given, by closet type. Kept on this device
// only: the closet itself (and so the packing list) syncs, and on another
// device the worst case is being asked once more.
const OWNED_EXACT_KEY = "fly_owned_exact_v1";
function loadOwnedExact() {
  try {
    const v = JSON.parse(localStorage.getItem(OWNED_EXACT_KEY) || "{}");
    return v && typeof v === "object" && !Array.isArray(v) ? v : {};
  } catch { return {}; }
}

const OWNED_GROUPS = [
  { label: "Clothes", has: (t) => ["tops", "knitwear", "dresses", "bottoms", "outerwear"].includes(t.category) },
  { label: "Beach and sun", has: (t) => t.category === "swimwear" || ["sunglasses", "sun-hat"].includes(t.kind) },
  { label: "Shoes, bags and extras", has: () => true },
];
const SHARE_ORDER = [...OWNED_GROUPS.map((g) => g.label), "Gear"];
const PAIR_KINDS = ["sandals", "heeled-sandals", "sneakers", "ankle-boots", "hiking-boots", "flats", "gloves", "sunglasses", "earrings"];

// "Yes, I have enough", whatever the number turns out to be.
const haveAll = (q) => ({ type: q.type, qty: Math.max(q.have, q.need), short: false });

// One "do you have enough of these?" question: Yes, or a number. Used while
// planning and again from the packing list, so an answer works the same way in
// both places.
function OwnedQuestion({ q, counting, onCount, onAnswer, bare }) {
  const open = q.need > 1 && (q.status === "short" || counting);
  const isShort = open || q.status === "short";
  const pair = PAIR_KINDS.includes(q.type.kind);
  const ask = q.need > 1
    ? `Do you have ${q.need}${pair ? " pairs" : ""} you'd pack?`
    : `Do you have ${pair ? "a pair" : "one"} you'd pack?`;
  const seg = (on) => ({ minHeight: 40, padding: "0 13px", border: "none", borderRadius: 9, background: on ? C.ink : "transparent", color: on ? C.canvas : C.soft, fontFamily: F.sans, fontSize: 13, fontWeight: 600, whiteSpace: "nowrap" });
  return (
    <div style={{ display: "flex", gap: 12, padding: bare ? 0 : "14px 0", borderTop: bare ? "none" : `1px solid ${C.line}` }}>
      {!bare && (
        <div style={{ width: 40, height: 48, borderRadius: 10, overflow: "hidden", flexShrink: 0, background: C.wash, display: "grid", placeItems: "center", padding: 4 }}>
          <ProductVisual kind={q.type.kind} color={C.line} height="100%" radius={0} fit="contain" />
        </div>
      )}
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <div style={{ flex: 1, minWidth: 0, fontFamily: F.sans }}>
            {!bare && <div style={{ fontSize: 14.5, fontWeight: 600 }}>{q.label}</div>}
            {q.status !== "photos" && <div style={{ fontSize: bare ? 14.5 : 13.5, lineHeight: 1.35, color: bare ? C.ink : C.soft }}>{ask}</div>}
            {q.also.length > 0 && <div style={{ fontSize: 12.5, lineHeight: 1.35, color: C.soft, marginTop: 2 }}>Includes {q.also.join(", ").toLowerCase()}</div>}
            {q.status === "more" && !open && <div style={{ fontSize: 12.5, color: C.soft, marginTop: 2 }}>Last time: at least {q.have}</div>}
          </div>
          {q.status === "photos" ? (
            <span style={{ fontFamily: F.sans, fontSize: 13, color: C.soft }}>{q.fromPhotos} in your photos</span>
          ) : (
            <div role="group" aria-label={`${q.label}: ${ask}`} style={{ display: "flex", flexShrink: 0, background: bare ? C.canvas : C.wash, borderRadius: 12, padding: 3 }}>
              <button type="button" className="focus-ring" aria-pressed={q.status === "yes" && !open} onClick={() => onAnswer(haveAll(q))} style={seg(q.status === "yes" && !open)}>Yes</button>
              <button type="button" className="focus-ring" aria-pressed={isShort}
                onClick={() => (q.need > 1 ? onCount() : onAnswer({ type: q.type, qty: 0, short: true }))}
                style={seg(isShort)}>{q.need > 1 ? "Not all" : "No"}</button>
            </div>
          )}
        </div>
        {open && (
          <div role="group" aria-label={`How many ${q.label} do you have?`} style={{ marginTop: 10 }}>
            <div style={{ fontFamily: F.sans, fontSize: 13, color: C.soft, marginBottom: 6 }}>How many do you have?</div>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
              {Array.from({ length: q.need }, (_, n) => {
                const on = q.status === "short" && q.have === n;
                return (
                  <button key={n} type="button" className="focus-ring" aria-pressed={on} onClick={() => onAnswer({ type: q.type, qty: n, short: true })}
                    style={{ width: 44, height: 44, borderRadius: "50%", border: `1px solid ${on ? C.ink : C.line}`, background: on ? C.ink : C.canvas, color: on ? C.canvas : C.ink, fontFamily: F.sans, fontSize: 14, fontWeight: 600, padding: 0 }}>
                    {n}
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

function OwnedStep({ rows, wardrobe, garments = [], exact, waiting, failed, onAnswer, onDone, onBack, onClose }) {
  const [counting, setCounting] = useState([]); // types where "Not all" was tapped and a number is still due
  const questions = ownedQuestions(rows, wardrobe, garments, exact);

  // One call per tap, however many types it covers: the closet is saved as a
  // whole, so separate calls would each overwrite the one before.
  const answer = (list) => {
    setCounting((c) => c.filter((id) => !list.some((x) => x.type.id === id && !x.short)));
    onAnswer(list);
  };

  let left = questions;
  const groups = OWNED_GROUPS.map((g) => {
    const mine = left.filter((q) => g.has(q.type));
    left = left.filter((q) => !mine.includes(q));
    return { label: g.label, list: mine };
  }).filter((g) => g.list.length > 0);

  return (
    <StepSheet title="What do you already have?" step={onBack ? 2 : null} onBack={onBack} onClose={onClose}
      footer={<button type="button" className="focus-ring" onClick={onDone} style={STEP_BUTTON}>Show my packing list</button>}
    >
      <p style={{ fontFamily: F.sans, fontSize: 15, lineHeight: 1.5, color: C.soft, margin: "10px 0 0" }}>
        Count only what you'd actually pack, and skip anything you're not sure about. FLY remembers your answers for the next trip.
      </p>
      {waiting && <p role="status" style={{ fontFamily: F.sans, fontSize: 14, color: C.soft, margin: "24px 0 0" }}>Checking the forecast to see what this trip needs…</p>}
      {!waiting && failed && <p role="status" style={{ fontFamily: F.sans, fontSize: 14, lineHeight: 1.5, color: C.soft, margin: "20px 0 0" }}>We couldn't load the weather, so this only covers the basics. You can answer more later from your packing list.</p>}

      {!waiting && groups.map((g) => {
        const done = g.list.every((q) => q.status === "yes" || q.status === "photos");
        return (
          <section key={g.label} aria-label={g.label}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, margin: "26px 0 4px" }}>
              <h3 style={{ fontFamily: F.disp, fontSize: 16, fontWeight: 600, letterSpacing: "-0.01em", margin: 0 }}>{g.label}</h3>
              <button type="button" className="focus-ring" disabled={done} onClick={() => answer(g.list.filter((q) => q.status !== "photos").map(haveAll))}
                style={{ minHeight: 40, padding: "0 14px", border: "none", borderRadius: 10, background: C.wash, color: done ? C.soft : C.ink, fontFamily: F.sans, fontSize: 13, fontWeight: 600 }}>
                {done ? "All set" : "I have all of these"}
              </button>
            </div>
            {g.list.map((q) => (
              <OwnedQuestion key={q.type.id} q={q} counting={counting.includes(q.type.id)}
                onCount={() => setCounting((c) => (c.includes(q.type.id) ? c : [...c, q.type.id]))}
                onAnswer={(a) => answer([a])} />
            ))}
          </section>
        );
      })}
    </StepSheet>
  );
}

/* ---------------------------------------------------
   SCREEN: TRIP PLANNER
--------------------------------------------------- */

// Swipe through the wardrobe archetypes: right for what you own, left to skip.
// A stepper on each card captures how many, which is what lets packing show a
// shortfall ("you own 1 of 4") and turn it into a buy-now recommendation.
function ClosetSetup({ wardrobe, onSave, onClose }) {
  const deck = WARDROBE_ARCHETYPES;
  const [index, setIndex] = useState(0);
  const [counts, setCounts] = useState(() => {
    const m = {};
    wardrobe.forEach((w) => { m[w.id] = w.qty; });
    return m;
  });
  const [pending, setPending] = useState(1); // qty chosen on the current card
  const [history, setHistory] = useState([]);
  const [dragX, setDragX] = useState(0);
  const [dragging, setDragging] = useState(false);
  const [exiting, setExiting] = useState(null); // 'own' | 'skip'
  const startX = useRef(0);

  const current = deck[index];
  const done = index >= deck.length;
  const ownedTypes = Object.values(counts).filter((n) => n > 0).length;

  // Each new card starts at the count you'd already set, or 1.
  useEffect(() => {
    if (!current) return;
    setPending(counts[current.id] ? counts[current.id] : 1);
  }, [index]); // eslint-disable-line react-hooks/exhaustive-deps

  const commit = useCallback((own) => {
    if (!current || exiting) return;
    setExiting(own ? "own" : "skip");
    setTimeout(() => {
      setCounts((c) => {
        const n = { ...c };
        if (own) n[current.id] = pending;
        else delete n[current.id];
        return n;
      });
      setHistory((h) => [...h, current.id]);
      setIndex((i) => i + 1);
      setDragX(0);
      setExiting(null);
    }, 200);
  }, [current, exiting, pending]);

  const undo = useCallback(() => {
    if (history.length === 0) return;
    setHistory((h) => h.slice(0, -1));
    setIndex((i) => Math.max(0, i - 1));
    setDragX(0);
  }, [history]);

  useEffect(() => {
    const onKey = (e) => {
      if (e.key === "ArrowRight") commit(true);
      if (e.key === "ArrowLeft") commit(false);
      if (e.key.toLowerCase() === "z") undo();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [commit, undo]);

  const onPointerDown = (e) => { if (!current || exiting) return; setDragging(true); startX.current = e.clientX; e.currentTarget.setPointerCapture?.(e.pointerId); };
  const onPointerMove = (e) => { if (!dragging) return; setDragX(e.clientX - startX.current); };
  const onPointerUp = () => {
    if (!dragging) return;
    setDragging(false);
    if (dragX > 100) commit(true);
    else if (dragX < -100) commit(false);
    else setDragX(0);
  };

  const save = () => {
    // Types that aren't in this deck were answered while packing. Keep them.
    const others = wardrobe.filter((w) => !WARDROBE_ARCHETYPES.some((a) => a.id === w.id));
    onSave([...WARDROBE_ARCHETYPES.filter((a) => counts[a.id] > 0).map((a) => ({ ...a, qty: counts[a.id] })), ...others]);
    onClose();
  };

  const offset = exiting === "own" ? 460 : exiting === "skip" ? -460 : dragX;
  const rotation = offset / 24;
  const ownOpacity = Math.max(0, Math.min(1, offset / 100));
  const skipOpacity = Math.max(0, Math.min(1, -offset / 100));
  const cardColor = current ? (CLOSET_COLORS[current.category] || "#8A8172") : "#8A8172";

  return (
    <div style={{ position: "fixed", inset: 0, background: "rgba(33,29,24,0.55)", display: "flex", alignItems: "center", justifyContent: "center", zIndex: 50, padding: 20 }} onClick={onClose}>
      <div onClick={(e) => e.stopPropagation()} style={{ background: "#FFFFFF", borderRadius: 0, padding: "18px 20px 22px", width: 400, maxWidth: "100%", maxHeight: "92vh", display: "flex", flexDirection: "column" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 2 }}>
          <div>
            <div style={{ fontFamily: FONT_MONO, fontWeight: 600, fontSize: 10.5, letterSpacing: "0.22em", textTransform: "uppercase", color: "#171512" }}>build your closet</div>
            <h2 style={{ fontFamily: FONT_DISPLAY, letterSpacing: "-0.02em", lineHeight: 1.1, fontSize: 22, fontWeight: 700, margin: "28px 0 0" }}>What do you own?</h2>
          </div>
          <button className="focus-ring" onClick={onClose} style={{ background: "none", border: "none", marginTop: 2 }}><X size={18} /></button>
        </div>
        <p style={{ fontSize: 11.5, color: "#8C8880", margin: "6px 0 14px", lineHeight: 1.5 }}>
          Swipe right for what you already own, left for what you don't. Set how many of each, so every trip can tell you what you still need to buy.
        </p>

        {done ? (
          <div style={{ textAlign: "center", padding: "24px 8px" }}>
            <div style={{ fontFamily: FONT_DISPLAY, marginTop: 28, letterSpacing: "-0.02em", fontWeight: 700, lineHeight: 1.1, fontSize: 22, marginBottom: 6 }}>Closet ready</div>
            <p style={{ fontSize: 13, color: "#8C8880", margin: "0 0 20px", lineHeight: 1.5 }}>
              You added {ownedTypes} {ownedTypes === 1 ? "type" : "types"} of clothing. Every trip now shows what to pack and what to buy.
            </p>
            <button className="focus-ring" onClick={save} style={{ width: "100%", background: "#171512", color: "#FFFFFF", border: "none", borderRadius: 0, padding: "13px 0", fontSize: 15, fontWeight: 500 }}>
              Save closet ({ownedTypes})
            </button>
            <button className="focus-ring" onClick={() => { setIndex(0); setHistory([]); }} style={{ marginTop: 10, background: "none", border: "1px solid #ECEAE6", borderRadius: 0, padding: "10px 0", width: "100%", fontSize: 13 }}>
              Go through again
            </button>
          </div>
        ) : (
          <>
            <div style={{ position: "relative", width: "100%", height: 300, marginBottom: 16 }}>
              <div
                onPointerDown={onPointerDown}
                onPointerMove={onPointerMove}
                onPointerUp={onPointerUp}
                onPointerCancel={onPointerUp}
                style={{ position: "absolute", inset: 0, transform: `translateX(${offset}px) rotate(${rotation}deg)`, transition: dragging ? "none" : "transform 0.2s ease", cursor: dragging ? "grabbing" : "grab", touchAction: "none" }}
              >
                <div style={{ width: "100%", height: "100%", borderRadius: 0, overflow: "hidden", position: "relative", background: "#F6F5F3", display: "flex", flexDirection: "column", userSelect: "none" }}>
                  {/* Product photo (or line-art icon fallback) fills the card above
                      the info panel, so the swipe deck previews the actual item. */}
                  <div style={{ flex: 1, minHeight: 0, position: "relative", pointerEvents: "none", background: "#F6F5F3" }}>
                    <ProductVisual color={cardColor} kind={current.kind} height="100%" radius={0} fit="contain" />
                  </div>
                  <div style={{ position: "absolute", top: 16, left: 16, opacity: ownOpacity, pointerEvents: "none" }}>
                    <span style={{ border: "2.5px solid #F6F5F3", color: "#F6F5F3", padding: "5px 12px", borderRadius: 0, fontFamily: FONT_MONO, fontSize: 10.5, fontWeight: 600, letterSpacing: "0.22em", transform: "rotate(-12deg)", display: "inline-block", background: "rgba(33,29,24,0.28)" }}>I OWN</span>
                  </div>
                  <div style={{ position: "absolute", top: 16, right: 16, opacity: skipOpacity, pointerEvents: "none" }}>
                    <span style={{ border: "2.5px solid #F6F5F3", color: "#F6F5F3", padding: "5px 12px", borderRadius: 0, fontFamily: FONT_MONO, fontSize: 10.5, fontWeight: 600, letterSpacing: "0.22em", transform: "rotate(12deg)", display: "inline-block", background: "rgba(33,29,24,0.28)" }}>SKIP</span>
                  </div>
                  <div style={{ background: "rgba(247,243,234,0.94)", padding: "16px 18px", borderTop: "1px solid rgba(33,29,24,0.06)" }}>
                    <div style={{ fontFamily: FONT_MONO, fontWeight: 600, fontSize: 10, letterSpacing: "0.14em", textTransform: "uppercase", color: "#171512" }}>{current.category}</div>
                    <div style={{ fontFamily: FONT_DISPLAY, letterSpacing: "-0.02em", lineHeight: 1.1, fontSize: 22, fontWeight: 700, margin: "28px 0 12px" }}>{current.label}</div>
                    <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                      <span style={{ fontSize: 13, color: "#8C8880" }}>How many do you own?</span>
                      <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                        <button className="focus-ring" onPointerDown={(e) => e.stopPropagation()} onClick={(e) => { e.stopPropagation(); setPending((p) => Math.max(1, p - 1)); }} style={{ width: 26, height: 26, borderRadius: "50%", border: "1px solid #ECEAE6", background: "#FFFFFF", fontSize: 15, lineHeight: 1.55, padding: 0 }}>−</button>
                        <span style={{ fontFamily: FONT_MONO, fontWeight: 600, letterSpacing: "0.22em", fontSize: 10.5, minWidth: 20, textAlign: "center" }}>{pending}</span>
                        <button className="focus-ring" onPointerDown={(e) => e.stopPropagation()} onClick={(e) => { e.stopPropagation(); setPending((p) => Math.min(15, p + 1)); }} style={{ width: 26, height: 26, borderRadius: "50%", border: "1px solid #ECEAE6", background: "#FFFFFF", fontSize: 15, lineHeight: 1.55, padding: 0 }}>+</button>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            <div style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 14, marginBottom: 12 }}>
              <button aria-label="Skip" className="focus-ring" onClick={() => commit(false)} style={{ width: 52, height: 52, borderRadius: "50%", border: "1px solid #ECEAE6", background: "#F6F5F3", display: "flex", alignItems: "center", justifyContent: "center" }}>
                <X size={22} color="#8C8880" />
              </button>
              <button aria-label="Undo" className="focus-ring" onClick={undo} disabled={history.length === 0} style={{ width: 40, height: 40, borderRadius: "50%", border: "1px solid #ECEAE6", background: "transparent", display: "flex", alignItems: "center", justifyContent: "center", opacity: history.length === 0 ? 0.35 : 1 }}>
                <RotateCcw size={16} color="#171512" />
              </button>
              <button aria-label="I own this" className="focus-ring" onClick={() => commit(true)} style={{ width: 52, height: 52, borderRadius: "50%", border: "none", background: "#171512", display: "flex", alignItems: "center", justifyContent: "center" }}>
                <Check size={22} color="#F6F5F3" />
              </button>
            </div>

            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
              <span style={{ fontFamily: FONT_MONO, fontWeight: 600, letterSpacing: "0.22em", fontSize: 10.5, color: "#8C8880" }}>{index + 1} / {deck.length} · {ownedTypes} owned</span>
              <button className="focus-ring" onClick={save} style={{ background: "none", border: "1px solid #ECEAE6", borderRadius: 0, padding: "6px 14px", fontSize: 13, color: "#171512" }}>
                Save closet
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

// The saved closet, shown once the user has set one up. The swipe deck is great
// for the initial pass, but afterwards people want to see everything they told
// us they own at a glance and nudge a quantity or drop an item — without
// re-swiping the whole deck. Edits write straight back through onSave so they
// persist immediately. "Add or edit more" reopens the swipe deck for a fuller pass.
function ClosetView({ wardrobe, onSave, onClose, onAddMore, products = CATALOG, onAddPhotos, onRemovePhoto }) {
  const totalPieces = wardrobe.reduce((s, w) => s + (w.qty || 0), 0);
  const setQty = (id, n) => onSave(wardrobe.map((w) => (w.id === id ? { ...w, qty: Math.max(1, n) } : w)));
  const remove = (id) => onSave(wardrobe.filter((w) => w.id !== id));

  // Product linking: attach a real product to an owned piece so the closet
  // shows a photo and a buy link. `linking` holds the id of the piece whose
  // product picker is open. The picker is fed from `products` (the live feed
  // once it exists; the seed catalog as a stand-in for now), filtered to the
  // same category so suggestions stay relevant.
  const [linking, setLinking] = useState(null);
  const attach = (id, product) => { onSave(wardrobe.map((w) => (w.id === id ? { ...w, product } : w))); setLinking(null); };
  const unlink = (id) => onSave(wardrobe.map((w) => { if (w.id !== id) return w; const { product, ...rest } = w; return rest; }));

  const grouped = CLOSET_CATEGORY_ORDER
    .map((cat) => ({ cat, items: wardrobe.filter((w) => w.category === cat) }))
    .filter((g) => g.items.length > 0);

  return (
    <div style={{ position: "fixed", inset: 0, background: "rgba(33,29,24,0.55)", display: "flex", alignItems: "center", justifyContent: "center", zIndex: 50, padding: 20 }} onClick={onClose}>
      <div onClick={(e) => e.stopPropagation()} style={{ background: "#FFFFFF", borderRadius: 0, padding: "20px 22px 22px", width: 440, maxWidth: "100%", maxHeight: "90vh", display: "flex", flexDirection: "column" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 2 }}>
          <div>
            <div style={{ fontFamily: FONT_MONO, fontWeight: 600, fontSize: 10.5, letterSpacing: "0.22em", textTransform: "uppercase", color: "#171512" }}>your closet</div>
            <h2 style={{ fontFamily: FONT_DISPLAY, letterSpacing: "-0.02em", lineHeight: 1.1, fontSize: 22, fontWeight: 700, margin: "28px 0 0" }}>What you own</h2>
          </div>
          <button className="focus-ring" onClick={onClose} style={{ background: "none", border: "none", marginTop: 2 }}><X size={18} /></button>
        </div>
        <p style={{ fontSize: 11.5, color: "#8C8880", margin: "6px 0 14px", lineHeight: 1.5 }}>
          {wardrobe.length} {wardrobe.length === 1 ? "type" : "types"} · {totalPieces} {totalPieces === 1 ? "piece" : "pieces"}. Adjust a count, remove anything that's changed, or link a real product to show a photo and a shoppable link on your closet.
        </p>

        {wardrobe.length === 0 ? (
          <div style={{ border: "1.5px dashed #ECEAE6", borderRadius: 0, padding: "34px 20px", textAlign: "center", color: "#8C8880", fontSize: 13, marginBottom: 14 }}>
            Your closet is empty. Add what you own so trips can tell you what you're missing.
          </div>
        ) : (
          <div style={{ overflowY: "auto", flex: 1, marginBottom: 14 }}>
            {grouped.map((g) => (
              <div key={g.cat} style={{ marginBottom: 14 }}>
                <div style={{ fontFamily: FONT_MONO, fontWeight: 600, fontSize: 10, letterSpacing: "0.14em", textTransform: "uppercase", color: "#171512", marginBottom: 6 }}>{g.cat}</div>
                <div style={{ display: "flex", flexDirection: "column", gap: 7 }}>
                  {g.items.map((w) => {
                    const picks = products.filter((p) => p.category === w.category);
                    return (
                    <div key={w.id} style={{ background: "#F6F5F3", border: "1px solid #ECEAE6", borderRadius: 0, padding: "9px 12px" }}>
                      <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                        <div style={{ width: 34, height: 34, borderRadius: 0, flexShrink: 0, overflow: "hidden" }}>
                          <ProductVisual imageUrl={(w.photos && w.photos[0]) || w.photo || null} color={pieceColor(w)} kind={w.kind} height={34} radius={0} fit="contain" />
                        </div>
                        <div style={{ flex: 1, minWidth: 0, fontSize: 15, fontWeight: 500 }}>{w.label}</div>
                        <div style={{ display: "flex", alignItems: "center", gap: 6, flexShrink: 0 }}>
                          <button aria-label={`Fewer ${w.label}`} className="focus-ring" onClick={() => setQty(w.id, (w.qty || 1) - 1)} disabled={(w.qty || 1) <= 1} style={{ width: 24, height: 24, borderRadius: "50%", border: "1px solid #ECEAE6", background: "#FFFFFF", color: "#171512", fontSize: 15, lineHeight: 1.55, padding: 0, opacity: (w.qty || 1) <= 1 ? 0.4 : 1 }}>−</button>
                          <span style={{ fontFamily: FONT_MONO, fontWeight: 600, letterSpacing: "0.22em", fontSize: 10.5, minWidth: 20, textAlign: "center" }}>{w.qty || 1}</span>
                          <button aria-label={`More ${w.label}`} className="focus-ring" onClick={() => setQty(w.id, (w.qty || 1) + 1)} style={{ width: 24, height: 24, borderRadius: "50%", border: "1px solid #ECEAE6", background: "#FFFFFF", color: "#171512", fontSize: 15, lineHeight: 1.55, padding: 0 }}>+</button>
                        </div>
                        {onAddPhotos && (
                          <span style={{ position: "relative", display: "inline-flex", flexShrink: 0 }}>
                            <PhotoButton piece={w} onAddPhotos={onAddPhotos} inline />
                          </span>
                        )}
                        <button aria-label={`Remove ${w.label}`} className="focus-ring" onClick={() => remove(w.id)} style={{ background: "none", border: "none", color: "#9E3B52", flexShrink: 0, padding: 4, display: "flex" }}><X size={14} /></button>
                      </div>

                      <PhotoStrip piece={w} onRemovePhoto={onRemovePhoto} />

                      {/* Linked product row / link affordance */}
                      {w.product ? (
                        <div style={{ display: "flex", alignItems: "center", gap: 8, marginTop: 8, paddingTop: 8, borderTop: "1px dashed #ECEAE6" }}>
                          <ProductVisual imageUrl={(w.photos && w.photos[0]) || w.photo || w.product.imageUrl} color={w.product.color} kind={w.product.kind || w.kind} height={30} radius={0} fit="contain" />
                          <div style={{ flex: 1, minWidth: 0 }}>
                            <div style={{ fontSize: 13, fontWeight: 500, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{w.product.title}</div>
                            <div style={{ fontSize: 10.5, color: "#8C8880" }}>{w.product.store}{w.product.sourceUrl ? " · earns commission" : " · search link"}</div>
                          </div>
                          <button className="focus-ring" onClick={() => setLinking(linking === w.id ? null : w.id)} style={{ background: "none", border: "1px solid #ECEAE6", borderRadius: 0, padding: "4px 10px", fontSize: 11, color: "#171512", flexShrink: 0 }}>Change</button>
                          <button aria-label="Unlink product" className="focus-ring" onClick={() => unlink(w.id)} style={{ background: "none", border: "none", color: "#8C8880", flexShrink: 0, padding: 4, display: "flex" }}><X size={13} /></button>
                        </div>
                      ) : (
                        <button className="focus-ring" onClick={() => setLinking(linking === w.id ? null : w.id)} style={{ display: "flex", alignItems: "center", gap: 5, marginTop: 7, background: "none", border: "none", color: "#171512", fontSize: 11.5, padding: 0 }}>
                          <Plus size={12} /> Link a product
                        </button>
                      )}

                      {/* Product picker */}
                      {linking === w.id && (
                        <div style={{ marginTop: 8, paddingTop: 8, borderTop: "1px dashed #ECEAE6" }}>
                          {picks.length === 0 ? (
                            <div style={{ fontSize: 11.5, color: "#8C8880" }}>No products for {w.category} yet. They'll appear here once your feed is populated.</div>
                          ) : (
                            <div style={{ display: "flex", gap: 8, overflowX: "auto", paddingBottom: 4 }}>
                              {picks.map((p) => (
                                <button key={p.id} className="focus-ring" onClick={() => attach(w.id, productRefFrom(p))} style={{ flexShrink: 0, width: 84, background: "#FFFFFF", border: "1px solid #ECEAE6", borderRadius: 0, padding: 0, overflow: "hidden", textAlign: "left", cursor: "pointer" }}>
                                  <ProductVisual imageUrl={p.imageUrl} color={p.color} kind={p.kind} height={72} radius={0} fit="contain" />
                                  <div style={{ padding: "5px 6px 6px" }}>
                                    <div style={{ fontSize: 10.5, fontWeight: 500, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{p.title}</div>
                                    <div style={{ fontSize: 9.5, color: "#8C8880" }}>{p.store}</div>
                                  </div>
                                </button>
                              ))}
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        )}

        <div style={{ display: "flex", gap: 10 }}>
          <button className="focus-ring" onClick={onAddMore} style={{ flex: 1, background: "none", border: "1px solid #ECEAE6", borderRadius: 0, padding: "11px 0", fontSize: 13, color: "#171512", display: "flex", alignItems: "center", justifyContent: "center", gap: 6 }}>
            <Plus size={14} /> Add or edit more
          </button>
          <button className="focus-ring" onClick={onClose} style={{ flex: 1, background: "#171512", color: "#FFFFFF", border: "none", borderRadius: 0, padding: "11px 0", fontSize: 13, fontWeight: 500 }}>
            Done
          </button>
        </div>
      </div>
    </div>
  );
}

// Trip persistence. The whole point of signing in is that your trip is still
// there when you come back — dates, countries, stops, what you've packed, and
// your closet. We keep it in one localStorage blob, versioned so the shape can
// change later without choking on stale data. Bumping TRIP_STORE_VERSION
// invalidates old saves cleanly.
const TRIP_STORE_KEY = "fly_trip_v1";
const TRIP_STORE_VERSION = 1;

function loadSavedTrip() {
  try {
    const raw = localStorage.getItem(TRIP_STORE_KEY);
    if (!raw) return null;
    const t = JSON.parse(raw);
    if (!t || typeof t !== "object" || t.v !== TRIP_STORE_VERSION) return null;
    // Today's row definitions, with what the person did to each one: ticked it,
    // chose pieces for it, left it out. See mergeRows.
    t.suggested = mergeRows(t.suggested, STARTER_SUGGESTED, !!t.endDate && t.endDate < localToday());
    t.other = mergeEssentials(t.other, STARTER_OTHER);
    return t;
  } catch { return null; }
}

function clearSavedTrip() {
  try { localStorage.removeItem(TRIP_STORE_KEY); } catch {}
}

// Re-hydrate persisted rows against their canonical code definitions. A saved
// trip or closet only needs to preserve what the *user* changed — whether an
// item is packed, how many they own, any product they linked. Every other field
// (label, category, and especially the newer `kind` the shop picker matches on)
// should come from code, so taxonomy changes reach trips that were saved before
// those fields existed. Without this, a trip saved before `kind` was added keeps
// serving kind-less rows forever, and "Shop → Sun hat" falls back to the whole
// "accessories" category (returning belts and sunglasses). Rows with no
// canonical match — custom items the user added themselves — pass through intact.
function rehydrateById(savedRows, canonical, keepFields) {
  if (!Array.isArray(savedRows)) return canonical;
  const byId = new Map(canonical.map((c) => [c.id, c]));
  return savedRows.map((row) => {
    const base = byId.get(row.id);
    if (!base) return row; // user-added custom item — leave as-is
    const merged = { ...base };
    keepFields.forEach((k) => { if (row[k] !== undefined) merged[k] = row[k]; });
    return merged;
  });
}

// The "everything else" list is code-owned but a superset that grows over time,
// so unlike rehydrateById it UNIONS: every canonical essential always appears
// (a trip saved before the essentials rework still gains them), carrying over
// only the user's packed state, and any custom items they added are kept. The
// four legacy starter ids (o1–o4) are dropped since the grouped catalog now
// supersedes them.
function mergeEssentials(savedRows, canonical) {
  if (!Array.isArray(savedRows)) return canonical;
  const savedById = new Map(savedRows.map((r) => [r.id, r]));
  const base = canonical.map((c) => {
    const s = savedById.get(c.id);
    return s && s.packed !== undefined ? { ...c, packed: s.packed } : c;
  });
  const canonicalIds = new Set(canonical.map((c) => c.id));
  const customs = savedRows.filter((r) => !canonicalIds.has(r.id) && !/^o\d+$/.test(String(r.id)));
  return [...base, ...customs];
}

// What the weather will be like, in words, then each day's high, low and sun,
// cloud or rain, all readable without tapping. Trips too far off for a forecast
// get the words only: last year's days say nothing about this year's.
const DAY_ICON = { sun: ["Sun", Sun, "#A8741A"], cloud: ["Cloud", Cloud, C.soft], rain: ["Rain", CloudRain, "#2F6690"] };
const weekday = (iso) => new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-US", { weekday: "short", timeZone: "UTC" });

function WeatherStrip({ forecast, past, onRetry, onAddCity }) {
  const { loading, failed, unplaced } = forecast;
  const days = forecast.days.filter((d) => !d.typical);
  const usual = typicalByCity(forecast.days);
  const any = forecast.days.length > 0;
  const stops = weatherByCity(days);
  const named = stops.length + usual.length > 1;
  const note = { fontFamily: F.sans, fontSize: 13, lineHeight: 1.45, color: C.soft, margin: "10px 0 0" };
  const link = { background: "none", border: "none", padding: "8px 0", fontFamily: F.sans, fontSize: 13, fontWeight: 600, color: C.ink, textDecoration: "underline" };
  const head = (u) => <div style={{ fontFamily: F.disp, fontSize: 18, fontWeight: 700, lineHeight: 1.25 }}>{named ? `${u.city}: ${u.feel}` : sentence(u.feel)}</div>;
  const line = { fontSize: 14, lineHeight: 1.5, color: C.ink, marginTop: 2 };
  return (
    <section aria-label="Weather for this trip" style={{ background: C.wash, borderRadius: 18, padding: "14px 14px 12px", marginTop: 14 }}>
      {stops.length > 0 && (
        <div style={{ fontFamily: F.sans }}>
          <div style={{ fontSize: 13, color: C.soft }}>{past ? "The weather you had" : "Forecast"}</div>
          {stops.map((u) => (
            <div key={u.city} style={{ marginTop: 6, marginBottom: 14 }}>
              {head(u)}
              <div style={line}>
                {past ? "It reached" : "Up to"} {u.max}° by day and {past ? "fell to" : "down to"} {u.min}° at night. {u.rainDays > 0 ? `Rain ${past ? "" : "likely "}on ${plural(u.rainDays, "day")}.` : past ? "No rain." : "No rain expected."}
              </div>
              {/* Seven across, so a longer stay reads like a calendar and no day
                  is hidden off the side. */}
              <ul aria-label={`Day by day in ${u.city}`} style={{ listStyle: "none", margin: "12px 0 0", padding: 0, display: "grid", gridTemplateColumns: "repeat(7, minmax(0, 1fr))", rowGap: 14 }}>
                {days.filter((d) => d.city === u.city).map((d) => {
                  const [name, Icon, tone] = DAY_ICON[d.icon] || DAY_ICON.cloud;
                  return (
                    <li key={d.date} style={{ textAlign: "center", fontSize: 14, lineHeight: 1.35 }}>
                      <div style={{ fontSize: 12, color: C.soft }}>{weekday(d.date)}</div>
                      <div role="img" aria-label={name} style={{ display: "grid", placeItems: "center", height: 28 }}><Icon size={20} color={tone} aria-hidden="true" /></div>
                      <div style={{ fontWeight: 600 }}>{d.hi}°</div>
                      <div style={{ color: C.soft }}>{d.lo}°</div>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </div>
      )}
      {usual.length > 0 && (
        <div style={{ fontFamily: F.sans }}>
          <div style={{ fontSize: 13, color: C.soft }}>{past ? "Usual weather then" : "What to expect"}</div>
          {usual.map((u) => (
            <div key={u.city} style={{ marginTop: 8 }}>
              {head(u)}
              <div style={line}>
                Around {u.hi}° by day and {u.lo}° at night. {u.rainDays > 0 ? `Rain on about ${u.rainDays} of ${plural(u.days, "day")}.` : "Little or no rain."}
              </div>
              {u.min <= u.lo - 3 && <div style={{ fontSize: 13, lineHeight: 1.5, color: C.soft }}>Coldest nights near {u.min}°.</div>}
            </div>
          ))}
          <p style={{ ...note, margin: "8px 0 0" }}>{past ? "This trip is too long ago for FLY to know the exact weather." : "Based on past weather for these dates. Your daily forecast appears closer to the trip."}</p>
        </div>
      )}
      {loading && <p role="status" style={{ ...note, marginTop: any ? 8 : 0 }}>Checking the forecast…</p>}
      {failed.length > 0 && (
        <p role="status" style={{ ...note, marginTop: any ? 8 : 0 }}>
          Couldn't load the weather for {failed.join(", ")}. <button type="button" className="focus-ring" onClick={onRetry} style={link}>Try again</button>
        </p>
      )}
      {unplaced.length > 0 && (
        <p style={{ ...note, marginTop: any ? 8 : 0 }}>
          Add a city in {unplaced.join(", ")} to see the weather. <button type="button" className="focus-ring" onClick={onAddCity} style={link}>Add a city</button>
        </p>
      )}
    </section>
  );
}

// The tick on every packing row. The circle is small; the tap area isn't.
function PackTick({ on, label, onToggle }) {
  return (
    <button type="button" className="checkbox focus-ring" role="checkbox" aria-checked={on} aria-label={`${label}, packed`} onClick={onToggle}
      style={{ width: 44, height: 44, marginLeft: -10, flexShrink: 0, display: "grid", placeItems: "center", background: "none", border: "none", padding: 0 }}>
      <span style={{ width: 25, height: 25, borderRadius: "50%", border: `1.5px solid ${on ? C.ink : C.muted}`, background: on ? C.ink : "transparent", display: "grid", placeItems: "center" }}>
        {on && <Check size={14} color={C.canvas} />}
      </span>
    </button>
  );
}

const ROW_ACTION = { flexShrink: 0, minHeight: 40, padding: "0 13px", border: `1px solid ${C.line}`, borderRadius: 11, background: C.canvas, color: C.ink, fontFamily: F.sans, fontSize: 13, fontWeight: 600, whiteSpace: "nowrap", textDecoration: "none", display: "inline-flex", alignItems: "center" };
const sentence = (text) => (text ? text[0].toUpperCase() + text.slice(1) : "");

function DnuButton({ on, onClick }) {
  return (
    <button type="button" className="focus-ring" aria-pressed={on} onClick={onClick}
      style={{ ...ROW_ACTION, background: on ? C.accent : C.canvas, borderColor: on ? C.accent : C.line, color: on ? C.canvas : C.ink }}>
      Didn't use
    </button>
  );
}

// One clothing row. The tick packs it, the row itself opens everything about it,
// and the button only appears when there's something to settle: a question FLY
// can't answer, or a real gap.
function PackRow({ item, rec, own, pieces, packed, onTick, onOpen, onFind }) {
  const { need, have, missing, unsure } = own;
  const one = need === 1 && !PAIR_KINDS.includes(own.question.type.kind);
  const status = pieces.length > 0 ? `${Math.min(pieces.length, need)} of ${need} picked from your closet`
    : !packed && have > 0 && have < need ? `You have ${unsure ? "at least " : ""}${have}` : "";
  return (
    <div className="item-row" style={{ display: "flex", alignItems: "center", gap: 10, padding: "9px 0", borderTop: `1px solid ${C.line}` }}>
      <PackTick on={packed} label={item.label} onToggle={onTick} />
      <button type="button" className="focus-ring" onClick={onOpen} aria-label={`${item.label}, details`}
        style={{ flex: 1, minWidth: 0, minHeight: 48, display: "flex", alignItems: "center", gap: 10, background: "none", border: "none", padding: 0, textAlign: "left", color: C.ink }}>
        <span style={{ width: 40, height: 48, borderRadius: 10, overflow: "hidden", flexShrink: 0, background: C.wash, display: "grid", placeItems: "center", padding: 4, opacity: packed ? 0.45 : 1 }}>
          <ProductVisual kind={item.kind} color={C.line} height="100%" radius={0} fit="contain" />
        </span>
        <span style={{ flex: 1, minWidth: 0, fontFamily: F.sans }}>
          <span style={{ display: "block", fontSize: 15, fontWeight: 600, lineHeight: 1.3, color: packed ? C.soft : C.ink, textDecoration: packed ? "line-through" : "none" }}>
            {item.label}{need > 1 && <span style={{ color: C.soft, fontWeight: 500 }}> ×{need}</span>}
          </span>
          <span style={{ display: "block", fontSize: 12.5, lineHeight: 1.35, color: C.soft, marginTop: 1 }}>{sentence(rec.reason)}</span>
          {status && <span style={{ display: "block", fontSize: 12.5, lineHeight: 1.35, color: C.ink, marginTop: 1 }}>{status}</span>}
          {pieces.length > 0 && (
            <span style={{ display: "flex", gap: 4, marginTop: 5 }}>
              {pieces.slice(0, 5).map((g) => (
                <span key={g.id} style={{ width: 26, height: 32, borderRadius: 6, overflow: "hidden", background: g.colour || C.wash }}>
                  {g.photo && <GarmentPhoto photo={g.photo} alt="" style={{ width: "100%", height: "100%", objectFit: "cover", display: "block" }} />}
                </span>
              ))}
            </span>
          )}
        </span>
      </button>
      {packed ? null
        : unsure ? <button type="button" className="focus-ring" onClick={onOpen} style={ROW_ACTION}>{have > 0 ? `Got ${need - have} more?` : one ? "Got one?" : "Got these?"}</button>
        : missing > 0 ? <button type="button" className="focus-ring" onClick={onFind} style={ROW_ACTION}>Find {need === 1 ? (one ? "one" : "a pair") : missing}</button>
        : null}
    </div>
  );
}

// Everything about one row, in one place: whether you have it, which pieces
// you're taking, where to find what's missing, and leaving it out.
function ItemSheet({ item, rec, own, options, matches, shopping, onShop, onAnswer, onTripCount, onPiece, onLeaveOut, onBrowse, onClose }) {
  const [counting, setCounting] = useState(false);
  const { need, have, missing, question } = own;
  // Photos of the real thing outrank a remembered count, so with those the
  // answer is about this trip and lives on the row.
  const byTrip = question.status === "photos";
  const q = !byTrip ? question : {
    ...question, need, label: item.label, also: [], have: item.haveQty ?? 0,
    status: item.haveQty == null ? (question.fromPhotos >= need ? "yes" : "ask") : item.haveQty >= need ? "yes" : "short",
  };
  const answer = (a) => {
    if (!a.short) setCounting(false);
    // A trip-only Yes has to survive the trip getting longer.
    if (byTrip) onTripCount(a.short ? a.qty : 99);
    else onAnswer([a]);
  };
  const chosen = item.pieces || [];
  const head = { fontFamily: F.disp, fontSize: 17, fontWeight: 600, letterSpacing: "-0.01em", margin: "26px 0 10px" };
  const quiet = { minHeight: 44, background: "none", border: "none", padding: 0, fontFamily: F.sans, fontSize: 14, fontWeight: 600, color: C.ink, textDecoration: "underline", display: "block" };
  return (
    <StepSheet title={item.label} onClose={onClose} footer={<button type="button" className="focus-ring" onClick={onClose} style={STEP_BUTTON}>Done</button>}>
      <p style={{ fontFamily: F.sans, fontSize: 15, lineHeight: 1.5, color: C.soft, margin: "8px 0 0" }}>
        {sentence(rec.reason)}.{need > 1 ? ` This trip needs about ${need}.` : ""}
      </p>

      <div style={{ background: C.wash, borderRadius: 16, padding: 14, marginTop: 16 }}>
        {byTrip && <div style={{ fontFamily: F.sans, fontSize: 13, color: C.soft, marginBottom: 8 }}>{question.fromPhotos} in your closet photos</div>}
        <OwnedQuestion bare q={q} counting={counting} onCount={() => setCounting(true)} onAnswer={answer} />
      </div>

      {options.length > 0 && (
        <>
          <h3 style={head}>Pick what you're taking</h3>
          <p style={{ fontFamily: F.sans, fontSize: 13, color: C.soft, margin: "-4px 0 10px" }}>{chosen.length} of {need} picked</p>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(92px, 1fr))", gap: 8 }}>
            {options.map((g) => {
              const on = chosen.includes(g.id);
              return (
                <button key={g.id} type="button" className="focus-ring" aria-pressed={on} aria-label={g.name || item.label} onClick={() => onPiece(g.id)}
                  style={{ position: "relative", aspectRatio: "4 / 5", padding: 0, border: `2px solid ${on ? C.ink : C.line}`, borderRadius: 12, overflow: "hidden", background: g.colour || C.wash }}>
                  {g.photo && <GarmentPhoto photo={g.photo} alt="" style={{ width: "100%", height: "100%", objectFit: "cover", display: "block" }} />}
                  {on && <span style={{ position: "absolute", top: 6, right: 6, width: 22, height: 22, borderRadius: "50%", background: C.ink, display: "grid", placeItems: "center" }}><Check size={13} color={C.canvas} /></span>}
                </button>
              );
            })}
          </div>
        </>
      )}

      {missing > 0 || shopping ? (
        <>
          <h3 style={head}>{missing > 0 ? (have > 0 ? `Find ${missing} more` : missing > 1 ? `Find ${missing}` : "Find one") : "Pieces to look at"}</h3>
          <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
            {matches.map(({ item: m, factors }, i) => <MatchCard key={m.id} item={m} factors={factors} index={i} />)}
          </div>
          <a className="focus-ring" href={buyLinkFor({ title: `womens ${item.search || item.label}` }).url} target="_blank" rel="sponsored noopener noreferrer"
            style={{ ...ROW_ACTION, width: "100%", minHeight: 48, justifyContent: "center", gap: 6, marginTop: 12 }}>
            Search Amazon <ExternalLink size={14} />
          </a>
          {matches.length > 0 && onBrowse && <button type="button" className="focus-ring" onClick={onBrowse} style={{ ...quiet, marginTop: 6 }}>Browse more in the Feed</button>}
          <p style={{ fontFamily: F.sans, fontSize: 12, lineHeight: 1.5, color: C.soft, margin: "10px 0 0" }}>{AFFILIATE_DISCLOSURE}</p>
        </>
      ) : (
        <button type="button" className="focus-ring" onClick={onShop} style={{ ...quiet, marginTop: 18 }}>See pieces to shop</button>
      )}
      <button type="button" className="focus-ring" onClick={onLeaveOut} style={{ ...quiet, color: C.soft, marginTop: 8 }}>Leave this off the list</button>
    </StepSheet>
  );
}

/* ---------------------------------------------------
   WHAT YOU TOOK
   After a trip the list stops being advice and becomes a record. TookList shows
   only what went in the bag, with one thing to say about each: whether it got
   used. TookSheet is where someone says what they took, both for a trip they
   planned here and for one they're adding afterwards.
--------------------------------------------------- */
const Thumb = ({ kind, photo, colour, faded }) => (
  <span aria-hidden="true" style={{ width: 40, height: 48, borderRadius: 10, overflow: "hidden", flexShrink: 0, background: (photo && colour) || C.wash, display: "grid", placeItems: "center", padding: photo ? 0 : 4, opacity: faded ? 0.45 : 1 }}>
    {photo ? <GarmentPhoto photo={photo} alt="" style={{ width: "100%", height: "100%", objectFit: "cover", display: "block" }} />
      : kind ? <ProductVisual kind={kind} color={C.line} height="100%" radius={0} fit="contain" /> : <Luggage size={18} color={C.soft} />}
  </span>
);

// groups: [{ label, items: [{ id, label, kind, qty, photos, colour, unused }] }]
function TookList({ groups, onUnused, onEdit }) {
  const n = groups.reduce((sum, g) => sum + g.items.length, 0);
  const few = n < 5;
  const small = { fontFamily: F.sans, fontSize: 13.5, lineHeight: 1.5, color: C.soft };
  return (
    <section aria-label="What you took" style={{ marginBottom: 28 }}>
      <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
        <h2 style={{ flex: 1, fontFamily: F.disp, fontSize: 21, fontWeight: 700, letterSpacing: "-0.02em", margin: 0 }}>What you took{n > 0 && <span style={{ color: C.soft, fontWeight: 500 }}> {n}</span>}</h2>
        {!few && <button type="button" className="focus-ring" onClick={onEdit} style={ROW_ACTION}>Add or change</button>}
      </div>
      {few && (
        <div style={{ background: C.wash, borderRadius: 16, padding: 16, marginTop: 12 }}>
          <p style={{ ...small, fontSize: 14.5, color: C.ink, margin: "0 0 12px" }}>
            {n === 0 ? "Nothing is ticked for this trip. Add what you really took, and it's ready to keep or share."
              : `Only ${plural(n, "item")} ${n === 1 ? "is" : "are"} ticked for this trip. Took more? Add the rest so your list is right.`}
          </p>
          <button type="button" className="focus-ring" onClick={onEdit} style={STEP_BUTTON}>Add what you took</button>
        </div>
      )}
      {n > 0 && <p style={{ ...small, margin: "10px 0 0" }}>Tap "Didn't use" on anything that never came out of the bag.</p>}
      {groups.map((g) => g.items.length > 0 && (
        <div key={g.label}>
          <h3 style={{ fontFamily: F.disp, fontSize: 17, fontWeight: 600, letterSpacing: "-0.01em", margin: "22px 0 6px" }}>{g.label}</h3>
          {g.items.map((i) => (
            <div key={i.id} className="item-row" style={{ display: "flex", alignItems: "center", gap: 12, padding: "9px 0", borderTop: `1px solid ${C.line}`, fontFamily: F.sans }}>
              <Thumb kind={i.kind} photo={i.photos?.[0]} colour={i.colour} faded={i.unused} />
              <span style={{ flex: 1, minWidth: 0, fontSize: 15, fontWeight: 600, lineHeight: 1.3, color: i.unused ? C.soft : C.ink, overflowWrap: "anywhere" }}>
                {i.label}{i.qty > 1 && <span style={{ color: C.soft, fontWeight: 500 }}> ×{i.qty}</span>}
                {i.photos?.length > 1 && (
                  <span style={{ display: "flex", gap: 4, marginTop: 5 }}>
                    {i.photos.slice(1, 6).map((p, k) => <span key={k} style={{ width: 26, height: 32, borderRadius: 6, overflow: "hidden", background: C.wash }}><GarmentPhoto photo={p} alt="" style={{ width: "100%", height: "100%", objectFit: "cover", display: "block" }} /></span>)}
                  </span>
                )}
              </span>
              <DnuButton on={i.unused} onClick={() => onUnused(i.id)} />
            </div>
          ))}
        </div>
      ))}
    </section>
  );
}

const PHOTOS_FIRST = 8;
// `rows` is this trip's list; `qtyOf` says how many of each were taken, 0 for none.
function TookSheet({ rows, qtyOf, onQty, garments = [], takenPieces, onPiece, count, waiting, onBack, onDone, onClose }) {
  const [text, setText] = useState("");
  const [allPhotos, setAllPhotos] = useState(false);
  const q = text.trim().toLowerCase();
  const named = (label) => q.split(/\s+/).every((w) => label.toLowerCase().split(/[^a-z0-9]+/).some((x) => x.startsWith(w) || (w.length > 3 && w.endsWith("s") && x.startsWith(w.slice(0, -1)))));
  const typeName = (g) => GARMENT_TYPES.find((t) => t.kind === g.kind)?.label || "";
  const pieces = q ? garments.filter((g) => named(`${g.name || ""} ${typeName(g)}`)) : garments;
  const shownPieces = allPhotos || q ? pieces : pieces.slice(0, PHOTOS_FIRST);
  const listed = q ? rows.filter((r) => named(r.label)) : rows;
  // The search reaches every type FLY knows, not only what it would have suggested.
  const more = q ? searchTypes(text).filter((t) => !listed.some((r) => r.kind === t.kind)).map(takenRow) : [];
  const head = { ...STEP_LABEL, margin: "24px 0 8px" };
  const step = { width: 40, height: 40, borderRadius: "50%", border: `1px solid ${C.line}`, background: C.canvas, color: C.ink, fontSize: 17, lineHeight: 1, padding: 0 };
  const line = (r) => {
    const n = qtyOf(r), fromPhotos = (r.pieces || []).length;
    return (
      <li key={r.id} style={{ display: "flex", alignItems: "center", gap: 8, borderTop: `1px solid ${C.line}` }}>
        <button type="button" role="checkbox" aria-checked={n > 0} className="focus-ring" onClick={() => onQty(r, n > 0 ? 0 : 1)}
          style={{ flex: 1, minWidth: 0, minHeight: 60, display: "flex", alignItems: "center", gap: 12, background: "none", border: "none", padding: "6px 0", textAlign: "left", color: C.ink, fontFamily: F.sans, fontSize: 15, fontWeight: 600, lineHeight: 1.3 }}>
          <span aria-hidden="true" style={{ width: 25, height: 25, flexShrink: 0, borderRadius: "50%", border: `1.5px solid ${n > 0 ? C.ink : C.muted}`, background: n > 0 ? C.ink : "transparent", display: "grid", placeItems: "center" }}>{n > 0 && <Check size={14} color={C.canvas} />}</span>
          <Thumb kind={r.kind} />
          <span style={{ minWidth: 0, overflowWrap: "anywhere" }}>{r.label}</span>
        </button>
        {n > 0 && (
          <span style={{ display: "flex", alignItems: "center", gap: 2, flexShrink: 0 }}>
            <button type="button" className="focus-ring" aria-label={`One fewer: ${r.label}`} disabled={n <= Math.max(1, fromPhotos)} onClick={() => onQty(r, n - 1)} style={{ ...step, opacity: n <= Math.max(1, fromPhotos) ? 0.35 : 1 }}>−</button>
            <span aria-live="polite" style={{ minWidth: 26, textAlign: "center", fontFamily: F.sans, fontSize: 15, fontWeight: 600 }}>{n}</span>
            <button type="button" className="focus-ring" aria-label={`One more: ${r.label}`} disabled={n >= 30} onClick={() => onQty(r, n + 1)} style={step}>+</button>
          </span>
        )}
      </li>
    );
  };
  const list = { listStyle: "none", margin: 0, padding: 0 };
  return (
    <StepSheet title="What did you take?" step={onBack ? 2 : null} onBack={onBack} onClose={onClose} footer={
      <button type="button" className="focus-ring" onClick={onDone} style={STEP_BUTTON}>{count > 0 ? `Done, ${plural(count, "item")}` : "Done"}</button>
    }>
      <p style={{ fontFamily: F.sans, fontSize: 15, lineHeight: 1.5, color: C.soft, margin: "8px 0 14px" }}>Tick everything that went in the bag. You can say what you didn't use next.</p>
      <input type="search" className="focus-ring" value={text} onChange={(e) => setText(e.target.value)} aria-label="Search clothes, shoes and bags" placeholder="Search, like denim jacket"
        style={{ width: "100%", height: 50, border: `1px solid ${C.line}`, borderRadius: 14, padding: "0 16px", fontSize: 16, color: C.ink, background: C.canvas }} />

      {shownPieces.length > 0 && (
        <section>
          <h3 style={head}>From your closet</h3>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(76px, 1fr))", gap: 8 }}>
            {shownPieces.map((g) => {
              const on = takenPieces.has(g.id);
              return (
                <button key={g.id} type="button" className="focus-ring" aria-pressed={on} aria-label={g.name || typeName(g) || "Piece"} onClick={() => onPiece(g)}
                  style={{ position: "relative", aspectRatio: "4 / 5", padding: 0, border: `2px solid ${on ? C.ink : C.line}`, borderRadius: 12, overflow: "hidden", background: g.colour || C.wash }}>
                  {g.photo ? <GarmentPhoto photo={g.photo} alt="" style={{ width: "100%", height: "100%", objectFit: "cover", display: "block" }} />
                    : <span style={{ display: "block", background: C.canvas, color: C.ink, fontFamily: F.sans, fontSize: 12, lineHeight: 1.3, padding: 6, overflowWrap: "anywhere" }}>{g.name || typeName(g) || "Piece"}</span>}
                  {on && <span style={{ position: "absolute", top: 6, right: 6, width: 22, height: 22, borderRadius: "50%", background: C.ink, display: "grid", placeItems: "center" }}><Check size={13} color={C.canvas} /></span>}
                </button>
              );
            })}
          </div>
          {shownPieces.length < pieces.length && <button type="button" className="focus-ring" onClick={() => setAllPhotos(true)} style={{ ...ROW_ACTION, marginTop: 10 }}>Show all {pieces.length}</button>}
        </section>
      )}

      {listed.length > 0 && (
        <section>
          <h3 style={head}>{q ? "On this trip's list" : garments.length > 0 ? "Everything else you might have taken" : "Ideas for this trip"}</h3>
          <ul style={list}>{listed.map(line)}</ul>
        </section>
      )}
      {!q && waiting && <p role="status" style={{ fontFamily: F.sans, fontSize: 13.5, color: C.soft, margin: "12px 0 0" }}>Checking the weather for more ideas…</p>}
      {more.length > 0 && (
        <section>
          <h3 style={head}>{listed.length > 0 ? "More types" : "Types"}</h3>
          <ul style={list}>{more.map(line)}</ul>
        </section>
      )}
      {q && pieces.length + listed.length + more.length === 0 && (
        <p role="status" style={{ fontFamily: F.sans, fontSize: 14, lineHeight: 1.5, color: C.soft, margin: "18px 0 0" }}>Nothing matches "{text.trim()}". Try a simpler word, like top, dress or boots.</p>
      )}
    </StepSheet>
  );
}

/* ---------------------------------------------------
   SHARING A TRIP
   SharedTrip draws the trimmed copy and nothing else. The share screen shows it
   as the preview and the public page shows it for real, so what someone checks
   before sharing is what their friends get. Only the public page passes
   `onItem`, which makes each item open its shopping view.
--------------------------------------------------- */
const monthName = (month) => {
  const [y, m] = String(month || "").split("-").map(Number);
  return y && m ? new Date(Date.UTC(y, m - 1, 1)).toLocaleDateString("en-US", { month: "long", year: "numeric", timeZone: "UTC" }) : "";
};
const shareUrl = (token) => `${window.location.origin}/t/${token}`;

function SharedTrip({ trip, onItem }) {
  const Row = onItem ? "button" : "div";
  const items = trip.items || [], weather = trip.weather || [], places = trip.places || [];
  const plans = OCCASIONS.filter((o) => (trip.plans || []).includes(o.id)).map((o) => o.label);
  const groups = [...new Set(items.map((i) => i.group))];
  const unused = items.filter((i) => i.unused).length;
  const when = trip.start && trip.end ? `${prettyDate(trip.start)} to ${prettyDate(trip.end)}` : monthName(trip.month);
  const small = { fontFamily: F.sans, fontSize: 13.5, lineHeight: 1.5, color: C.soft };
  const over = plannedTripIsOver(trip); // shared before leaving, and never updated
  const by = trip.name ? (trip.past ? `Packed by ${trip.name}` : `${trip.name}'s packing ${over ? "plan" : "list"}`) : trip.past ? "What I packed" : over ? "What I planned to pack" : "What I'm packing";
  return (
    <article>
      <p style={{ ...small, margin: 0 }}>{by}</p>
      <h1 style={{ fontFamily: F.disp, fontWeight: 700, fontSize: 30, lineHeight: 1.08, letterSpacing: "-0.02em", margin: "2px 0 6px", overflowWrap: "anywhere" }}>{trip.title}</h1>
      <p style={{ ...small, fontSize: 15, margin: 0 }}>{[when, trip.nights ? plural(trip.nights, "night") : ""].filter(Boolean).join(", ")}</p>
      {places.length > 1 && <p style={{ ...small, margin: "4px 0 0" }}>{places.map((p) => p.split(",")[0]).join(", ")}</p>}
      {plans.length > 0 && <p style={{ ...small, margin: "4px 0 0" }}>{sentence(plans.join(", ").toLowerCase())}</p>}

      {weather.length > 0 && (
        <section aria-label="Weather" style={{ background: C.wash, borderRadius: 18, padding: "14px 16px", marginTop: 16, display: "grid", gap: 10 }}>
          {weather.map((w, i) => (
            <div key={i}>
              <div style={{ fontFamily: F.disp, fontSize: 17, fontWeight: 700, lineHeight: 1.25 }}>{weather.length > 1 ? `${w.city}: ${feelOf(w.hi, w.lo)}` : sentence(feelOf(w.hi, w.lo))}</div>
              <div style={{ fontFamily: F.sans, fontSize: 14, lineHeight: 1.5, marginTop: 2 }}>
                Around {w.hi}° by day and {w.lo}° at night. {w.rainDays > 0 ? `Rain on ${w.typical ? "about " : ""}${w.rainDays} of ${plural(w.days, "day")}.` : "Little or no rain."}
              </div>
            </div>
          ))}
          {weather.some((w) => w.typical) && <div style={{ ...small, fontSize: 13 }}>Usual weather for these dates.</div>}
        </section>
      )}

      {unused > 0 && <p style={{ fontFamily: F.sans, fontSize: 14, lineHeight: 1.5, margin: "16px 0 0" }}><b>{plural(unused, "item")}</b> never came out of the bag.</p>}
      {groups.map((g) => (
        <section key={g || "list"}>
          <h2 style={{ fontFamily: F.disp, fontSize: 17, fontWeight: 600, letterSpacing: "-0.01em", margin: "22px 0 6px" }}>{g || "Packing list"}</h2>
          <ul style={{ listStyle: "none", margin: 0, padding: 0 }}>
            {items.filter((i) => i.group === g).map((i, n) => (
              <li key={n} style={{ borderTop: `1px solid ${C.line}` }}>
                <Row {...(onItem ? { type: "button", className: "focus-ring", onClick: (e) => onItem(i, e.currentTarget) } : {})}
                  style={{ display: "flex", alignItems: "center", gap: 12, width: "100%", padding: "8px 0", border: 0, background: "none", color: C.ink, textAlign: "left", fontFamily: F.sans }}>
                <span aria-hidden="true" style={{ width: 40, height: 48, borderRadius: 10, overflow: "hidden", flexShrink: 0, background: C.wash, display: "grid", placeItems: "center", padding: 4, opacity: i.unused ? 0.45 : 1 }}>
                  {i.kind ? <ProductVisual kind={i.kind} color={C.line} height="100%" radius={0} fit="contain" /> : <Luggage size={18} color={C.soft} />}
                </span>
                <span style={{ flex: 1, minWidth: 0 }}>
                  <span style={{ display: "block", fontSize: 15, fontWeight: 600, lineHeight: 1.3, overflowWrap: "anywhere" }}>{i.label}{i.qty > 1 && <span style={{ color: C.soft, fontWeight: 500 }}> ×{i.qty}</span>}</span>
                  {i.unused && <span style={{ display: "block", fontSize: 12.5, color: C.soft, marginTop: 1 }}>Didn't use it</span>}
                </span>
                {onItem && <span style={ROW_ACTION}>Find similar</span>}
                </Row>
              </li>
            ))}
          </ul>
        </section>
      ))}
      {items.length === 0 && <p style={{ ...small, margin: "18px 0 0" }}>Nothing on this list yet.</p>}
    </article>
  );
}

// Shown beside the links it's about, not only at the foot of the page.
const SHARED_DISCLOSURE = "These are paid links: FLY may earn a commission if you buy, at no extra cost to you. As an Amazon Associate, FLY earns from qualifying purchases. The person who shared this list earns nothing.";
const SEARCH_COLOURS = ["Black", "White", "Beige", "Brown", "Blue", "Green", "Red", "Pink"];

// One item from a shared list: similar pieces to shop.
function SharedItem({ item, products = [], onClose }) {
  const [colour, setColour] = useState("");
  const similar = similarProducts(item, products);
  const words = searchWords(item, colour);
  const clicked = (store) => fly("outbound", { store, tracked: true, kind: item.kind || "gear", from: "shared" });
  const note = { fontFamily: F.sans, fontSize: 13, lineHeight: 1.5, color: C.soft };
  return (
    <StepSheet title={item.label} onClose={onClose} footer={
      <>
        <a className="focus-ring" href={buyLinkFor({ title: searchTitle(item, colour) }).url} target="_blank" rel="sponsored noopener noreferrer" onClick={() => clicked("Amazon")}
          style={{ ...STEP_BUTTON, display: "flex", alignItems: "center", justifyContent: "center", gap: 8, padding: "10px 14px", textAlign: "center", lineHeight: 1.3, textDecoration: "none" }}>
          <span>Search Amazon for {words}</span> <ExternalLink size={15} aria-hidden="true" style={{ flexShrink: 0 }} />
        </a>
        <p style={{ ...note, fontSize: 12, margin: "10px 0 0" }}>{SHARED_DISCLOSURE}</p>
      </>
    }>
      <div style={{ display: "flex", alignItems: "center", gap: 14, marginTop: 16 }}>
        <span aria-hidden="true" style={{ width: 88, height: 106, flexShrink: 0, borderRadius: 14, overflow: "hidden", background: C.wash, display: "grid", placeItems: "center", padding: 8 }}>
          {item.kind ? <ProductVisual kind={item.kind} color={C.line} height="100%" radius={0} fit="contain" /> : <Luggage size={28} color={C.soft} />}
        </span>
        <div style={{ ...note, fontSize: 14 }}>
          {item.qty > 1 && <div style={{ color: C.ink, fontWeight: 600 }}>{item.qty} on this list</div>}
          {item.unused && <div style={{ color: C.ink, fontWeight: 600 }}>Packed, but not used on this trip</div>}
          {item.kind && <div>The picture shows the type of item, not the exact piece.</div>}
        </div>
      </div>

      {similar.length > 0 && (
        <section>
          <h3 style={STEP_LABEL}>Similar pieces</h3>
          <ul style={{ listStyle: "none", margin: 0, padding: 0, display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(140px, 1fr))", gap: "18px 12px" }}>
            {similar.map((p) => (
              <li key={p.id}>
                <a className="focus-ring" href={buyLinkFor(p).url} target="_blank" rel="sponsored noopener noreferrer" onClick={() => clicked(p.store || "unknown")} style={{ display: "block", color: C.ink, textDecoration: "none", fontFamily: F.sans }}>
                  <span aria-hidden="true" style={{ display: "block", background: C.wash, borderRadius: 14, overflow: "hidden", padding: 8 }}>
                    <ProductVisual imageUrl={p.imageUrl} imageFallback={p.imageFallback} color={p.color} height={150} radius={0} fit="contain" />
                  </span>
                  <span style={{ display: "block", fontSize: 14, fontWeight: 600, lineHeight: 1.35, marginTop: 8 }}>{p.title}</span>
                  <span style={{ display: "block", fontSize: 13, color: C.soft, marginTop: 2 }}>{[hasRealPrice(p) && p.price ? `$${p.price}` : "", p.store].filter(Boolean).join(" · ")}</span>
                </a>
              </li>
            ))}
          </ul>
        </section>
      )}

      {item.kind && (
        <section>
          <h3 id="search-colour" style={STEP_LABEL}>{similar.length > 0 ? "Or search in a colour" : "Search in a colour, if you like"}</h3>
          <div role="group" aria-labelledby="search-colour" style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
            {SEARCH_COLOURS.map((c) => {
              const on = c === colour;
              return (
                <button key={c} type="button" className="focus-ring" aria-pressed={on} onClick={() => setColour(on ? "" : c)}
                  style={{ ...ROW_ACTION, minHeight: 44, background: on ? C.ink : C.canvas, color: on ? C.canvas : C.ink, borderColor: on ? C.ink : C.line }}>{c}</button>
              );
            })}
          </div>
        </section>
      )}
    </StepSheet>
  );
}

// One on/off choice, with the reason it's off.
function ShareChoice({ on, label, note, onToggle }) {
  return (
    <button type="button" role="switch" aria-checked={on} className="focus-ring" onClick={onToggle}
      style={{ width: "100%", minHeight: 60, display: "flex", alignItems: "center", gap: 12, padding: "10px 0", background: "none", border: "none", borderTop: `1px solid ${C.line}`, textAlign: "left", color: C.ink, fontFamily: F.sans }}>
      <span style={{ flex: 1, minWidth: 0 }}>
        <span style={{ display: "block", fontSize: 15, fontWeight: 600 }}>{label}</span>
        <span style={{ display: "block", fontSize: 13, lineHeight: 1.4, color: C.soft, marginTop: 1 }}>{note}</span>
      </span>
      <span aria-hidden="true" style={{ width: 46, height: 28, flexShrink: 0, borderRadius: 14, padding: 3, background: on ? C.ink : "#B9B4AB" }}>
        <span style={{ display: "block", width: 22, height: 22, borderRadius: "50%", background: C.canvas, transform: on ? "translateX(18px)" : "none", transition: "transform .15s" }} />
      </span>
    </button>
  );
}

// Copying can be blocked, so callers show the address as text too.
function CopyLink({ token, style }) {
  const [state, setState] = useState("");
  const copy = async () => {
    try { await navigator.clipboard.writeText(shareUrl(token)); setState("Copied"); } catch { setState("Couldn't copy"); }
    setTimeout(() => setState(""), 2000);
  };
  return <button type="button" className="focus-ring" onClick={copy} style={style}><span aria-live="polite">{state || "Copy link"}</span></button>;
}

/* share: the live link ({ token, payload }) or null. build(choices) gives the
   copy. Nothing is public until "Create link", and nothing about a live link
   changes until "Update link". */
function ShareSheet({ share, build, waiting, signedIn, defaultName = "", onSave, onOff, onSignIn, onCopyText, onAddTaken, onClose }) {
  const [dates, setDates] = useState(!!share?.payload.start);
  const [named, setNamed] = useState(!!share?.payload.name);
  const [name, setName] = useState(share?.payload.name || defaultName);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const copy = build({ dates, name: named ? name : "" });
  const empty = !!onAddTaken && copy.items.length === 0; // a finished trip with nothing ticked
  const stale = share && !waiting && !sameCopy(share.payload, copy);
  const run = async (work, message) => {
    setBusy(true); setError("");
    try { await work(); } catch (err) { console.warn("[FLY] share failed", err); setError(message); }
    setBusy(false);
  };
  const save = () => run(() => onSave(copy), share ? "Couldn't update the link. Check your connection and try again." : "Couldn't create the link. Check your connection and try again.");
  const turnOff = () => {
    if (window.confirm("Turn off this link? It stops working for everyone who has it. If you share this trip again, you'll get a new link.")) run(onOff, "Couldn't turn off the link, so it still works. Check your connection and try again.");
  };
  const send = () => navigator.share({ title: copy.title, url: shareUrl(share.token) }).catch(() => {}); // closing the menu isn't an error
  const canSend = typeof navigator !== "undefined" && !!navigator.share;
  const second = { ...STEP_BUTTON, background: C.canvas, color: C.ink, border: `1px solid ${C.line}` };
  const small = { fontFamily: F.sans, fontSize: 13.5, lineHeight: 1.5, color: C.soft };
  const textButton = { background: "none", border: "none", minHeight: 44, padding: 0, fontFamily: F.sans, fontSize: 14, fontWeight: 600, color: C.ink, textDecoration: "underline", textUnderlineOffset: 3 };
  return (
    <StepSheet title="Share this trip" onClose={onClose} footer={
      <>
        {error && <p role="alert" style={{ fontFamily: F.sans, fontSize: 13.5, lineHeight: 1.45, color: C.accent, margin: "0 0 10px" }}>{error}</p>}
        {empty ? (
          <button type="button" className="focus-ring" onClick={onAddTaken} style={STEP_BUTTON}>Add what you took</button>
        ) : !signedIn ? (
          <button type="button" className="focus-ring" onClick={onSignIn} style={STEP_BUTTON}>Sign in or create an account</button>
        ) : !share || stale ? (
          <button type="button" className="focus-ring" disabled={busy || waiting} onClick={save} style={{ ...STEP_BUTTON, opacity: busy || waiting ? 0.6 : 1 }}>
            {waiting ? "Checking the forecast…" : busy ? "One moment…" : share ? "Update link" : "Create link"}
          </button>
        ) : (
          <div style={{ display: "flex", gap: 10 }}>
            {canSend && <button type="button" className="focus-ring" onClick={send} style={STEP_BUTTON}>Send link</button>}
            <CopyLink token={share.token} style={canSend ? second : STEP_BUTTON} />
          </div>
        )}
      </>
    }>
      <p style={{ ...small, fontSize: 15, margin: "8px 0 16px" }}>
        {empty ? "There's nothing on this list yet. Add what you took, then share it."
          : !signedIn ? "Sharing needs a free account, so you can turn the link off later from any device. Your trip will still be here."
          : stale ? "Your link is on, but it doesn't show your latest changes yet."
          : share ? "Your link is on. Anyone who has it can see what's below."
          : "Only people with the link can see it. You can turn it off at any time."}
      </p>
      {signedIn && share && (
        <div style={{ display: "flex", alignItems: "center", gap: 12, background: C.wash, borderRadius: 14, padding: "4px 14px", marginBottom: 16 }}>
          <span style={{ flex: 1, minWidth: 0, fontFamily: F.sans, fontSize: 13, color: C.soft, overflowWrap: "anywhere", padding: "8px 0", userSelect: "all" }}>{shareUrl(share.token)}</span>
          <button type="button" className="focus-ring" disabled={busy} onClick={turnOff} style={{ ...textButton, flexShrink: 0 }}>Turn off</button>
        </div>
      )}
      {signedIn && (
        <>
          <ShareChoice on={named} label="Show my first name" note="Off, so nobody can tell whose trip it is" onToggle={() => setNamed(!named)} />
          {named && (
            <input className="focus-ring" value={name} onChange={(e) => setName(e.target.value)} maxLength={40} autoComplete="given-name" aria-label="First name" placeholder="First name"
              style={{ width: "100%", height: 48, border: `1px solid ${C.line}`, borderRadius: 12, padding: "0 14px", fontSize: 16, color: C.ink, background: C.canvas, marginBottom: 12 }} />
          )}
          <ShareChoice on={dates} label="Show exact dates" note={dates ? "People can tell when you're away from home" : "Off, so people see the month but not when you're away"} onToggle={() => setDates(!dates)} />
        </>
      )}
      <h3 style={STEP_LABEL}>What people will see</h3>
      <div style={{ border: `1px solid ${C.line}`, borderRadius: 18, padding: 16 }}><SharedTrip trip={copy} /></div>
      <p style={{ ...small, margin: "14px 0 0" }}>People can tap an item to shop for something similar. FLY may earn from those links.</p>
      <p style={{ ...small, margin: "14px 0 0" }}>
        Always left out: your notes, what you own, your photos, items you typed in, documents, toiletries, underwear and medication.
      </p>
      <button type="button" className="focus-ring" onClick={onCopyText} style={{ ...textButton, marginTop: 6 }}>Copy the full list as text instead</button>
    </StepSheet>
  );
}

// The page behind a shared link. It stands alone: no tabs, no account, and
// nothing about the visitor is read or saved.
export function SharedTripPage({ token }) {
  const [state, setState] = useState(token ? "loading" : "gone"); // loading | gone | failed | the copy
  const load = useCallback(() => {
    if (!token) return;
    setState("loading");
    openShare(token).then((trip) => setState(trip || "gone")).catch((err) => { console.warn("[FLY] shared trip", err); setState("failed"); });
  }, [token]);
  useEffect(load, [load]);
  const trip = typeof state === "object" ? state : null;
  // Real products to show beside each item. This page runs without App, so it
  // loads its own. If that fails, the search still works.
  const [products, setProducts] = useState([]);
  useEffect(() => { if (trip) fetchFeedProducts().then(setProducts).catch(() => {}); }, [trip]);
  const [open, setOpen] = useState(null);
  const openedFrom = useRef(null);
  const openItem = (item, row) => { openedFrom.current = row; setOpen(item); }; // Safari doesn't focus a tapped button, so keep the row
  const closeItem = () => { setOpen(null); openedFrom.current?.focus?.({ preventScroll: true }); };
  useEffect(() => { document.title = trip ? `${trip.title}, a packing list | Feel Like You` : "Shared trip | Feel Like You"; }, [trip]);
  const message = {
    loading: ["Opening the trip…", ""],
    gone: ["This link isn't available", "It may have been turned off, or part of the address is missing. Ask the person who sent it for a new one."],
    failed: ["Couldn't open the trip", "Check your connection and try again."],
  }[trip ? "" : state];
  return (
    <div style={{ fontFamily: FONT_BODY, minHeight: "100%", color: C.ink }}>
      <style>{GLOBAL_STYLES}</style>
      <div className="fly-page" style={{ background: C.canvas, minHeight: "100dvh", padding: "24px 20px 40px" }}>
        <div style={{ maxWidth: 560, margin: "0 auto" }}>
          <a href="/" className="focus-ring" aria-label="Feel Like You, home" style={{ display: "inline-block", marginBottom: 24 }}><Logo /></a>
          <main>
            {trip ? <SharedTrip trip={trip} onItem={openItem} /> : (
              <div role="status">
                <h1 style={{ fontFamily: F.disp, fontWeight: 700, fontSize: 28, lineHeight: 1.1, letterSpacing: "-0.02em", margin: "12px 0 8px" }}>{message[0]}</h1>
                {message[1] && <p style={{ fontFamily: F.sans, fontSize: 15, lineHeight: 1.55, color: C.soft, margin: 0 }}>{message[1]}</p>}
                {state === "failed" && <button type="button" className="focus-ring" onClick={load} style={{ ...ROW_ACTION, marginTop: 16 }}>Try again</button>}
              </div>
            )}
          </main>
          {state !== "loading" && (
            <section style={{ background: C.wash, borderRadius: 18, padding: 18, marginTop: 32 }}>
              <h2 style={{ fontFamily: F.disp, fontSize: 19, fontWeight: 700, letterSpacing: "-0.01em", margin: "0 0 4px" }}>Going somewhere?</h2>
              <p style={{ fontFamily: F.sans, fontSize: 14.5, lineHeight: 1.5, color: C.soft, margin: "0 0 14px" }}>FLY checks the weather and builds a packing list from the clothes you already own.</p>
              <a href="/" className="focus-ring" style={{ ...STEP_BUTTON, display: "grid", placeItems: "center", textDecoration: "none" }}>Plan your own trip</a>
            </section>
          )}
          {trip && <p style={{ fontFamily: F.sans, fontSize: 13, lineHeight: 1.5, color: C.soft, margin: "24px 0 0" }}>FLY may earn a commission from shopping links on this page. <a href="/affiliate-disclosure/" style={{ color: C.soft }}>Learn more</a></p>}
          <p style={{ fontFamily: F.sans, fontSize: 13, color: C.soft, margin: "12px 0 0" }}>
            <a href="/privacy/" style={{ color: C.soft }}>Privacy</a>{"  ·  "}<a href="/contact/" style={{ color: C.soft }}>Report a problem</a>
          </p>
        </div>
      </div>
      {open && <SharedItem item={open} products={products} onClose={closeItem} />}
    </div>
  );
}

// Every live link in one place, under You.
function SharedLinks({ shares, onOff }) {
  const [busy, setBusy] = useState(null);
  const [error, setError] = useState("");
  if (shares.length === 0) return null;
  const turnOff = async (s) => {
    if (!window.confirm(`Turn off the link to ${s.payload.title}? It stops working for everyone who has it.`)) return;
    setBusy(s.token); setError("");
    try { await onOff(s.client_id); } catch { setError("Couldn't turn off the link, so it still works. Check your connection and try again."); }
    setBusy(null);
  };
  return (
    <section aria-label="Links you've shared" style={{ marginBottom: 28 }}>
      <h2 style={{ fontFamily: F.disp, fontSize: 19, fontWeight: 700, letterSpacing: "-0.01em", margin: "0 0 2px" }}>Links you've shared</h2>
      <p style={{ fontFamily: F.sans, fontSize: 13.5, lineHeight: 1.5, color: C.soft, margin: "0 0 8px" }}>Anyone with a link can see that trip's packing list.</p>
      {error && <p role="alert" style={{ fontFamily: F.sans, fontSize: 13.5, color: C.accent, margin: "0 0 8px" }}>{error}</p>}
      {shares.map((s) => (
        <div key={s.token} style={{ display: "flex", alignItems: "center", flexWrap: "wrap", gap: 8, padding: "10px 0", borderTop: `1px solid ${C.line}`, fontFamily: F.sans }}>
          <a href={shareUrl(s.token)} target="_blank" rel="noopener noreferrer" className="focus-ring" style={{ flex: "1 1 120px", minWidth: 0, color: C.ink, textDecoration: "none" }}>
            <span style={{ display: "block", fontSize: 15, fontWeight: 600 }}>{s.payload.title}</span>
            <span style={{ display: "block", fontSize: 13, color: C.soft }}>{monthName(s.payload.month)}</span>
          </a>
          <CopyLink token={s.token} style={ROW_ACTION} />
          <button type="button" className="focus-ring" disabled={busy === s.token} onClick={() => turnOff(s)} style={ROW_ACTION}>Turn off</button>
        </div>
      ))}
    </section>
  );
}

function TripPlannerScreen({ pins, wardrobe, setWardrobe, onSaveTrip, onFindIt, products = CATALOG, onNewTrip, onAddPhotos, onRemovePhoto, garments = [], startPlace = null, onStartPlaceUsed, shares = [], signedIn = false, onShare, onUnshare, onSignIn }) {
  // Everyone starts on a blank canvas. A pre-filled sample trip read as
  // someone else's data — a 14-day Italy itinerary nobody asked for — and made
  // it unclear how to begin your own. The empty state explains the app instead.
  const markOnboarded = useCallback(() => {
    try { localStorage.setItem("fly_onboarded", "1"); } catch {}
  }, []);

  // A previously saved trip always wins over the first-time sample / empty
  // canvas — that's what "resume where you left off" means. Read once on mount.
  const saved = useMemo(() => (startPlace ? null : loadSavedTrip()), []); // eslint-disable-line
  // A place chosen on the landing page opens straight into planning that trip.
  const first = useMemo(() => (startPlace ? addPlace([], [], startPlace, daysBetween(DEMO_START, DEMO_END)) : null), []); // eslint-disable-line
  useEffect(() => {
    if (!startPlace) return;
    markOnboarded();
    onStartPlaceUsed && onStartPlaceUsed();
  }, []); // eslint-disable-line

  const [countries, setCountries] = useState(saved?.countries ?? first?.countries ?? []);
  const [startDate, setStartDate] = useState(saved?.startDate ?? DEMO_START);
  const [endDate, setEndDate] = useState(saved?.endDate ?? DEMO_END);
  const [legs, setLegs] = useState(saved?.legs ?? first?.legs ?? []);
  // The "how to plan your trip" banner — only for a genuine first-timer with
  // no saved trip; dismissable.
  const [showGuide, setShowGuide] = useState(false); // the empty state does this job now

  const [suggested, setSuggested] = useState(saved?.suggested ?? STARTER_SUGGESTED);
  const [other, setOther] = useState(saved?.other ?? STARTER_OTHER);
  // If this trip was reopened from the "You" tab it carries the id of its saved
  // card, so re-saving updates that same card rather than making a new one.
  const [savedTripId, setSavedTripId] = useState(saved?.savedTripId ?? null);
  const [justSaved, setJustSaved] = useState(false);
  const [newItem, setNewItem] = useState("");
  const [showAdd, setShowAdd] = useState(false);
  // "Everything else" is collapsed by default so it never competes with the
  // core clothing packing list.
  const [showEssentials, setShowEssentials] = useState(false);
  const [openRow, setOpenRow] = useState(null); // { id, shopping } while a row's sheet is open
  // Types someone gave an exact number for that fell short, so the gap is real.
  const [exact, setExact] = useState(loadOwnedExact);
  // The trip-level version: browse the whole closet and drop things in, rather
  // than opening one row at a time.
  const [showPackCloset, setShowPackCloset] = useState(false);
  // Garments you're taking that no suggested row covers. FLY's list is a
  // suggestion, not a whitelist — refusing to let someone pack their own shoes
  // because the engine didn't think of them gets the relationship backwards.
  const [extras, setExtras] = useState(saved?.extras ?? []);
  // DNU — "did not use". Lifted straight from how r/HerOneBag posters already
  // annotate their own spreadsheets after a trip. One trip-level list holding
  // both packing-row ids and garment ids, because extras aren't rows and
  // splitting it into two stores buys nothing.
  const [dnu, setDnu] = useState(saved?.dnu ?? []);
  const [showExport, setShowExport] = useState(false);
  const [showShare, setShowShare] = useState(false);
  const [copied, setCopied] = useState(false);
  const [showItinerary, setShowItinerary] = useState(!!startPlace);
  const [packFilter, setPackFilter] = useState("all"); // all | left | find
  // What the trip is FOR. Weather can't tell us there's a nice dinner booked.
  const [occasions, setOccasions] = useState(saved?.occasions ?? []);
  const [showContext, setShowContext] = useState(false);
  // "Guided" is the difference between planning a trip and editing one. Coming
  // from "Plan a trip" we walk the two questions FLY can't answer on its own —
  // what you'll be doing, and what you already own — and then get out of the
  // way. Opening the same panels later is a single edit, not a wizard.
  const [guided, setGuided] = useState(!!startPlace);
  const [showOwned, setShowOwned] = useState(false);
  // Adding a trip that already happened: same first step, then what they took
  // instead of what they own.
  const [addingPast, setAddingPast] = useState(false);
  const [showTook, setShowTook] = useState(false);
  // wardrobe / setWardrobe now come from App root — the closet is shared across
  // every trip and the profile, not owned by this screen.
  const [showCloset, setShowCloset] = useState(false); // the swipe-deck setup
  const [showClosetView, setShowClosetView] = useState(false); // the saved-closet summary

  // One entry point for the closet button: if there's already a closet, open
  // the summary view to review/tweak; otherwise drop into the swipe deck to
  // build one from scratch.
  // One control for "how many of each do you own", whether you reach it from
  // guided setup or from "Set up your closet" later. The swipe deck asked the
  // same question one card at a time and is no longer the way in.
  const openCloset = useCallback(() => {
    if (wardrobe.length > 0) setShowClosetView(true);
    else setShowOwned(true);
  }, [wardrobe.length]);

  const [weather, setWeather] = useState({});

  const tripDays = Math.max(1, daysBetween(startDate, endDate));

  // Whether someone has moved nights around. Saved with the trip; the split
  // itself is worked out from the nights (see fitNights).
  const [manualSplit, setManualSplit] = useState(saved?.manualSplit ?? false);

  // Persist the trip whenever anything meaningful changes, so it survives a
  // refresh or a return visit. Kept to the durable fields only — transient UI
  // state (open modals, query text, fetched weather) is deliberately excluded.
  useEffect(() => {
    try {
      localStorage.setItem(
        TRIP_STORE_KEY,
        JSON.stringify({ v: TRIP_STORE_VERSION, startDate, endDate, countries, legs, suggested, other, manualSplit, savedTripId, occasions, extras, dnu })
      );
    } catch {}
  }, [startDate, endDate, countries, legs, suggested, other, manualSplit, savedTripId, occasions, extras, dnu]);

  // Clear the sample and drop straight into the trip editor on a blank canvas.
  // Also marks the user as onboarded so future visits open clean by default.
  const startFreshTrip = useCallback(() => {
    setCountries([]);
    setLegs([]);
    setManualSplit(false);
    setShowGuide(false);
    // Reset the packing checklist to a clean slate (nothing packed). The closet
    // is intentionally left alone — it's what you own, not part of any one trip.
    setSuggested(STARTER_SUGGESTED);
    setOther(STARTER_OTHER);
    setOccasions([]); // context describes one trip, so it doesn't carry over
    setExtras([]);
    setDnu([]);
    setSavedTripId(null); // a fresh trip is a new "You" card, not an update
    clearSavedTrip();
    markOnboarded();
    setGuided(true);
    setShowItinerary(true);
  }, [markOnboarded]);

  // The trip timeline: walk countries in order; within each, use its stops if
  // there are any, otherwise the country itself as one approximate block.
  const timeline = useMemo(() => {
    const out = [];
    let cursor = startDate;
    for (const c of countries) {
      const stops = legs.filter((l) => l.country === c.name);
      if (stops.length > 0) {
        for (const s of stops) {
          const n = Math.max(1, s.nights || 1);
          out.push({
            key: `leg:${s.id}`,
            kind: "stop",
            id: s.id,
            label: s.city,
            country: c.name,
            lat: s.lat,
            lon: s.lon,
            coastal: s.coastal,
            nights: n,
            start: cursor,
            end: addDays(cursor, n - 1),
            approximate: false,
          });
          cursor = addDays(cursor, n);
        }
      } else {
        const n = Math.max(1, c.nights || 1);
        out.push({
          key: `country:${c.id}`,
          kind: "country",
          id: c.id,
          label: c.name,
          country: c.name,
          lat: c.lat,
          lon: c.lon,
          coastal: false,
          nights: n,
          start: cursor,
          end: addDays(cursor, n - 1),
          approximate: true,
        });
        cursor = addDays(cursor, n);
      }
    }
    return out;
  }, [countries, legs, startDate]);

  // Packing reads the WHOLE trip, not just one stop — you pack once.
  const forecast = useMemo(
    () => tripForecast(timeline.map((t) => ({ ...t, weather: weather[`${t.key}:${t.start}:${t.end}`] }))),
    [timeline, weather]
  );
  const conditions = useMemo(() => conditionsFrom(forecast), [forecast]);
  const retryWeather = () => setWeather((w) => Object.fromEntries(Object.entries(w).filter(([, v]) => v !== "error")));

  // Fetch every segment's weather (not just the visible one) so packing sees
  // the whole trip. Sequential-ish via the cache; each key fetches once.
  useEffect(() => {
    timeline.forEach((t) => {
      const k = `${t.key}:${t.start}:${t.end}`;
      if (weather[k] || t.lat == null) return;
      setWeather((w) => ({ ...w, [k]: "loading" }));
      fetchWeather(t.lat, t.lon, t.start, t.end)
        .then((d) => setWeather((w) => ({ ...w, [k]: d })))
        .catch(() => setWeather((w) => ({ ...w, [k]: "error" })));
    });
  }, [timeline, weather]);

  const toggleSuggested = (id) => setSuggested((s) => s.map((i) => (i.id === id ? { ...i, packed: !i.packed } : i)));

  const neededFor = (it) => {
    const r = recommendFor(it, conditions, legs, tripDays, occasions);
    return r.qty != null ? r.qty : 1;
  };
  // Is this row DONE: ticked by hand, or enough real pieces chosen for it. A
  // half-packed row isn't crossed off; it stays under "Not packed" and says how
  // many are picked.
  const isPacked = (it) => {
    if (it.packed) return true;
    const n = (it.pieces || []).length;
    return n > 0 && n >= neededFor(it);
  };

  // An answer about this trip only, kept on the row. Used when photos already
  // speak for the closet, where a remembered count would be ignored.
  const setHaveQty = (id, n) => setSuggested((list) => list.map((i) => (i.id === id ? { ...i, haveQty: n } : i)));
  const setLeftOut = (ids, out) => setSuggested((list) => list.map((i) => (ids.includes(i.id) ? { ...i, out } : i)));

  // Step 2 edits the CLOSET, not this trip. `haveQty` is a per-trip override
  // stored in the trip snapshot, so answering "what do you already have" with
  // it would be forgotten on the next trip, and "FLY knows what you already
  // own" is half the product. Takes a list so that several answers are one save.
  const setOwnedCounts = useCallback((list) => {
    const next = { ...exact };
    list.forEach(({ type, qty, short }) => { if (short) next[type.id] = qty; else delete next[type.id]; });
    setExact(next);
    try { localStorage.setItem(OWNED_EXACT_KEY, JSON.stringify(next)); } catch {}
    setWardrobe((w) => {
      const answers = new Map(list.map((x) => [x.type.id, x]));
      const kept = w
        .filter((x) => !answers.has(x.id) || answers.get(x.id).qty > 0)
        .map((x) => (answers.has(x.id) ? { ...x, qty: answers.get(x.id).qty } : x));
      const added = list.filter((x) => x.qty > 0 && !w.some((y) => y.id === x.type.id)).map((x) => ({ ...x.type, qty: x.qty }));
      return [...kept, ...added];
    });
    // Drop any stale per-trip override so the packing rows follow the closet.
    const ids = new Set(list.map((x) => x.type.id));
    setSuggested((rows) => rows.map((i) => (i.haveQty != null && ids.has(archetypeFor(i)?.id) ? { ...i, haveQty: undefined } : i)));
  }, [setWardrobe, exact]);

  // Garment ids live on the packing row, so they persist with everything else:
  // `suggested` is written whole to fly_trip_v1 and into the saved trip
  // snapshot, which means chosen pieces survive a refresh and reopen with the
  // trip. Nothing new to migrate.
  const toggleRowPiece = (rowId, garmentId) => {
    setSuggested((list) =>
      list.map((i) => {
        if (i.id !== rowId) return i;
        const cur = i.pieces || [];
        const next = cur.includes(garmentId) ? cur.filter((g) => g !== garmentId) : [...cur, garmentId];
        // Choosing enough real pieces IS packing — otherwise you'd pick the
        // four tanks you're taking and the row would still sit under "Needed".
        // One-way only: it never un-packs a row, because someone who ticked
        // "packed" by hand shouldn't have that undone by removing a photo.
        return { ...i, pieces: next };
      })
    );
  };

  const toggleOther = (id) => setOther((s) => s.map((i) => (i.id === id ? { ...i, packed: !i.packed } : i)));

  // Location-relevant "everything else": the adapter row adapts to the trip's
  // countries, and each essential is gated on the real forecast, coast and trip
  // length — so the tally and the list only ever reflect what's actually shown.
  const coastalDays = legs.filter((l) => l.coastal).reduce((s, l) => s + (l.nights || 0), 0);
  const adapterInfo = adapterEssentialFor(countries);
  const forTrip = suggested.filter((it) => recommendFor(it, conditions, legs, tripDays, occasions).show);
  const leftOut = forTrip.filter((it) => it.out);
  const visibleSuggested = forTrip.filter((it) => !it.out);
  // A suggested entry with no clothing category isn't a garment — sunscreen,
  // repellent, an umbrella, socks, sleepwear. Those belong under "everything
  // else" with the other essentials, not in the clothing list. They stay in
  // `suggested` state so packing, quantities and persistence are untouched;
  // only where they render changes.
  const clothingSuggested = visibleSuggested.filter((it) => it.category);

  // What's owned, missing or still a question, row by row.
  const owned = ownershipByRow(clothingSuggested.map((item) => ({ item, need: neededFor(item) })), wardrobe, garments, exact);
  const toFind = clothingSuggested.filter((it) => owned.get(it.id).missing > 0 && !isPacked(it));
  const toAsk = clothingSuggested.filter((it) => owned.get(it.id).unsure && !isPacked(it));

  // A garment doesn't know which packing row it serves, so resolve it the same
  // way ownership does: the first visible clothing row this garment satisfies.
  const rowForGarment = (g) => clothingSuggested.find((row) => closetMatchesFor(row, [g]).length > 0);

  const togglePackGarment = (g) => {
    const row = rowForGarment(g);
    if (row) { toggleRowPiece(row.id, g.id); return; }
    // No row wants it — usually because the garment has no category yet, or
    // it's simply something the forecast didn't call for. Take it anyway.
    setExtras((cur) => (cur.includes(g.id) ? cur.filter((x) => x !== g.id) : [...cur, g.id]));
  };

  // Every garment on this trip: assigned to a row, or packed as an extra.
  const packedGarmentIds = new Set([...suggested.flatMap((i) => i.pieces || []), ...extras]);
  const extraPieces = extras.map((id) => garments.find((g) => g.id === id)).filter(Boolean);

  const isDnu = (id) => dnu.includes(id);
  const toggleDnu = (id) =>
    setDnu((cur) => (cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id]));

  // A trip is reviewable once it's over. Asking what went unused while someone
  // is still packing is noise, and "did not use" only has an answer in the
  // past tense.
  const tripEnded = isOver(endDate);

  // What went in the bag. Read from every row, not just the ones today's weather
  // would suggest: something they ticked stays taken.
  const takenRows = suggested.filter((it) => wasTaken(it) && (it.category || canShareRow(it)));
  const qtyTaken = (it) => { const row = suggested.find((x) => x.id === it.id); return row && wasTaken(row) ? takenQty(row, neededFor(row)) : 0; };
  const changeTaken = (row, qty) => {
    setSuggested((list) => setTaken(list, row, qty));
    if (qty < 1) setDnu((cur) => cur.filter((id) => id !== row.id));
  };
  const takenGroups = [
    ...OWNED_GROUPS.map((g, n) => {
      const mine = (t) => t.category ? OWNED_GROUPS.findIndex((x) => x.has(t)) === n : n === OWNED_GROUPS.length - 1;
      return {
        label: g.label,
        items: [
          ...takenRows.filter((r) => r.category && mine(r)).map((r) => {
            const own = (r.pieces || []).map((id) => garments.find((x) => x.id === id)).filter(Boolean);
            return { id: r.id, label: r.label, kind: r.kind, qty: qtyTaken(r), photos: own.map((x) => x.photo).filter(Boolean), colour: own[0]?.colour, unused: isDnu(r.id) };
          }),
          ...extraPieces.filter(mine).map((x) => ({ id: x.id, label: x.name || GARMENT_TYPES.find((t) => t.kind === x.kind)?.label || "Piece", kind: x.kind, qty: 1, photos: x.photo ? [x.photo] : [], colour: x.colour, unused: isDnu(x.id) })),
        ],
      };
    }),
    { label: "Gear", items: takenRows.filter((r) => !r.category).map((r) => ({ id: r.id, label: r.label, qty: qtyTaken(r), unused: isDnu(r.id) })) },
  ];
  const takenCount = takenGroups.reduce((n, g) => n + g.items.length, 0);

  /* ---- The export ----------------------------------------------------
     Modelled on what r/HerOneBag posters already write by hand: a grouped,
     quantified list with DNU marked against the items that never came out of
     the bag. Plain text rather than an image, because the posts that do this
     use a spreadsheet, and text can be pasted anywhere.
  --------------------------------------------------------------------- */
  const buildExport = () => {
    const lines = [];
    const dateLine = [
      tripEnded ? dateRange.replace(" to ", " – ") : `${prettyDate(startDate)} – ${prettyDate(endDate)}`,
      `${tripDays} ${tripDays === 1 ? "day" : "days"}`,
    ].join(" · ");
    lines.push(tripTitle);
    lines.push(dateLine);
    if (conditions) {
      lines.push(
        `${conditions.minLo}–${conditions.maxHi}°C` +
          (conditions.typical ? " (typical weather)" : conditions.rainDays > 0
            ? `, rain on ${conditions.rainDays} ${conditions.rainDays === 1 ? "day" : "days"}`
            : ", no rain forecast")
      );
    }
    const ctx = occasionSummary(occasions);
    if (ctx) lines.push(ctx);

    const row = (label, qty, id) =>
      `${label}${qty != null && qty > 1 ? ` ×${qty}` : ""}${isDnu(id) ? "  DNU" : ""}`;

    if (tripEnded) {
      takenGroups.forEach((g) => {
        if (g.items.length > 0) lines.push("", g.label.toUpperCase(), ...g.items.map((i) => row(i.label, i.qty, i.id)));
      });
    } else if (clothingSuggested.length > 0) {
      lines.push("", "CLOTHING");
      clothingSuggested.forEach((it) => {
        const rec = recommendFor(it, conditions, legs, tripDays, occasions);
        lines.push(row(it.label, rec.qty, it.id));
      });
    }

    if (!tripEnded && extraPieces.length > 0) {
      lines.push("", "ALSO PACKED");
      extraPieces.forEach((g) => lines.push(row(g.name || g.category || "Piece", null, g.id)));
    }

    const others = [...nonClothingSuggested, ...visibleOther].filter((it) => !tripEnded || it.packed);
    if (others.length > 0) {
      lines.push("", "EVERYTHING ELSE");
      others.forEach((it) => {
        const rec = it.category === null && it.perDays
          ? recommendFor(it, conditions, legs, tripDays, occasions)
          : { qty: null };
        lines.push(row(it.label, rec.qty, it.id));
      });
    }

    const unused = dnu.length;
    if (tripEnded && unused > 0) {
      lines.push("", `DNU = didn't use (${unused} ${unused === 1 ? "item" : "items"})`);
    }
    return lines.join("\n");
  };

  // Once it's over, shareable gear is part of what they took, listed above this.
  const nonClothingSuggested = visibleSuggested.filter((it) => !it.category && !(tripEnded && canShareRow(it)));
  const visibleOther = other.filter((it) => (it.group ? essentialShows(it, conditions, coastalDays, tripDays, occasions) : true));
  const essentialItems = visibleOther.filter((i) => i.group);
  const customItems = visibleOther.filter((i) => !i.group);
  const essentialsPacked = [...visibleOther, ...nonClothingSuggested].filter(isPacked).length;
  const essentialsTotal = visibleOther.length + nonClothingSuggested.length;
  const allItems = [...visibleSuggested, ...visibleOther];
  // Extras count. They're things going in the bag, so leaving them out made
  // the tab read "Packed 0" directly above a shoe the user had just packed.
  // They're never "not packed": you put them there yourself.
  const packedCount = allItems.filter(isPacked).length + extras.length;
  const totalCount = allItems.length + extras.length;
  const neededCount = allItems.filter((i) => !isPacked(i)).length;
  // One predicate drives every list on the page, so the filter can't drift
  // between the clothing list, the extras and the essentials groups.
  const inFilter = (it) => packFilter === "all" || (packFilter === "find" ? toFind.includes(it) : !isPacked(it));

  const addOther = () => {
    if (!newItem.trim()) return;
    setOther((o) => [...o, { id: `custom-${Date.now()}`, label: newItem.trim(), packed: false, category: null }]);
    setNewItem("");
    setShowAdd(false);
  };

  // Every change to the places or dates goes through commitPlan, so nights
  // always add up to the trip.
  const stops = planStops(countries, legs);
  const commitPlan = (plan, manual) => {
    setCountries(plan.countries);
    setLegs(plan.legs);
    setManualSplit(manual);
  };
  const addStop = (place) => commitPlan(addPlace(countries, legs, place, tripDays), false);
  const startTripAt = (place) => {
    if (tripEnded) { // dates left over from a past trip they didn't add after all
      setStartDate(DEMO_START); setEndDate(DEMO_END);
      commitPlan(addPlace([], [], place, daysBetween(DEMO_START, DEMO_END)), false);
    } else addStop(place);
    markOnboarded(); setAddingPast(false); setGuided(true); setShowItinerary(true);
  };
  const startPastTrip = () => {
    setStartDate(addDays(localToday(), -14)); setEndDate(addDays(localToday(), -7));
    markOnboarded(); setAddingPast(true); setGuided(true); setShowItinerary(true);
  };
  const dropStop = (stop) => commitPlan(removeStop(countries, legs, stop, tripDays), manualSplit);
  const shiftNight = (i, dir) => commitPlan(applyNights(countries, legs, moveNight(stops.map((x) => x.nights), i, dir)), true);
  // Stops are grouped by country, so moving past a stop in another country
  // moves the whole country.
  const moveStopUp = (i) => {
    const a = stops[i - 1], b = stops[i];
    const swap = (list, isA, isB) => {
      const out = [...list], x = out.findIndex(isA), y = out.findIndex(isB);
      [out[x], out[y]] = [out[y], out[x]];
      return out;
    };
    if (a.country === b.country) setLegs((ls) => swap(ls, (l) => l.id === a.id, (l) => l.id === b.id));
    else setCountries((cs) => swap(cs, (c) => c.name === a.country, (c) => c.name === b.country));
  };
  const changeDates = (start, end) => {
    setStartDate(start);
    setEndDate(end);
    const nights = Math.max(1, daysBetween(start, end));
    commitPlan(applyNights(countries, legs, fitNights(stops.map((x) => x.nights), nights)), manualSplit);
  };

  // ISO codes of the trip's countries — cities there rank first when searching.
  const countryBias = useMemo(
    () => countries.map((c) => c.countryCode).filter(Boolean),
    [countries]
  );

  const planPlaces = timeline.map((t) => ({
    lat: t.lat, lon: t.lon, whole: t.kind === "country", countryCode: countries.find((c) => c.name === t.country)?.countryCode,
  }));
  const plansFor = {
    suggested: suggestPlans(planPlaces, startDate, endDate),
    place: planPlaces.length === 1 && knowsPlace(planPlaces[0]) ? timeline[0].label : null,
  };
  const planNames = OCCASIONS.filter((o) => occasions.includes(o.id)).map((o) => o.label);
  const plansLabel = planNames.slice(0, 2).join(", ") + (planNames.length > 2 ? ` and ${planNames.length - 2} more` : "");
  const openItem = openRow && clothingSuggested.find((i) => i.id === openRow.id);
  // Only the thing itself. The matcher widens to the whole category when a kind
  // isn't stocked, which would answer "gloves" with sunglasses.
  const shopMatches = useMemo(
    () => (openItem ? shopMatchesFor(openItem, pins, products).filter((m) => m.item.kind === openItem.kind) : []),
    [openItem, pins, products]
  );
  const openShopping = (item) => {
    fly("find_it", { surface: "packing", kind: item.kind || "unknown", covered: owned.get(item.id).missing === 0 });
    setOpenRow({ id: item.id, shopping: true });
  };

  // A past trip from another year says which.
  const dateRange = `${prettyDate(startDate)} to ${prettyDate(endDate)}${tripEnded && !endDate.startsWith(localToday().slice(0, 4)) ? `, ${endDate.slice(0, 4)}` : ""}`;
  const tripTitle = countries.length === 0
    ? "Your trip"
    : stops.length === 1
    ? stops[0].label // the city, when that's the whole trip
    : countries.length === 1
    ? countries[0].name
    : countries.length === 2
    ? `${countries[0].name} & ${countries[1].name}`
    : `${countries.slice(0, -1).map((c) => c.name).join(", ")} & ${countries[countries.length - 1].name}`;

  // Snapshot the current trip and hand it up to be stored on the "You" tab. We
  // keep both a display layer (title/cities/duration/cover for the trip card)
  // and a `trip` payload (the durable planner fields) so the trip can be
  // reopened and resumed. A deterministic cover gradient is picked from the
  // brand palette off the title so a given trip always looks the same.
  const buildSnap = () => {
    const id = savedTripId || `t-${Date.now().toString(36)}`;
    if (!savedTripId) setSavedTripId(id);
    const covers = [
      ["#C4A5A0", "#8C6A5B"], ["#A7B49E", "#171512"], ["#A9C3D6", "#171512"],
      ["#E9D98A", "#C9A227"], ["#E8896B", "#9E3B52"], ["#D9B8B0", "#9E3B52"],
      ["#4FB0A5", "#2E3A52"],
    ];
    let h = 0;
    for (let i = 0; i < tripTitle.length; i++) h = (h * 31 + tripTitle.charCodeAt(i)) >>> 0;
    return {
      id,
      title: tripTitle,
      cities: timeline.map((t) => t.label),
      duration: `${tripDays} ${tripDays === 1 ? "day" : "days"}`,
      dates: dateRange.replace(" to ", " – "),
      cover: covers[h % covers.length],
      likes: 0,
      tagged: false,
      savedAt: Date.now(),
      // `conditions` and `tripDays` are stored so the Feed can re-gate this
      // trip's suggestions through recommendFor. Without the forecast it can
      // only fall back to the ungated list, which badges cold-weather items on
      // hot trips.
      trip: { startDate, endDate, countries, legs, suggested, other, manualSplit, conditions, tripDays, occasions, extras, dnu },
    };
  };

  // What a shared link shows: this list, trimmed by shareCopy.
  const share = shares.find((x) => x.client_id === savedTripId) || null;
  const buildShare = (choices) => shareCopy({
    title: tripTitle,
    places: timeline.map((t) => (t.kind === "country" ? t.label : `${t.label}, ${t.country}`)),
    startDate, endDate, nights: tripDays, occasions, days: forecast.days, ended: tripEnded, dnu,
    rows: (tripEnded ? takenRows : visibleSuggested).map((item) => ({
      item, qty: tripEnded ? qtyTaken(item) : neededFor(item), group: item.category ? OWNED_GROUPS.find((g) => g.has(item)).label : "Gear",
    })).sort((a, b) => SHARE_ORDER.indexOf(a.group) - SHARE_ORDER.indexOf(b.group)),
    extras: extraPieces,
  }, choices);

  const handleSaveTrip = () => {
    // Saving keeps a live link up to date, with the same choices as before. Not
    // while the forecast is missing: the list would be wrong without it.
    // Nor when a finished trip has nothing ticked: that would empty the link.
    const live = share && !forecast.loading && forecast.failed.length === 0 && !(tripEnded && takenCount === 0)
      ? buildShare({ name: share.payload.name, dates: !!share.payload.start }) : null;
    onSaveTrip && onSaveTrip(buildSnap(), live);
    setJustSaved(true);
    setTimeout(() => setJustSaved(false), 2200);
  };

  return (
    <div>
      <div className="fly-trip-head">
      <header style={{ padding: "2px 20px 0" }}>
        {timeline.length > 0 && (
          <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 14 }}>
            {/* Only offered once this trip is saved — before that, "new trip"
                would just discard what you're working on. */}
            {onNewTrip && (
              <button type="button" className="focus-ring" onClick={onNewTrip} style={{ ...ROW_ACTION, border: "none", padding: 0, gap: 5 }}>
                <Plus size={14} /> New trip
              </button>
            )}
            <span style={{ flex: 1 }} />
            <button type="button" className="focus-ring" onClick={() => setShowShare(true)} style={ROW_ACTION}>{share ? "Shared" : "Share"}</button>
            <button type="button" className="focus-ring" onClick={handleSaveTrip} style={{ ...ROW_ACTION, background: C.ink, borderColor: C.ink, color: C.canvas, gap: 5 }}>
              {justSaved ? <><Check size={14} /> Saved</> : savedTripId ? "Update" : "Save"}
            </button>
          </div>
        )}
        <h1 style={{ fontFamily: F.disp, fontWeight: 700, fontSize: 30, lineHeight: 1.05, letterSpacing: "-0.02em", margin: 0 }}>
          {tripTitle}
        </h1>
        {timeline.length > 0 && (
          <>
            <div style={{ display: "flex", gap: 8, marginTop: 10, flexWrap: "wrap" }}>
              <button type="button" className="focus-ring" onClick={() => setShowItinerary(true)} aria-label={`Change dates or places: ${dateRange}`} style={{ ...ROW_ACTION, background: C.wash }}>
                {dateRange}
              </button>
              <button type="button" className="focus-ring" onClick={() => setShowContext(true)} aria-label="Change what you're doing there" style={{ ...ROW_ACTION, background: C.wash, whiteSpace: "normal", textAlign: "left" }}>
                {plansLabel || "Add plans"}
              </button>
            </div>
            <WeatherStrip key={`${startDate}:${endDate}`} forecast={forecast} past={tripEnded} onRetry={retryWeather} onAddCity={() => setShowItinerary(true)} />
          </>
        )}

        {showContext && (
        <div style={{ position: "fixed", inset: 0, background: "rgba(33,29,24,0.42)", display: "flex", alignItems: "center", justifyContent: "center", zIndex: 50, padding: 20 }} onClick={() => setShowContext(false)}>
          <div onClick={(e) => e.stopPropagation()} style={{ background: C.canvas, borderRadius: 16, padding: "22px 22px 18px", width: 420, maxWidth: "100%", maxHeight: "88vh", overflowY: "auto" }}>
            <div style={{ fontFamily: F.disp, fontWeight: 700, fontSize: 21, letterSpacing: "-0.02em", marginBottom: 4 }}>
              What will you be doing?
            </div>
            <p style={{ fontFamily: F.sans, fontSize: 13.5, lineHeight: 1.5, color: C.muted, margin: "0 0 16px" }}>
              The forecast covers the weather. Your plans cover the rest.
            </p>
            <ContextPicker value={occasions} onChange={setOccasions} {...plansFor} />

            <button
              className="focus-ring"
              onClick={() => setShowContext(false)}
              style={{ ...BTN_PRIMARY, width: "100%", marginTop: 8, borderRadius: 12, padding: "13px 0", fontSize: 14, letterSpacing: "0", textTransform: "none", fontFamily: F.sans, cursor: "pointer" }}
            >
              Done
            </button>
          </div>
        </div>
      )}

      </header>
      </div>

      <div style={{ padding: timeline.length > 0 ? "18px 20px 60px" : "26px 32px 60px", maxWidth: 820 }}>
        {timeline.length === 0 ? (
          /* The first thing anyone sees. It has two jobs: start a trip, and
             explain what the other three tabs are for — because with no trip
             saved, the rest of the app looks empty and unexplained. */
          <div style={{ padding: "24px 0 20px" }}>
            <h2 style={{ fontFamily: F.disp, letterSpacing: "-0.02em", lineHeight: 1.05, fontWeight: 700, fontSize: 32, margin: "0 0 10px" }}>
              Where are you going?
            </h2>
            <p style={{ fontFamily: F.sans, fontSize: 15, lineHeight: 1.55, color: C.soft, maxWidth: 430, margin: "0 0 20px" }}>
              Add a city and your dates. FLY checks the weather there and builds a packing list around the clothes you already own.
            </p>
            {/* Guided, not just "open the itinerary panel": this is someone
                with no trip, so they get both questions FLY can't answer on its
                own. Opening the panel from the header chip stays a plain edit. */}
            <div style={{ maxWidth: 460 }}><TripStart onPick={startTripAt} /></div>
            <button type="button" className="focus-ring" onClick={startPastTrip} style={{ ...ROW_ACTION, minHeight: 48, marginTop: 20 }}>Add a trip you've already been on</button>

            {/* Deliberately not buttons. These describe where things live; the
                bottom nav is how you get there. Styling them as controls would
                give a new user five things to click instead of one. */}
            <div style={{ marginTop: 34 }}>
              <div style={{ fontFamily: F.sans, fontSize: 11, fontWeight: 600, letterSpacing: "0.12em", textTransform: "uppercase", color: C.muted, marginBottom: 14 }}>
                What's in FLY
              </div>
              <dl style={{ margin: 0, display: "flex", flexDirection: "column", gap: 16 }}>
                {[
                  { term: "Trips", desc: "Your itinerary and packing list. Add stops and dates, and every item is chosen from the real forecast — with what you already own subtracted." },
                  { term: "Feed", desc: "Pieces to shop, ranked to your taste. Turn on a trip filter and it narrows to what that trip actually calls for." },
                  { term: "Closet", desc: "What you already own. The more complete it is, the more accurate every packing list gets. Add your own photos so it looks like your wardrobe." },
                  { term: "You", desc: "Your saved trips, the pieces you've liked, and your account." },
                ].map((row) => (
                  <div key={row.term}>
                    <dt style={{ fontFamily: F.disp, fontSize: 15, fontWeight: 700, letterSpacing: "-0.01em", color: C.ink, marginBottom: 3 }}>
                      {row.term}
                    </dt>
                    <dd style={{ margin: 0, fontFamily: F.sans, fontSize: 13.5, lineHeight: 1.5, color: C.muted }}>
                      {row.desc}
                    </dd>
                  </div>
                ))}
              </dl>
            </div>
          </div>
        ) : (
        <>
        {showGuide && (
          <section style={{ marginBottom: 30, border: "1px solid #ECEAE6", background: "#F6F5F3", borderRadius: 0, padding: "18px 20px 20px" }}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 14 }}>
              <span style={{ fontFamily: FONT_MONO, fontWeight: 600, fontSize: 10.5, letterSpacing: "0.22em", textTransform: "uppercase", color: "#9E3B52" }}>How to plan your trip</span>
              <button className="focus-ring" onClick={() => { setShowGuide(false); markOnboarded(); }} aria-label="Dismiss" style={{ background: "none", border: "none", cursor: "pointer", color: "#8C8880", display: "flex" }}>
                <X size={16} />
              </button>
            </div>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", gap: 12 }}>
              {[
                { n: 1, title: "Set your trip", body: "Add where you're going and your dates — stack as many stops as you like.", label: "Edit destination & dates", onClick: () => setShowItinerary(true) },
                { n: 2, title: "Add your closet", body: "Tell FLY what you already own so it only suggests what you're missing.", label: "Set up your closet", onClick: openCloset },
                { n: 3, title: "Pack & shop", body: "FLY matches the forecast to your closet and flags exactly what to buy.", note: "Happens automatically" },
              ].map((s) => (
                <div key={s.n} style={{ background: "#FFFFFF", border: "1px solid #ECEAE6", borderRadius: 0, padding: "14px 14px 16px" }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 8 }}>
                    <span style={{ width: 22, height: 22, borderRadius: 0, background: "#171512", color: "#FFFFFF", fontFamily: FONT_MONO, fontWeight: 600, letterSpacing: "0.22em", fontSize: 10.5, display: "flex", alignItems: "center", justifyContent: "center" }}>{s.n}</span>
                    <span style={{ fontSize: 15, fontWeight: 600 }}>{s.title}</span>
                  </div>
                  <p style={{ fontSize: 13, lineHeight: 1.5, color: "#8C8880", margin: "0 0 12px" }}>{s.body}</p>
                  {s.onClick ? (
                    <button className="focus-ring" onClick={s.onClick} style={{ background: "#F6F5F3", border: "1px solid #ECEAE6", borderRadius: 0, padding: "7px 13px", fontSize: 13, fontWeight: 500, color: "#171512", cursor: "pointer" }}>{s.label}</button>
                  ) : (
                    <span style={{ fontFamily: FONT_MONO, fontWeight: 600, fontSize: 10, letterSpacing: "0.14em", textTransform: "uppercase", color: "#171512" }}>{s.note}</span>
                  )}
                </div>
              ))}
            </div>
            <div style={{ marginTop: 14, fontSize: 13, color: "#8C8880" }}>
              This is a sample trip so you can see how it all fits together.{" "}
              <button className="focus-ring" onClick={startFreshTrip} style={{ background: "none", border: "none", padding: 0, fontSize: 13, color: "#9E3B52", textDecoration: "underline", cursor: "pointer", fontWeight: 500 }}>
                Start a fresh trip
              </button>
            </div>
          </section>
        )}
        {tripEnded ? <TookList groups={takenGroups} onUnused={toggleDnu} onEdit={() => setShowTook(true)} /> : (
        <>
        {/* How far along you are, and the one thing to do next. */}
        <section aria-label="Progress">
          <div style={{ fontFamily: F.sans, fontSize: 15 }}><b>{packedCount} of {totalCount}</b> packed</div>
          <div aria-hidden="true" style={{ height: 6, borderRadius: 3, background: C.line, margin: "8px 0 10px", overflow: "hidden" }}>
            <div style={{ height: "100%", borderRadius: 3, background: C.ink, width: `${totalCount ? (packedCount / totalCount) * 100 : 0}%` }} />
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
            <p style={{ flex: 1, margin: 0, fontFamily: F.sans, fontSize: 13.5, lineHeight: 1.45, color: C.soft }}>
              {toFind.length > 0 && <>To find: {toFind.slice(0, 3).map((i) => i.label.toLowerCase()).join(", ")}{toFind.length > 3 ? ` and ${toFind.length - 3} more` : ""}. </>}
              {toAsk.length > 0
                ? `${toFind.length > 0 ? "" : "FLY can show what's missing once it knows what you own. "}${plural(toAsk.length, "item")} to check.`
                : toFind.length === 0 && conditions ? "You have all the clothes this trip needs." : ""}
            </p>
            {toAsk.length > 0
              ? <button type="button" className="focus-ring" onClick={() => setShowOwned(true)} style={ROW_ACTION}>Check them</button>
              : <button type="button" className="focus-ring" onClick={openCloset} style={ROW_ACTION}>Edit closet</button>}
          </div>
        </section>

        {timeline.length > 0 && allItems.length > 0 && (
          <div role="group" aria-label="Filter the packing list" style={{ display: "flex", marginTop: 16, background: C.wash, borderRadius: 13, padding: 3 }}>
            {[
              { id: "all", label: "Everything", n: totalCount },
              { id: "left", label: "Not packed", n: neededCount },
              { id: "find", label: "To find", n: toFind.length },
            ].map((f) => {
              const on = packFilter === f.id;
              return (
                <button key={f.id} type="button" aria-pressed={on} className="focus-ring" onClick={() => setPackFilter(f.id)}
                  style={{ flex: "1 1 auto", minHeight: 42, padding: "0 6px", border: "none", borderRadius: 10, fontFamily: F.sans, fontSize: 13, fontWeight: 600, whiteSpace: "nowrap", background: on ? C.canvas : "transparent", color: on ? C.ink : C.soft, boxShadow: on ? "0 1px 2px rgba(23,21,18,.08)" : "none" }}>
                  {f.label} <span style={{ fontWeight: 500, color: C.soft }}>{f.n}</span>
                </button>
              );
            })}
          </div>
        )}

        {/* packing */}
        <section aria-label="Packing list" style={{ marginBottom: 28 }}>
          {(() => {
            // Rows and the pieces you added yourself sit in the same groups: an
            // extra is a packing list item, not a separate concept.
            let rows = clothingSuggested.filter(inFilter);
            let added = packFilter === "all" ? extraPieces : [];
            return OWNED_GROUPS.map((g) => {
              const mine = rows.filter((r) => g.has(r)), mineToo = added.filter((x) => g.has(x));
              rows = rows.filter((r) => !mine.includes(r));
              added = added.filter((x) => !mineToo.includes(x));
              if (mine.length + mineToo.length === 0) return null;
              return (
                <div key={g.label}>
                  <h2 style={{ fontFamily: F.disp, fontSize: 17, fontWeight: 600, letterSpacing: "-0.01em", margin: "24px 0 6px" }}>{g.label}</h2>
                  {mine.map((item) => (
                    <PackRow
                      key={item.id}
                      item={item}
                      rec={recommendFor(item, conditions, legs, tripDays, occasions)}
                      own={owned.get(item.id)}
                      // Filtered against live garments so deleting a photo can't
                      // leave a dangling thumbnail on a trip.
                      pieces={(item.pieces || []).map((id) => garments.find((x) => x.id === id)).filter(Boolean)}
                      packed={isPacked(item)}
                      onTick={() => toggleSuggested(item.id)}
                      onOpen={() => setOpenRow({ id: item.id, shopping: false })}
                      onFind={() => openShopping(item)}
                    />
                  ))}
                  {mineToo.map((x) => (
                    <div key={x.id} className="item-row" style={{ display: "flex", alignItems: "center", gap: 10, padding: "9px 0", borderTop: `1px solid ${C.line}` }}>
                      <PackTick on label={x.name || "This piece"} onToggle={() => setExtras((cur) => cur.filter((id) => id !== x.id))} />
                      <span style={{ width: 40, height: 48, borderRadius: 10, overflow: "hidden", flexShrink: 0, background: x.colour || C.wash }}>
                        {x.photo && <GarmentPhoto photo={x.photo} alt="" style={{ width: "100%", height: "100%", objectFit: "cover", display: "block" }} />}
                      </span>
                      <span style={{ flex: 1, minWidth: 0, fontFamily: F.sans }}>
                        <span style={{ display: "block", fontSize: 15, fontWeight: 600, lineHeight: 1.3, color: C.soft, textDecoration: "line-through" }}>{x.name || x.category || "Piece"}</span>
                        <span style={{ display: "block", fontSize: 12.5, color: C.soft, marginTop: 1 }}>Added from your closet</span>
                      </span>
                        <button type="button" className="focus-ring" onClick={() => setExtras((cur) => cur.filter((id) => id !== x.id))} aria-label={`Remove ${x.name || "this piece"} from the trip`}
                          style={{ width: 44, height: 44, flexShrink: 0, background: "none", border: "none", padding: 0, color: C.soft, display: "grid", placeItems: "center" }}>
                          <X size={16} />
                        </button>
                    </div>
                  ))}
                </div>
              );
            });
          })()}

          {clothingSuggested.filter(inFilter).length === 0 && packFilter !== "all" && (
            <p style={{ fontFamily: F.sans, fontSize: 14, color: C.soft, padding: "20px 0 4px", margin: 0 }}>
              {packFilter === "left" ? "All your clothes are packed."
                : toAsk.length > 0 ? "Nothing to find so far. Check what you own to be sure." : "Nothing left to find. You have what this trip needs."}
            </p>
          )}

          {garments.length > 0 && (
            <button type="button" className="focus-ring" onClick={() => setShowPackCloset(true)} style={{ ...ROW_ACTION, gap: 6, marginTop: 14 }}>
              <Plus size={14} /> Pack from your closet photos
            </button>
          )}
          {leftOut.length > 0 && (
            <p style={{ fontFamily: F.sans, fontSize: 13.5, lineHeight: 1.5, color: C.soft, margin: "14px 0 0" }}>
              Left out: {leftOut.map((i) => i.label.toLowerCase()).join(", ")}.{" "}
              <button type="button" className="focus-ring" onClick={() => setLeftOut(leftOut.map((i) => i.id), undefined)} style={{ background: "none", border: "none", padding: "8px 0", fontFamily: F.sans, fontSize: 13.5, fontWeight: 600, color: C.ink, textDecoration: "underline" }}>Put back</button>
            </p>
          )}
        </section>
        </>
        )}

        {/* everything else — collapsed by default so it never crowds the core
            clothing list. Grouped travel essentials, tailored to the trip's
            weather, coast, length and destination (adapter type). */}
        {packFilter !== "find" && (
        <section>
          <button type="button" className="focus-ring" onClick={() => setShowEssentials((v) => !v)} aria-expanded={showEssentials}
            style={{ width: "100%", minHeight: 64, display: "flex", alignItems: "center", gap: 10, background: C.wash, border: "none", borderRadius: 16, padding: "12px 16px", textAlign: "left", color: C.ink }}>
            <span style={{ flex: 1, minWidth: 0 }}>
              <span style={{ display: "block", fontFamily: F.disp, fontSize: 17, fontWeight: 600, letterSpacing: "-0.01em" }}>Everything else</span>
              <span style={{ display: "block", fontFamily: F.sans, fontSize: 13, color: C.soft, marginTop: 1 }}>{tripEnded ? "Documents, tech, toiletries. Only you see these" : nonClothingSuggested.some((i) => i.occasions) ? "Items for your plans, documents, tech, toiletries" : "Documents, tech, toiletries, underwear"}</span>
            </span>
            <span style={{ fontFamily: F.sans, fontSize: 13, color: C.soft, whiteSpace: "nowrap" }}>{essentialsPacked} of {essentialsTotal}</span>
            <ChevronDown size={18} style={{ flexShrink: 0, transform: showEssentials ? "rotate(180deg)" : "none", transition: "transform 0.18s" }} />
          </button>

          {showEssentials && (() => {
            const simple = (item, { label = item.label, note, shop, onToggle }) => (
              <div key={item.id} className="item-row" style={{ display: "flex", alignItems: "center", gap: 10, padding: "7px 0", borderTop: `1px solid ${C.line}` }}>
                <PackTick on={!!item.packed} label={label} onToggle={onToggle} />
                <span style={{ flex: 1, minWidth: 0, fontFamily: F.sans }}>
                  <span style={{ display: "block", fontSize: 15, fontWeight: 500, lineHeight: 1.3, color: item.packed ? C.soft : C.ink, textDecoration: item.packed ? "line-through" : "none" }}>{label}</span>
                  {note && <span style={{ display: "block", fontSize: 12.5, lineHeight: 1.35, color: C.soft, marginTop: 1 }}>{sentence(note)}</span>}
                </span>
                {/* Nothing here maps to a closet category, so these go straight
                    to a tagged Amazon search rather than the Feed. */}
                {shop && !item.packed && !tripEnded && (
                  <a className="focus-ring" href={buyLinkFor({ title: shop }).url} target="_blank" rel="sponsored noopener noreferrer" aria-label={`Shop ${label}`} style={ROW_ACTION}>Shop</a>
                )}
              </div>
            );
            const groupHead = (text) => <h3 style={{ fontFamily: F.sans, fontSize: 13, fontWeight: 600, color: C.soft, margin: "20px 0 4px" }}>{text}</h3>;
            const shown = nonClothingSuggested.filter(inFilter);
            const forPlans = (i) => !!i.occasions;
            return (
              <div>
                {[["For your plans", shown.filter(forPlans)], ["For the weather and every day", shown.filter((i) => !forPlans(i))]].map(([title, items]) => items.length > 0 && (
                  <div key={title}>
                    {groupHead(title)}
                    {items.map((item) => {
                      const rec = recommendFor(item, conditions, legs, tripDays, occasions);
                      return simple(item, { label: rec.qty > 1 ? `${item.label} ×${rec.qty}` : item.label, note: rec.reason, shop: item.search || item.label, onToggle: () => toggleSuggested(item.id) });
                    })}
                  </div>
                ))}
                {ESSENTIAL_GROUP_META.map((group) => {
                  const items = essentialItems.filter((i) => i.group === group.id && inFilter(i));
                  if (items.length === 0) return null;
                  return (
                    <div key={group.id}>
                      {groupHead(group.label)}
                      {items.map((item) => simple(item, item.adapter
                        ? { label: adapterInfo.label, note: adapterInfo.note, shop: item.shop && adapterInfo.search, onToggle: () => toggleOther(item.id) }
                        : { note: item.note, shop: item.shop && (item.search || item.label), onToggle: () => toggleOther(item.id) }))}
                    </div>
                  );
                })}
                <div>
                  {groupHead("Your items")}
                  {customItems.filter(inFilter).map((item) => simple(item, { onToggle: () => toggleOther(item.id) }))}
                  <button type="button" className="focus-ring" onClick={() => setShowAdd(true)} style={{ ...ROW_ACTION, gap: 6, marginTop: 6 }}>
                    <Plus size={14} /> Add your own item
                  </button>
                </div>
                <p style={{ fontFamily: F.sans, fontSize: 12, color: C.soft, lineHeight: 1.5, margin: "16px 0 0" }}>
                  Shop links open Amazon and may earn us a small commission, at no extra cost to you.
                </p>
              </div>
            );
          })()}
        </section>
        )}
        </>
        )}
      </div>

      {/* ---- planning, step 1: where, when and what for ---- */}
      {showItinerary && (
        <TripSetup
          guided={guided}
          stops={stops}
          total={tripDays}
          startDate={startDate}
          endDate={endDate}
          onDates={changeDates}
          onAdd={addStop}
          onRemove={dropStop}
          onNight={shiftNight}
          onMove={moveStopUp}
          bias={countryBias}
          occasions={occasions}
          setOccasions={setOccasions}
          plansFor={plansFor}
          past={addingPast ? "only" : tripEnded ? "too" : null}
          onNext={() => { setShowItinerary(false); if (guided) (addingPast ? setShowTook : setShowOwned)(true); }}
          onClose={() => {
            setShowItinerary(false); setGuided(false); setAddingPast(false);
            if (stops.length === 0) { setStartDate(DEMO_START); setEndDate(DEMO_END); }
          }}
        />
      )}

      {/* ---- planning, step 2: what you already have. Every question comes from
          a real row on this trip's packing list. ---- */}
      {showOwned && (
        <OwnedStep
          rows={clothingSuggested.map((item) => ({ item, need: neededFor(item) }))}
          wardrobe={wardrobe}
          garments={garments}
          exact={exact}
          waiting={forecast.loading}
          failed={timeline.length > 0 && !conditions}
          onAnswer={setOwnedCounts}
          onBack={guided ? () => { setShowOwned(false); setShowItinerary(true); } : null}
          onDone={() => { setShowOwned(false); setGuided(false); }}
          onClose={() => { setShowOwned(false); setGuided(false); }}
        />
      )}

      {showTook && (
        <TookSheet
          rows={[...suggested.filter((it) => (it.category || canShareRow(it)) && (wasTaken(it) || visibleSuggested.includes(it)))]}
          qtyOf={qtyTaken}
          onQty={changeTaken}
          garments={garments}
          takenPieces={packedGarmentIds}
          onPiece={togglePackGarment}
          count={takenCount}
          waiting={forecast.loading}
          onBack={addingPast ? () => { setShowTook(false); setShowItinerary(true); } : null}
          onDone={() => { setShowTook(false); setGuided(false); setAddingPast(false); }}
          onClose={() => { setShowTook(false); setGuided(false); setAddingPast(false); }}
        />
      )}

      {showCloset && (
        <ClosetSetup wardrobe={wardrobe} onSave={setWardrobe} onClose={() => setShowCloset(false)} />
      )}

      {showClosetView && (
        <ClosetView
          wardrobe={wardrobe}
          onSave={setWardrobe}
          onClose={() => setShowClosetView(false)}
          onAddMore={() => { setShowClosetView(false); setShowCloset(true); }}
          products={products}
          onAddPhotos={onAddPhotos}
          onRemovePhoto={onRemovePhoto}
        />
      )}

      {showAdd && (
        <div style={{ position: "fixed", inset: 0, background: "rgba(33,29,24,0.42)", display: "flex", alignItems: "center", justifyContent: "center", zIndex: 50, padding: 20 }} onClick={() => setShowAdd(false)}>
          <div onClick={(e) => e.stopPropagation()} style={{ background: "#F6F5F3", borderRadius: 0, padding: 24, width: 340, maxWidth: "100%" }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 16 }}>
              <h2 style={{ fontFamily: FONT_DISPLAY, letterSpacing: "-0.02em", lineHeight: 1.1, fontSize: 22, fontWeight: 700, margin: 0 }}>Add to luggage</h2>
              <button className="focus-ring" onClick={() => setShowAdd(false)} style={{ background: "none", border: "none" }}><X size={18} /></button>
            </div>
            <input autoFocus className="focus-ring" value={newItem} onChange={(e) => setNewItem(e.target.value)} onKeyDown={(e) => e.key === "Enter" && addOther()} placeholder="e.g. Travel adapter" style={{ width: "100%", padding: "10px 0", borderRadius: 0, border: "none", borderBottom: `1px solid ${C.ink}`, marginBottom: 16, fontSize: 15, background: "transparent", color: C.ink }} />
            <button className="focus-ring" onClick={addOther} style={{ width: "100%", background: "#171512", color: "#FFFFFF", border: "none", borderRadius: 0, padding: "12px 0", fontSize: 15, fontWeight: 500, display: "flex", alignItems: "center", justifyContent: "center", gap: 6 }}>
              Add item <ChevronRight size={14} />
            </button>
          </div>
        </div>
      )}

      {/* Pack straight from the closet, rather than row by row. Each garment
          is routed to the packing row it satisfies, so the counters drop
          without the user having to know which row anything belongs to. */}
      {/* The export. Plain text, not an image: the posts that do this well use a
          spreadsheet, and text pastes into Reddit, Notes or a message without
          anyone needing an account. */}
      {showShare && (
        <ShareSheet
          share={share}
          build={buildShare}
          waiting={forecast.loading}
          signedIn={signedIn}
          defaultName={shares.find((x) => x.payload.name)?.payload.name}
          onSave={(copy) => onShare(buildSnap(), copy)}
          onOff={() => onUnshare(savedTripId)}
          onSignIn={onSignIn}
          onCopyText={() => { setShowShare(false); setShowExport(true); }}
          onAddTaken={tripEnded ? () => { setShowShare(false); setShowTook(true); } : null}
          onClose={() => setShowShare(false)}
        />
      )}

      {showExport && (() => {
        const text = buildExport();
        return (
          <div style={{ position: "fixed", inset: 0, background: "rgba(33,29,24,0.42)", display: "flex", alignItems: "center", justifyContent: "center", zIndex: 50, padding: 20 }} onClick={() => setShowExport(false)}>
            <div onClick={(e) => e.stopPropagation()} style={{ background: C.canvas, borderRadius: 16, padding: "22px 22px 18px", width: 460, maxWidth: "100%", maxHeight: "88vh", display: "flex", flexDirection: "column" }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 12 }}>
                <div>
                  <div style={{ ...EYEBROW, color: C.muted, marginBottom: 4 }}>your packing list</div>
                  <h2 style={{ fontFamily: F.disp, fontWeight: 700, fontSize: 21, letterSpacing: "-0.02em", margin: 0 }}>Copy it anywhere</h2>
                </div>
                <button className="focus-ring" onClick={() => setShowExport(false)} style={{ background: "none", border: "none", cursor: "pointer", color: C.ink }}><X size={18} /></button>
              </div>
              <p style={{ fontFamily: F.sans, fontSize: 13, color: C.muted, margin: "8px 0 12px", lineHeight: 1.5 }}>
                Destination, dates, the real forecast, and what you packed{dnu.length > 0 ? " — with DNU against what you didn't use" : ""}.
              </p>
              <textarea
                readOnly
                value={text}
                onFocus={(e) => e.target.select()}
                style={{ flex: 1, minHeight: 240, resize: "vertical", width: "100%", fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace", fontSize: 12, lineHeight: 1.55, color: C.ink, background: C.wash, border: `1px solid ${C.line}`, borderRadius: 10, padding: "11px 12px" }}
              />
              <button
                className="focus-ring"
                onClick={() => {
                  try {
                    navigator.clipboard.writeText(text);
                    setCopied(true);
                    setTimeout(() => setCopied(false), 1800);
                  } catch {
                    // Clipboard can be blocked; the textarea is still selectable.
                  }
                }}
                style={{ width: "100%", marginTop: 14, background: C.ink, color: C.canvas, border: "none", borderRadius: 12, padding: "13px 0", cursor: "pointer", fontFamily: F.sans, fontSize: 14, fontWeight: 600 }}
              >
                {copied ? "Copied" : "Copy to clipboard"}
              </button>
            </div>
          </div>
        );
      })()}

      {showPackCloset && (
        <div style={{ position: "fixed", inset: 0, background: "rgba(33,29,24,0.42)", display: "flex", alignItems: "center", justifyContent: "center", zIndex: 50, padding: 20 }} onClick={() => setShowPackCloset(false)}>
          <div onClick={(e) => e.stopPropagation()} style={{ background: C.canvas, borderRadius: 16, padding: "22px 22px 18px", width: 520, maxWidth: "100%", maxHeight: "88vh", overflowY: "auto" }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 12 }}>
              <div>
                <div style={{ ...EYEBROW, color: C.muted, marginBottom: 4 }}>your closet</div>
                <h2 style={{ fontFamily: F.disp, fontWeight: 700, fontSize: 21, letterSpacing: "-0.02em", margin: 0 }}>What are you taking?</h2>
              </div>
              <button className="focus-ring" onClick={() => setShowPackCloset(false)} style={{ background: "none", border: "none", cursor: "pointer", color: C.ink }}><X size={18} /></button>
            </div>
            <p style={{ fontFamily: F.sans, fontSize: 13, color: C.muted, margin: "8px 0 16px", lineHeight: 1.5 }}>
              {packedGarmentIds.size} packed — each piece counts against the row it belongs to.
            </p>
            <div className="fly-grid" style={{ gap: 10 }}>
              {garments.map((g) => {
                const on = packedGarmentIds.has(g.id);
                const row = rowForGarment(g);
                return (
                  <button
                    key={g.id}
                    className="focus-ring"
                    onClick={() => togglePackGarment(g)}
                    aria-pressed={on}
                    title={row ? row.label : "Packs as an extra"}
                    style={{ padding: 0, border: `2px solid ${on ? C.accent : C.line}`, borderRadius: 12, overflow: "hidden", background: C.wash, cursor: "pointer", position: "relative", textAlign: "left" }}
                  >
                    <span style={{ display: "block", aspectRatio: "4 / 5", background: C.wash }}>
                      {g.photo
                        ? <GarmentPhoto photo={g.photo} alt={g.name || ""} style={{ width: "100%", height: "100%", objectFit: "cover", display: "block" }} />
                        : <span style={{ display: "block", width: "100%", height: "100%", background: g.colour || C.line }} />}
                    </span>
                    {on && (
                      <span style={{ position: "absolute", top: 7, right: 7, width: 22, height: 22, borderRadius: "50%", background: C.accent, display: "grid", placeItems: "center" }}>
                        <Check size={13} color={C.canvas} />
                      </span>
                    )}
                    <span style={{ display: "block", padding: "7px 8px 8px" }}>
                      <span style={{ display: "block", fontFamily: F.sans, fontSize: 11.5, color: C.ink, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                        {g.name || g.category || "Piece"}
                      </span>
                      <span style={{ display: "block", fontFamily: F.sans, fontSize: 10.5, color: C.muted, marginTop: 1, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                        {row ? row.label : g.category ? "packs as an extra" : "set a category to match it"}
                      </span>
                    </span>
                  </button>
                );
              })}
            </div>
            <button
              className="focus-ring"
              onClick={() => setShowPackCloset(false)}
              style={{ width: "100%", marginTop: 16, background: C.ink, color: C.canvas, border: "none", borderRadius: 12, padding: "13px 0", cursor: "pointer", fontFamily: F.sans, fontSize: 14, fontWeight: 600 }}
            >
              Done
            </button>
          </div>
        </div>
      )}

      {openItem && (
        <ItemSheet
          key={openItem.id}
          item={openItem}
          rec={recommendFor(openItem, conditions, legs, tripDays, occasions)}
          own={owned.get(openItem.id)}
          options={closetMatchesFor(openItem, garments)}
          matches={shopMatches}
          shopping={openRow.shopping}
          onShop={() => openShopping(openItem)}
          onAnswer={setOwnedCounts}
          onTripCount={(n) => setHaveQty(openItem.id, n)}
          onPiece={(id) => toggleRowPiece(openItem.id, id)}
          onLeaveOut={() => { setLeftOut([openItem.id], true); setOpenRow(null); }}
          onBrowse={onFindIt && (() => { const covered = owned.get(openItem.id).missing === 0; setOpenRow(null); onFindIt(openItem, { covered }); })}
          onClose={() => setOpenRow(null)}
        />
      )}
    </div>
  );
}

/* ---------------------------------------------------
   SCREEN: SHELF (profile + explore)
--------------------------------------------------- */

function initials(name) {
  return name.split(" ").map((p) => p[0]).join("").toUpperCase();
}

function Avatar({ color, name, size = 40 }) {
  return (
    <div
      style={{
        width: size,
        height: size,
        borderRadius: "50%",
        background: color,
        color: "#F6F5F3",
        fontSize: size * 0.36,
        fontFamily: FONT_MONO,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        flexShrink: 0,
      }}
    >
      {initials(name)}
    </div>
  );
}

// What a saved trip can actually say about itself. Every value is read from
// the snapshot the planner stored — the real forecast, the rows marked packed,
// the garments chosen — so the card can't claim anything the trip doesn't hold.
function tripFacts(trip) {
  const t = (trip && trip.trip) || {};
  const rows = t.suggested || [];
  const c = t.conditions || null;
  const pieces = rows.reduce((n, r) => n + ((r.pieces || []).length), 0) + (t.extras || []).length;
  const packedRows = rows.filter((r) => r.packed || (r.pieces || []).length > 0).length;
  const ended = t.endDate ? new Date(t.endDate + "T00:00:00Z") < new Date() : false;
  return {
    weather: c ? `${c.minLo}–${c.maxHi}°C${c.rainDays > 0 ? `, rain ${c.rainDays}d` : ""}` : null,
    pieces,
    packedRows,
    ended,
    notes: t.notes || "",
  };
}

function LuggageCard({ trip, onOpen, onOpenAuthor, author, compact = false, onRemove, onNote }) {
  const facts = tripFacts(trip);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(facts.notes);
  return (
    <div
      className="trip-card"
      onClick={() => onOpen(trip)}
      style={{
        background: "#F6F5F3",
        borderRadius: 0,
        overflow: "hidden",
        
        cursor: "pointer",
        display: "flex",
        flexDirection: "column",
      }}
    >
      <div style={{ height: compact ? 110 : 140, background: `linear-gradient(155deg, ${trip.cover[0]}, ${trip.cover[1]})`, position: "relative" }}>
        {trip.tagged && (
          <div style={{ position: "absolute", bottom: 8, left: 8, display: "flex", alignItems: "center", gap: 4, background: "rgba(247,243,234,0.92)", borderRadius: 0, padding: "3px 8px", fontSize: 10, fontFamily: FONT_MONO, fontWeight: 600, letterSpacing: "0.14em" }}>
            <ShoppingBag size={9} /> shop this
          </div>
        )}
      </div>
      <div style={{ padding: "11px 12px 13px" }}>
        <h3 style={{ fontFamily: FONT_DISPLAY, letterSpacing: "-0.01em", lineHeight: 1.2, fontSize: 17, fontWeight: 600, margin: "0 0 3px" }}>{trip.title}</h3>
        <div style={{ fontSize: 11, color: "#8C8880", display: "flex", alignItems: "center", gap: 4, marginBottom: 8 }}>
          <MapPin size={9} />
          {trip.cities.join(" · ")}
        </div>
        <RouteStrip cities={trip.cities} w={compact ? 80 : 100} />

        {/* The facts the trip actually holds. Dates and weather are what you
            went into; pieces are what you put in the bag. Each line is omitted
            rather than faked when the trip doesn't have it — an older save with
            no stored forecast simply shows one line fewer. */}
        <div style={{ marginTop: 9, display: "flex", flexDirection: "column", gap: 2 }}>
          <div style={{ fontFamily: F.sans, fontSize: 11.5, color: C.ink }}>
            {trip.dates}{trip.duration ? ` · ${trip.duration}` : ""}
          </div>
          {facts.weather && (
            <div style={{ fontFamily: F.sans, fontSize: 11.5, color: C.muted }}>{facts.weather}</div>
          )}
          {facts.pieces > 0 && (
            <div style={{ fontFamily: F.sans, fontSize: 11.5, color: C.muted }}>
              {facts.pieces} {facts.pieces === 1 ? "piece" : "pieces"} packed
            </div>
          )}
          {facts.notes && !editing && (
            <div style={{ fontFamily: F.sans, fontSize: 11.5, color: C.ink, marginTop: 4, lineHeight: 1.4, fontStyle: "italic" }}>
              “{facts.notes.length > 90 ? facts.notes.slice(0, 90) + "…" : facts.notes}”
            </div>
          )}
        </div>

        {/* Notes, offered only once the trip is actually over. Asking someone
            how a trip went while they're still packing for it is noise — and a
            trip knowing it has ended is the hook the retrospective will hang
            off later. */}
        {onNote && facts.ended && (
          editing ? (
            <div onClick={(e) => e.stopPropagation()} style={{ marginTop: 10 }}>
              <textarea
                autoFocus
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                placeholder="What worked? What never left the bag?"
                rows={3}
                style={{ width: "100%", resize: "vertical", fontFamily: F.sans, fontSize: 12.5, lineHeight: 1.45, color: C.ink, background: C.canvas, border: `1px solid ${C.line}`, borderRadius: 10, padding: "9px 10px" }}
              />
              <div style={{ display: "flex", gap: 8, marginTop: 8 }}>
                <button
                  className="focus-ring"
                  onClick={() => { onNote(trip.id, draft.trim()); setEditing(false); }}
                  style={{ background: C.ink, color: C.canvas, border: "none", borderRadius: 9, padding: "7px 14px", cursor: "pointer", fontFamily: F.sans, fontSize: 12.5, fontWeight: 600 }}
                >
                  Save note
                </button>
                <button
                  className="focus-ring"
                  onClick={() => { setDraft(facts.notes); setEditing(false); }}
                  style={{ background: "none", border: "none", padding: "7px 4px", cursor: "pointer", fontFamily: F.sans, fontSize: 12.5, color: C.muted }}
                >
                  Cancel
                </button>
              </div>
            </div>
          ) : (
            <button
              className="focus-ring"
              onClick={(e) => { e.stopPropagation(); setDraft(facts.notes); setEditing(true); }}
              style={{ marginTop: 10, background: "none", border: "none", padding: 0, cursor: "pointer", fontFamily: F.sans, fontSize: 12, fontWeight: 600, color: C.accent, textDecoration: "underline" }}
            >
              {facts.notes ? "Edit note" : "How did it go?"}
            </button>
          )
        )}

        {/* author — the route from a place-based search to the person */}
        {author && onOpenAuthor && (
          <button
            className="focus-ring"
            onClick={(e) => {
              e.stopPropagation(); // don't open the trip
              onOpenAuthor(author.id);
            }}
            style={{
              display: "flex",
              alignItems: "center",
              gap: 7,
              background: "none",
              border: "none",
              padding: "9px 0 0",
              marginTop: 2,
              width: "100%",
              textAlign: "left",
              cursor: "pointer",
            }}
          >
            <Avatar color={author.avatar} name={author.name} size={22} />
            <span style={{ fontSize: 11.5, color: "#171512", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
              {author.name}
            </span>
          </button>
        )}

        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginTop: 9, paddingTop: 9, borderTop: "1px dashed #ECEAE6" }}>
          <span style={{ fontFamily: FONT_MONO, fontWeight: 600, letterSpacing: "0.14em", fontSize: 10, color: "#8C8880" }}>{trip.duration}</span>
          {onRemove ? (
            <button
              className="focus-ring"
              onClick={(e) => { e.stopPropagation(); onRemove(trip.id); }}
              style={{ display: "flex", alignItems: "center", gap: 4, background: "none", border: "none", color: "#8C8880", fontSize: 11, cursor: "pointer", padding: 0 }}
            >
              <X size={11} /> Remove
            </button>
          ) : (
            <span style={{ display: "flex", alignItems: "center", gap: 4, fontSize: 11, color: "#8C8880" }}>
              <Heart size={10} /> {trip.likes}
            </span>
          )}
        </div>
      </div>
    </div>
  );
}

// One step in the first-run setup card. Shows a numbered/checked marker, a
// short explanation, and a single action — kept deliberately minimal so a new
// user always knows the next thing to do.
function SetupStep({ done, icon: Icon, title, desc, cta, onClick }) {
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 13, background: "#FFFFFF", border: "1px solid #ECEAE6", borderRadius: 0, padding: "12px 14px" }}>
      <div style={{ width: 34, height: 34, borderRadius: "50%", flexShrink: 0, display: "flex", alignItems: "center", justifyContent: "center", background: done ? "#171512" : "#FFFFFF", color: done ? "#F6F5F3" : "#171512" }}>
        {done ? <Check size={17} /> : <Icon size={16} />}
      </div>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ fontSize: 15, fontWeight: 500 }}>{title}</div>
        <div style={{ fontSize: 11.5, color: "#8C8880", lineHeight: 1.45 }}>{desc}</div>
      </div>
      <button className="focus-ring" onClick={onClick} style={{ flexShrink: 0, background: done ? "transparent" : "#171512", color: done ? "#171512" : "#FFFFFF", border: done ? "1px solid #ECEAE6" : "none", borderRadius: 0, padding: "8px 16px", fontSize: 13, fontWeight: 500 }}>
        {cta}
      </button>
    </div>
  );
}

// Reusable empty-state panel for the You tab's sections.
// An empty state is an invitation to act, not a mood: one display-face line naming
// what's missing, then the single action that fixes it. No dashed box, no
// decorative icon, no apology — the space around it does the framing.
function EmptyState({ icon: _icon, title, body, cta, onClick }) {
  return (
    <div style={{ padding: "48px 0 40px", borderTop: `1px solid ${C.haze}` }}>
      <div style={{ fontFamily: FONT_DISPLAY, letterSpacing: "-0.02em", lineHeight: 1.1, fontSize: 22, fontWeight: 700, marginBottom: 10 }}>{title}</div>
      {body && <p style={{ fontSize: 15, color: C.stone, margin: "0 0 28px", lineHeight: 1.55, maxWidth: 380 }}>{body}</p>}
      {cta && (
        <button className="focus-ring" onClick={onClick} style={{ ...BTN_PRIMARY, width: "auto", display: "inline-block" }}>
          {cta}
        </button>
      )}
    </div>
  );
}

// The "You" tab — the user's own space: their profile, saved trips, closet, and
// liked pieces. Social discovery (following other travellers, exploring their
// luggages) is intentionally left out of v1 so the experience is focused and
// makes sense before there's a user base; the plumbing can be reintroduced
// later. A brand-new account is guided by a two-step setup that leads straight
// to the two things that make everything else work: the closet and a first trip.
/* ---------------------------------------------------
   CLOSET PHOTOS
   A phone photo is ~2.4MB; as a base64 data URL that's ~3.2MB, and
   localStorage caps around 5MB per origin — so two untouched photos would
   fill the closet's entire budget and the third write would throw mid-save.
   Everything is downscaled to a thumbnail before it goes anywhere near
   storage. When the closet moves to Supabase Storage this function keeps its
   job (shrink before upload); only the destination changes.
--------------------------------------------------- */
const PHOTO_MAX_W = 400;
const PHOTO_MAX_H = 500;
const PHOTO_QUALITY = 0.7;

async function resizePhotoFile(file) {
  if (!file || !file.type.startsWith("image/")) {
    throw new Error("That file isn't an image.");
  }
  // createImageBitmap applies EXIF rotation, so photos taken in portrait on a
  // phone don't land sideways. Older Safari lacks the option, hence the
  // fallback through an <img>, which the browser orients itself.
  let bitmap;
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  } catch {
    bitmap = await new Promise((resolve, reject) => {
      const img = new Image();
      const url = URL.createObjectURL(file);
      img.onload = () => { URL.revokeObjectURL(url); resolve(img); };
      img.onerror = () => {
        URL.revokeObjectURL(url);
        // HEIC from an iPhone that Safari didn't transcode lands here.
        reject(new Error("That image format isn't supported. Try a JPEG or PNG."));
      };
      img.src = url;
    });
  }

  const w = bitmap.width || 1;
  const h = bitmap.height || 1;
  const scale = Math.min(PHOTO_MAX_W / w, PHOTO_MAX_H / h, 1);
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(w * scale));
  canvas.height = Math.max(1, Math.round(h * scale));
  const ctx = canvas.getContext("2d");
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  if (bitmap.close) bitmap.close();
  return canvas.toDataURL("image/jpeg", PHOTO_QUALITY);
}

// Draws a garment's photo wherever it came from. Camera photos are base64 and
// can't fail; link photos are fetched through api/image.js and can, so a
// broken one falls back to a plain tile instead of the browser's torn-page icon.
function GarmentPhoto({ photo, alt, style, onFail }) {
  const [failed, setFailed] = useState(false);
  if (failed) {
    return (
      <div role={alt ? "img" : undefined} aria-label={alt || undefined} style={{ ...style, minHeight: "100%", display: "grid", placeItems: "center", background: C.wash, color: C.muted }}>
        <ShoppingBag size={18} />
      </div>
    );
  }
  return <img src={garmentPhotoSrc(photo)} alt={alt} onError={() => { setFailed(true); onFail && onFail(); }} style={style} />;
}

// Adds or swaps one garment's photo: pick a file, or paste a screenshot. A big
// tile while there's no photo to show, a small button once there is.
function PhotoPicker({ empty, onPhoto, onBusy }) {
  const fileRef = useRef(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const take = async (file) => {
    if (!file) return;
    setBusy(true);
    onBusy && onBusy(true);
    setError("");
    try {
      onPhoto(await resizePhotoFile(file));
    } catch (err) {
      setError(err.message || "That photo couldn't be added.");
    } finally {
      setBusy(false);
      onBusy && onBusy(false);
    }
  };
  const takeRef = useRef(take);
  takeRef.current = take;
  useEffect(() => {
    // Only when the clipboard holds a picture, so pasting text still works.
    const onPaste = (e) => {
      const file = Array.from(e.clipboardData?.files || []).find((f) => f.type.startsWith("image/"));
      if (file) { e.preventDefault(); takeRef.current(file); }
    };
    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
  }, []);

  return (
    <div style={{ marginBottom: 20 }}>
      <input ref={fileRef} type="file" accept="image/*" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; take(f); }} style={{ display: "none" }} aria-hidden="true" tabIndex={-1} />
      <button type="button" className="focus-ring" disabled={busy} onClick={() => fileRef.current && fileRef.current.click()}
        style={empty
          ? { width: "100%", minHeight: 150, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 8, background: C.wash, border: `1.5px dashed ${C.soft}`, borderRadius: 14, color: C.ink, fontFamily: F.sans, fontSize: 15, fontWeight: 600, cursor: busy ? "wait" : "pointer" }
          : { ...CHIP, minHeight: 44, padding: "0 16px", fontSize: 13, cursor: busy ? "wait" : "pointer" }}>
        <Plus size={empty ? 20 : 13} /> {busy ? "Adding…" : empty ? "Add a photo or screenshot" : "Use a different photo"}
        {empty && !busy && <span className="fly-paste-hint" style={{ fontSize: 13, fontWeight: 400, color: C.soft }}>Choose a file, or copy a screenshot and paste it here</span>}
      </button>
      {error && <p role="alert" style={{ fontFamily: F.sans, fontSize: 13, lineHeight: 1.45, color: C.accent, margin: "10px 0 0" }}>{error}</p>}
    </div>
  );
}

// Picking one type sets everything the packing engine needs, without asking
// three questions. No type picked leaves the garment as it was.
function withType(garment, kind) {
  const type = GARMENT_TYPES.find((a) => a.kind === kind);
  return {
    ...garment,
    kind: kind || null,
    category: type?.category ?? garment.category ?? null,
    climate: type?.climate ?? garment.climate ?? null,
  };
}

// "What is it?" A search box that opens the whole list, so it works for people
// who know the word and people who'd rather look.
function TypePicker({ kind, onPick }) {
  const id = useId();
  const boxRef = useRef(null);
  const listRef = useRef(null);
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const [at, setAt] = useState(0);
  const chosen = GARMENT_TYPES.find((a) => a.kind === kind) || null;
  const matches = searchTypes(text);
  const found = matches.length > 0 ? matches : OTHER_TYPES; // never a dead end
  const grouped = !text.trim();

  const show = () => {
    if (open) return;
    setText("");
    setAt(Math.max(0, GARMENT_TYPES.indexOf(chosen)));
    setOpen(true);
  };
  useEffect(() => {
    if (!open) return;
    // Bring the field to the top, or a phone keyboard hides the list under it.
    boxRef.current?.scrollIntoView({ block: "start" });
    const away = (e) => { if (!boxRef.current?.contains(e.target)) setOpen(false); };
    document.addEventListener("mousedown", away);
    return () => document.removeEventListener("mousedown", away);
  }, [open]);
  useEffect(() => {
    // Scrolls the list only; scrollIntoView would move the whole sheet too.
    const list = listRef.current, row = open && list?.querySelector('[aria-selected="true"]');
    if (!row) return;
    if (row.offsetTop < list.scrollTop) list.scrollTop = row.offsetTop - 30;
    else if (row.offsetTop + row.offsetHeight > list.scrollTop + list.clientHeight) list.scrollTop = row.offsetTop + row.offsetHeight - list.clientHeight;
  }, [open, at]);

  const choose = (t) => { onPick(t.kind); setOpen(false); };
  const onKeyDown = (e) => {
    if (!open) {
      if (e.key === "ArrowDown" || e.key === "Enter") { e.preventDefault(); show(); }
      return;
    }
    if (e.key === "ArrowDown") { e.preventDefault(); setAt((i) => Math.min(i + 1, found.length - 1)); }
    if (e.key === "ArrowUp") { e.preventDefault(); setAt((i) => Math.max(i - 1, 0)); }
    if (e.key === "Enter") { e.preventDefault(); if (found[at]) choose(found[at]); }
    if (e.key === "Escape") { e.stopPropagation(); setOpen(false); }
    if (e.key === "Tab") setOpen(false);
  };

  return (
    <div ref={boxRef} style={{ scrollMarginTop: 12 }}>
      <label htmlFor={`${id}-input`} style={{ display: "block", fontFamily: F.sans, fontSize: 14, fontWeight: 600, color: C.ink, margin: "0 0 2px" }}>What is it?</label>
      <p style={{ fontFamily: F.sans, fontSize: 13, color: C.soft, margin: "0 0 8px", lineHeight: 1.45 }}>This is what lets a trip know you already own it.</p>
      <div style={{ position: "relative" }}>
        <input
          id={`${id}-input`}
          className="focus-ring"
          type="text"
          role="combobox"
          aria-expanded={open}
          aria-controls={`${id}-list`}
          aria-autocomplete="list"
          aria-activedescendant={open && found[at] ? `${id}-${found[at].id}` : undefined}
          autoComplete="off"
          value={open ? text : chosen?.label || ""}
          placeholder={open && chosen ? chosen.label : "Search, or choose from the list"}
          onFocus={show}
          onClick={show}
          onChange={(e) => { setOpen(true); setText(e.target.value); setAt(0); }}
          onKeyDown={onKeyDown}
          style={{ width: "100%", height: 52, padding: "0 44px 0 16px", borderRadius: 14, border: `1px solid ${C.line}`, background: C.wash, color: C.ink, fontFamily: F.sans, fontSize: 16 }}
        />
        <ChevronDown size={18} color={C.soft} aria-hidden="true" style={{ position: "absolute", right: 16, top: 17, pointerEvents: "none" }} />
      </div>
      {open && matches.length === 0 && (
        <p role="status" style={{ fontFamily: F.sans, fontSize: 13, color: C.soft, margin: "8px 2px 0" }}>Nothing matches. Try another word, or choose the closest one here.</p>
      )}
      {open && (
        <div id={`${id}-list`} ref={listRef} role="listbox" aria-label="Types of item" style={{ position: "relative", marginTop: 8, maxHeight: 268, overflowY: "auto", border: `1px solid ${C.line}`, borderRadius: 14, background: C.canvas }}>
          {found.map((t, i) => (
            <React.Fragment key={t.id}>
              {grouped && (i === 0 || found[i - 1].category !== t.category) && (
                <div role="presentation" style={{ padding: "12px 16px 4px", fontFamily: F.sans, fontSize: 12.5, color: C.soft, textTransform: "capitalize" }}>{t.category}</div>
              )}
              <button type="button" role="option" id={`${id}-${t.id}`} tabIndex={-1} aria-selected={i === at}
                onClick={() => choose(t)} onMouseMove={() => i !== at && setAt(i)}
                style={{ display: "flex", alignItems: "center", justifyContent: "space-between", width: "100%", minHeight: 44, padding: "0 16px", border: "none", textAlign: "left", background: i === at ? C.wash : C.canvas, color: C.ink, fontFamily: F.sans, fontSize: 15, fontWeight: t === chosen ? 600 : 400 }}>
                {t.label}{t === chosen && <Check size={16} />}
              </button>
            </React.Fragment>
          ))}
        </div>
      )}
    </div>
  );
}

/* ---------------------------------------------------
   SCREEN: CLOSET
   A wardrobe, not a packing checklist. One card per real garment, photo-led,
   because the photo IS the thing — nobody remembers "tops, 3". Adding means
   picking several photos at once and sorting them after, which is the only way
   uploading a whole wardrobe is ever going to happen.

   The archetype deck (WARDROBE_ARCHETYPES, "Tank tops ×3") still exists and is
   still used during trip setup, where a fast rough answer beats an accurate
   slow one. Packing counts both.
--------------------------------------------------- */
function ClosetScreen({ garments, onAdd, onUpdate, onRemove, query = "", onGoTo, archetypeCount = 0, onQuickSetup }) {
  const fileRef = useRef(null);
  const [busy, setBusy] = useState(false);
  const [filter, setFilter] = useState("all");
  const [open, setOpen] = useState(null); // garment being edited
  const [addingLink, setAddingLink] = useState(false);

  const q = query.trim().toLowerCase();
  const visible = useMemo(() => {
    return garments.filter((g) => {
      if (filter !== "all" && g.category !== filter) return false;
      if (!q) return true;
      return [g.name, g.category, g.kind].filter(Boolean).some((f) => String(f).toLowerCase().includes(q));
    });
  }, [garments, filter, q]);

  // Only offer categories the user actually owns — a filter row of nine chips
  // where seven are empty is noise.
  const usedCategories = useMemo(() => {
    const set = new Set(garments.map((g) => g.category).filter(Boolean));
    return CLOSET_CATEGORY_ORDER.filter((c) => set.has(c));
  }, [garments]);

  const handleFiles = async (e) => {
    const files = Array.from(e.target.files || []);
    e.target.value = "";
    if (files.length === 0) return;
    setBusy(true);
    try {
      // Sequential: each decode holds a full-size bitmap, and a phone will kill
      // the tab if you decode twenty at once.
      const made = [];
      for (const f of files) {
        const photo = await resizePhotoFile(f);
        made.push({ id: newGarmentId(), photo, name: "", kind: null, category: null, climate: null, colour: null });
      }
      onAdd(made);
    } catch (err) {
      alert(err.message || "Those photos couldn't be added.");
    } finally {
      setBusy(false);
    }
  };

  const uncategorised = garments.filter((g) => !g.category).length;

  return (
    <div>
      <input ref={fileRef} type="file" accept="image/*" multiple onChange={handleFiles} style={{ display: "none" }} aria-hidden="true" tabIndex={-1} />

      <header style={{ padding: "2px 18px 14px" }}>
        <h1 style={{ fontFamily: F.disp, fontWeight: 700, fontSize: 30, lineHeight: 1.02, letterSpacing: "-0.02em", margin: 0 }}>Closet</h1>
        <div style={{ display: "flex", alignItems: "center", gap: 8, marginTop: 8, flexWrap: "wrap" }}>
          <span style={{ ...CHIP, color: C.muted }}>
            <span style={{ color: C.ink }}>{garments.length}</span> {garments.length === 1 ? "piece" : "pieces"}
          </span>
          {uncategorised > 0 && (
            <span style={{ ...CHIP, color: C.accent, borderColor: C.line }}>{uncategorised} to sort</span>
          )}
          <span style={{ display: "flex", gap: 8, marginLeft: "auto" }}>
            <button
              className="focus-ring"
              disabled={busy}
              onClick={() => fileRef.current && fileRef.current.click()}
              style={{ ...CHIP, cursor: busy ? "wait" : "pointer", background: C.ink, color: C.canvas, borderColor: C.ink, opacity: busy ? 0.7 : 1 }}
            >
              <Plus size={12} /> {busy ? "Adding…" : "Add photos"}
            </button>
            <button className="focus-ring" onClick={() => setAddingLink(true)} style={{ ...CHIP, cursor: "pointer" }}>
              <Plus size={12} /> Add by link
            </button>
          </span>
        </div>
      </header>

      {garments.length === 0 ? (
        <div style={{ padding: "8px 18px 20px" }}>
          <div style={{ border: `1px solid ${C.line}`, background: C.wash, borderRadius: 16, padding: "48px 26px", textAlign: "center" }}>
            <div style={{ display: "flex", justifyContent: "center", marginBottom: 16 }}>
              <ShoppingBag size={24} color={C.ink} />
            </div>
            <h2 style={{ fontFamily: F.disp, fontWeight: 700, fontSize: 26, letterSpacing: "-0.02em", lineHeight: 1.1, margin: "0 0 10px" }}>
              Your wardrobe, in one place
            </h2>
            <p style={{ fontFamily: F.sans, fontSize: 15, lineHeight: 1.55, color: C.muted, maxWidth: 400, margin: "0 auto 22px" }}>
              Photograph what you own, or pick straight from your camera roll — several at once. Every trip then knows what you already have, and only suggests what's missing.
            </p>
            <button
              className="focus-ring"
              disabled={busy}
              onClick={() => fileRef.current && fileRef.current.click()}
              style={{ display: "inline-flex", alignItems: "center", gap: 9, background: C.ink, color: C.canvas, border: "none", borderRadius: 14, padding: "14px 26px", fontFamily: F.sans, fontSize: 14, fontWeight: 600, cursor: "pointer" }}
            >
              <Plus size={16} /> Add your first pieces
            </button>
            {archetypeCount > 0 && (
              <p style={{ fontFamily: F.sans, fontSize: 12.5, color: C.muted, margin: "18px 0 0" }}>
                You've already told a trip you own {archetypeCount} {archetypeCount === 1 ? "type" : "types"} of thing. Adding photos here makes those real.
              </p>
            )}
          </div>
        </div>
      ) : (
        <>
          {usedCategories.length > 1 && (
            <div style={{ display: "flex", gap: 7, flexWrap: "wrap", padding: "0 18px 4px" }}>
              {["all", ...usedCategories].map((c) => (
                <button
                  key={c}
                  className="focus-ring"
                  onClick={() => setFilter(c)}
                  style={{ ...CHIP, cursor: "pointer", textTransform: "capitalize",
                    background: filter === c ? C.ink : C.wash,
                    color: filter === c ? C.canvas : C.ink,
                    borderColor: filter === c ? C.ink : C.line }}
                >
                  {c}
                </button>
              ))}
            </div>
          )}

          <div className="fly-grid" style={{ gap: 10, padding: "14px 12px 8px", alignItems: "start" }}>
            {visible.map((g) => (
              <button
                key={g.id}
                className="focus-ring"
                onClick={() => setOpen(g)}
                style={{ padding: 0, border: `1px solid ${C.line}`, background: C.wash, borderRadius: 14, overflow: "hidden", cursor: "pointer", textAlign: "left", display: "block", width: "100%" }}
              >
                <div style={{ aspectRatio: "3 / 4", background: C.canvas, overflow: "hidden" }}>
                  {g.photo ? (
                    <GarmentPhoto photo={g.photo} alt={g.name || g.category || "Garment"} style={{ width: "100%", height: "100%", objectFit: "cover", display: "block" }} />
                  ) : (
                    <div style={{ width: "100%", height: "100%", display: "grid", placeItems: "center", color: C.muted, fontFamily: F.sans, fontSize: 11 }}>No photo</div>
                  )}
                </div>
                <div style={{ padding: "8px 10px 10px" }}>
                  <div style={{ fontFamily: F.sans, fontSize: 12.5, fontWeight: 600, color: C.ink, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                    {g.name || (g.category ? g.category[0].toUpperCase() + g.category.slice(1) : "Untitled")}
                  </div>
                  <div style={{ fontFamily: F.sans, fontSize: 11, color: g.category ? C.muted : C.accent, marginTop: 1, textTransform: "capitalize" }}>
                    {g.category || "Tap to sort"}
                  </div>
                </div>
              </button>
            ))}
          </div>

          {visible.length === 0 && (
            <p style={{ fontFamily: F.sans, fontSize: 14, color: C.muted, padding: "20px 18px" }}>
              Nothing here matches that.
            </p>
          )}
        </>
      )}

      {addingLink && (
        <AddByLink
          onClose={() => setAddingLink(false)}
          onSave={(g) => { onAdd([g]); setAddingLink(false); }}
        />
      )}

      {open && (
        <GarmentDetail
          garment={open}
          onClose={() => setOpen(null)}
          onSave={(g) => { onUpdate(g); setOpen(null); }}
          onRemove={(id) => { onRemove(id); setOpen(null); }}
        />
      )}
    </div>
  );
}

// Paste a product link, see what the page says about itself, confirm. Nothing
// is saved until the user has looked at it: shops mislabel their own pages, and
// this ends up in someone's wardrobe.
function AddByLink({ onClose, onSave }) {
  const [link, setLink] = useState("");
  const [page, setPage] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const look = async (e) => {
    e.preventDefault();
    if (!link.trim() || loading) return;
    setLoading(true);
    setError("");
    try {
      const found = await unfurlLink(link);
      setPage(found);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  // Everything goes, the link included. A link left behind gets the next paste
  // added to its end, and the piece is saved under the wrong shop.
  const startOver = () => {
    setLink("");
    setPage(null);
    setError("");
  };

  return (
    <div className="fly-sheet" role="dialog" aria-label="Add by link" style={{ zIndex: 60, background: C.canvas }}>
      <div style={{ padding: "16px 18px 0" }}>
        <button
          className="focus-ring"
          onClick={onClose}
          aria-label="Close"
          style={{ width: 34, height: 34, borderRadius: "50%", background: C.wash, border: 0, display: "grid", placeItems: "center", cursor: "pointer" }}
        >
          <ArrowLeft size={17} />
        </button>
        <h2 style={{ fontFamily: F.disp, fontWeight: 700, fontSize: 26, letterSpacing: "-0.02em", lineHeight: 1.1, margin: "18px 0 6px" }}>Add by link</h2>
      </div>

      {page ? (
        <LinkResult page={page} onSave={onSave} onBack={startOver} />
      ) : (
        <form onSubmit={look} style={{ padding: "0 18px 18px" }}>
          <label htmlFor="fly-link" style={{ display: "block", fontFamily: F.sans, fontSize: 14, color: C.muted, lineHeight: 1.5, marginBottom: 12 }}>
            Paste the page of something you own. We'll read its name, photo and price.
          </label>
          <input
            id="fly-link"
            autoFocus
            type="text"
            inputMode="url"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            value={link}
            onChange={(e) => setLink(e.target.value)}
            placeholder="https://"
            className="focus-ring"
            style={{ width: "100%", boxSizing: "border-box", padding: "10px 0", border: "none", borderBottom: `1px solid ${C.ink}`, borderRadius: 0, background: "transparent", fontFamily: F.sans, fontSize: 16, color: C.ink, outline: "none" }}
          />
          <p role="status" style={{ fontFamily: F.sans, fontSize: 13, lineHeight: 1.45, color: C.accent, margin: "10px 0 0", minHeight: 19 }}>{error}</p>
          <button type="submit" className="focus-ring" disabled={loading || !link.trim()} style={{ ...LINK_PRIMARY, marginTop: 10, cursor: loading ? "wait" : "pointer", opacity: loading || !link.trim() ? 0.5 : 1 }}>
            {loading ? "Reading the page…" : "Find it"}
          </button>
        </form>
      )}
    </div>
  );
}

const LINK_PRIMARY = { display: "block", width: "100%", textAlign: "center", background: C.ink, color: C.canvas, border: 0, fontFamily: F.sans, fontSize: 14, fontWeight: 600, padding: 16, borderRadius: 14 };

// What a link turned up, before it's saved. One form in every case, filled in
// as far as the page let us: some shops refuse to be read at all, and the ones
// that don't often have a clumsy title. The price is the exception. It is only
// ever the page's, so it's shown and never asked for.
function LinkResult({ page, onSave, onBack }) {
  const [name, setName] = useState(page.title || "");
  const [photo, setPhoto] = useState(null);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false); // the shop named a photo that won't load
  const [kind, setKind] = useState("");

  const shown = photo || (failed ? null : page.image);
  const ready = !busy && Boolean(name.trim());
  const facts = [
    page.price != null ? formatPrice(page.price, page.currency) : page.note ? null : "No price found on the page",
    page.siteName || siteFromUrl(page.url),
  ].filter(Boolean).join(" · ");

  return (
    <>
      <div style={{ padding: "10px 18px 18px", flex: 1 }}>
        {page.note && (
          <p role="status" style={{ fontFamily: F.sans, fontSize: 14, lineHeight: 1.5, color: C.muted, margin: "0 0 18px" }}>
            {page.note} Add the details yourself and we'll keep the link.
          </p>
        )}
        {shown && (
          <div style={{ width: 180, aspectRatio: "3 / 4", background: C.wash, borderRadius: 14, overflow: "hidden", marginBottom: 12 }}>
            <GarmentPhoto key={shown} photo={shown} alt={name || "Product"} onFail={() => setFailed(true)} style={{ width: "100%", height: "100%", objectFit: "cover", display: "block" }} />
          </div>
        )}
        {failed && !photo && (
          <p role="status" style={{ fontFamily: F.sans, fontSize: 14, lineHeight: 1.5, color: C.soft, margin: "0 0 12px" }}>The shop's photo didn't load, so add your own.</p>
        )}
        <PhotoPicker empty={!shown} onPhoto={setPhoto} onBusy={setBusy} />
        <label htmlFor="fly-link-name" style={{ display: "block", fontFamily: F.sans, fontSize: 11, fontWeight: 600, letterSpacing: "0.12em", textTransform: "uppercase", color: C.muted, marginBottom: 6 }}>Name</label>
        <input
          id="fly-link-name"
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="White ribbed tank"
          className="focus-ring"
          style={{ width: "100%", boxSizing: "border-box", padding: "10px 0", border: "none", borderBottom: `1px solid ${C.ink}`, borderRadius: 0, background: "transparent", fontFamily: F.sans, fontSize: 16, color: C.ink, outline: "none", marginBottom: 6 }}
        />
        <div style={{ fontFamily: F.sans, fontSize: 13.5, color: C.muted, marginTop: 4, marginBottom: 24 }}>{facts}</div>
        <TypePicker kind={kind} onPick={setKind} />
      </div>
      <div style={{ padding: `14px 18px calc(14px + env(safe-area-inset-bottom))`, borderTop: `1px solid ${C.line}`, background: C.canvas, position: "sticky", bottom: 0 }}>
        <button
          className="focus-ring"
          disabled={!ready}
          onClick={() => onSave(withType(garmentFromLink(newGarmentId(), { ...page, title: name.trim(), image: shown }), kind))}
          style={{ ...LINK_PRIMARY, cursor: ready ? "pointer" : "default", opacity: ready ? 1 : 0.5 }}
        >
          Add to closet
        </button>
        <button className="focus-ring" onClick={onBack} style={{ ...TEXT_LINK, display: "block", margin: "12px auto 0", cursor: "pointer", textDecoration: "underline" }}>
          Use a different link
        </button>
      </div>
    </>
  );
}

// One garment, full screen. Naming is optional — most people won't, and a
// wardrobe of unnamed photos is still a wardrobe. Category is what packing
// needs, so that's the thing the sheet actually pushes.
function GarmentDetail({ garment, onClose, onSave, onRemove }) {
  const [name, setName] = useState(garment.name || "");
  const [kind, setKind] = useState(garment.kind || "");
  const [photo, setPhoto] = useState(garment.photo || null);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);

  // Only pieces added by link have somewhere to go back to.
  const source = garment.linkUrl ? buyLinkFor(garment) : null;

  const save = () => onSave(withType({ ...garment, photo, name: name.trim() }, kind));

  return (
    <div className="fly-sheet" style={{ zIndex: 60, background: C.canvas }}>
      <div style={{ position: "relative", background: C.wash, flexShrink: 0 }}>
        {photo && !failed ? (
          <GarmentPhoto key={photo} photo={photo} alt="" onFail={() => setFailed(true)} style={{ width: "100%", maxHeight: 380, objectFit: "contain", display: "block" }} />
        ) : (
          <div style={{ height: 66 }} />
        )}
        <button
          className="focus-ring"
          onClick={onClose}
          aria-label="Close"
          style={{ position: "absolute", top: 16, left: 16, width: 34, height: 34, borderRadius: "50%", background: "rgba(255,255,255,.92)", border: 0, display: "grid", placeItems: "center", cursor: "pointer", boxShadow: "0 2px 8px rgba(0,0,0,.15)" }}
        >
          <ArrowLeft size={17} />
        </button>
      </div>

      <div style={{ padding: "18px 18px 0", flex: 1 }}>
        <PhotoPicker empty={!photo || failed} onPhoto={(p) => { setPhoto(p); setFailed(false); }} onBusy={setBusy} />
        {source && source.exact && (
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, flexWrap: "wrap", marginBottom: 22, fontFamily: F.sans, fontSize: 13.5, color: C.muted }}>
            {garment.price != null && hasRealPrice(garment) && (
              <span><span style={{ color: C.ink, fontWeight: 600 }}>{formatPrice(garment.price, garment.currency)}</span> when you added it</span>
            )}
            <a
              href={source.url}
              target="_blank"
              rel={source.tracked ? "noopener noreferrer sponsored" : "noopener noreferrer"}
              className="focus-ring"
              style={{ display: "inline-flex", alignItems: "center", gap: 5, color: C.ink }}
            >
              View on {siteFromUrl(source.url)} <ExternalLink size={12} />
            </a>
          </div>
        )}
        <label style={{ display: "block", fontFamily: F.sans, fontSize: 11, fontWeight: 600, letterSpacing: "0.12em", textTransform: "uppercase", color: C.muted, marginBottom: 6 }}>
          Name <span style={{ textTransform: "none", letterSpacing: 0, fontWeight: 500 }}>(optional)</span>
        </label>
        <input
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="White ribbed tank"
          className="focus-ring"
          style={{ width: "100%", boxSizing: "border-box", padding: "10px 0", border: "none", borderBottom: `1px solid ${C.ink}`, background: "transparent", fontFamily: F.sans, fontSize: 15, color: C.ink, outline: "none" }}
        />

        <div style={{ marginTop: 24 }}><TypePicker kind={kind} onPick={setKind} /></div>

        <button
          className="focus-ring"
          onClick={() => onRemove(garment.id)}
          style={{ ...TEXT_LINK, cursor: "pointer", marginTop: 28, textDecoration: "underline", fontSize: 13 }}
        >
          Remove this piece
        </button>
      </div>

      <div style={{ padding: `14px 18px calc(14px + env(safe-area-inset-bottom))`, borderTop: `1px solid ${C.line}`, background: C.canvas, position: "sticky", bottom: 0 }}>
        <button
          className="focus-ring"
          onClick={save}
          disabled={busy}
          style={{ display: "block", width: "100%", textAlign: "center", background: C.ink, color: C.canvas, border: 0, fontFamily: F.sans, fontSize: 14, fontWeight: 600, padding: 16, borderRadius: 14, cursor: "pointer" }}
        >
          Save
        </button>
      </div>
    </div>
  );
}

/* ---------------------------------------------------
   SCREEN: SHOP THE LOOK
   Product detail. Built to carry several photos — an `images` array on the
   product populates the carousel the moment a real feed provides one. Until
   then it degrades to the single image ProductVisual already resolves, and
   the dots hide themselves rather than showing a carousel of one.
--------------------------------------------------- */
function ShopTheLook({ item, liked = [], onToggleLike, onClose, onAddToCloset }) {
  const [frame, setFrame] = useState(0);
  if (!item) return null;

  const images = Array.isArray(item.images) && item.images.length > 0 ? item.images : [null];
  const saved = liked.some((l) => l.id === item.id);
  const { url, tracked, exact } = buyLinkFor(item);
  const onSale = exact && item.was && item.was > item.price;

  return (
    <div className="fly-sheet" style={{ zIndex: 60, background: C.canvas }}>
      <div style={{ position: "relative", flexShrink: 0, background: C.wash, padding: "18px 24px" }}>
        <ProductVisual
          imageUrl={images[frame] || item.imageUrl}
          imageFallback={item.imageFallback}
          color={item.color}
          kind={item.kind}
          height={340}
          radius={0}
          fit="contain"
        />
        <button
          className="focus-ring"
          onClick={onClose}
          aria-label="Back"
          style={{ position: "absolute", top: 16, left: 16, width: 34, height: 34, borderRadius: "50%", background: "rgba(255,255,255,.92)", border: 0, display: "grid", placeItems: "center", cursor: "pointer", boxShadow: "0 2px 8px rgba(0,0,0,.15)" }}
        >
          <ArrowLeft size={17} />
        </button>
        <button
          className="focus-ring"
          onClick={() => onToggleLike && onToggleLike(item)}
          aria-pressed={saved}
          aria-label={saved ? "Remove from To buy" : "Save to To buy"}
          style={{ position: "absolute", top: 16, right: 16, width: 34, height: 34, borderRadius: "50%", background: "rgba(255,255,255,.92)", border: 0, display: "grid", placeItems: "center", cursor: "pointer", boxShadow: "0 2px 8px rgba(0,0,0,.15)" }}
        >
          <Heart size={16} color={saved ? C.accent : C.muted} fill={saved ? C.accent : "none"} />
        </button>
        {images.length > 1 && (
          <div style={{ position: "absolute", bottom: 14, left: 0, right: 0, display: "flex", gap: 6, justifyContent: "center" }}>
            {images.map((_, i) => (
              <button
                key={i}
                onClick={() => setFrame(i)}
                aria-label={`Photo ${i + 1}`}
                style={{ width: 6, height: 6, borderRadius: "50%", border: 0, padding: 0, cursor: "pointer", background: i === frame ? "#fff" : "rgba(255,255,255,.55)" }}
              />
            ))}
          </div>
        )}
      </div>

      <div style={{ padding: "18px 18px 0", flex: 1 }}>
        <div style={{ fontFamily: F.sans, fontSize: 11, fontWeight: 600, letterSpacing: "0.12em", textTransform: "uppercase", color: C.muted }}>
          {item.category || "the look"}
        </div>
        <h2 style={{ fontFamily: F.disp, fontWeight: 700, fontSize: 26, letterSpacing: "-0.02em", margin: "5px 0 4px" }}>{item.title}</h2>
        <div style={{ fontFamily: F.sans, fontSize: 13.5, color: C.muted, lineHeight: 1.5 }}>
          {exact ? <>${item.price}{onSale && <span style={{ textDecoration: "line-through", marginLeft: 6 }}>${item.was}</span>} · {item.store}</> : "Price shown on Amazon"}
        </div>

        <button
          className="focus-ring"
          onClick={() => onAddToCloset && onAddToCloset(item)}
          style={{ display: "inline-flex", alignItems: "center", gap: 7, marginTop: 16, ...CHIP, cursor: "pointer" }}
        >
          <Plus size={12} /> I already own this
        </button>
      </div>

      <div style={{ padding: `14px 18px calc(14px + env(safe-area-inset-bottom))`, borderTop: `1px solid ${C.line}`, background: C.canvas, position: "sticky", bottom: 0 }}>
        <a
          href={url}
          target="_blank"
          rel={tracked ? "noopener noreferrer sponsored" : "noopener noreferrer"}
          className="focus-ring"
          onClick={() => fly("outbound", { store: item.store || "unknown", tracked, kind: item.kind || "unknown" })}
          style={{ display: "block", width: "100%", textAlign: "center", background: C.ink, color: C.canvas, fontFamily: F.sans, fontSize: 14, fontWeight: 600, letterSpacing: "0.01em", padding: 16, borderRadius: 14, textDecoration: "none" }}
        >
          {exact ? `Shop the look · $${item.price}` : "Find on Amazon"}
        </a>
        <p style={{ textAlign: "center", fontSize: 11, color: C.muted, margin: "9px 0 0" }}>
          Links open the retailer. We may earn a small commission at no cost to you.
        </p>
      </div>
    </div>
  );
}

/* ---------------------------------------------------
   SCREEN: FEED
   The shoppable surface. "For you" ranks real catalogue products; when a trip
   is saved it prioritises the kinds that trip actually calls for, so the feed
   is trip-aware without duplicating the planner. "To buy" is everything the
   user has hearted — one action, two jobs: it fills the cart and feeds the
   taste engine that ranks this list.
--------------------------------------------------- */
function FeedScreen({ liked, setLiked, savedTrips = [], focusKind = null, onClearFocus, segment = "foryou", onSegment, query = "", onOpenLook, onGoTo, products = CATALOG }) {
  // The feed is general by default. A trip is a filter you opt into, not the
  // only way in — browsing without a trip is a first-class use.
  const [tripOn, setTripOn] = useState(false);
  const setSegment = onSegment || (() => {});

  // Which trip gives the feed its context. Defaults to the most recent, but the
  // user picks — someone planning Mexico in September and a wedding in November
  // wants to shop for one at a time, and the feed guessing wrong is worse than
  // no trip context at all.
  const [tripId, setTripId] = useState(null);
  const [showTripPicker, setShowTripPicker] = useState(false);
  const activeTrip = useMemo(() => {
    if (savedTrips.length === 0) return null;
    return savedTrips.find((t) => t.id === tripId) || savedTrips[0];
  }, [savedTrips, tripId]);

  // The one-line summary of what the feed is shopping for. Every part is read
  // from the saved trip — destination, the real forecast range, the context the
  // user gave — so it can't drift from what the packing list says.
  const tripSummary = useMemo(() => {
    if (!activeTrip) return null;
    const t = activeTrip.trip || {};
    const c = t.conditions;
    return [
      c ? `${c.minLo}–${c.maxHi}°C` : null,
      occasionSummary(t.occasions)?.split(" · ")[0] || null,
    ].filter(Boolean).join(" · ");
  }, [activeTrip]);
  // The snapshot stores the ungated list, so ~17 of 30 kinds match on any trip
  // — a fleece would badge "your trip needs this" on a Lisbon summer trip.
  // Re-run the saved rows through recommendFor (it's pure) and keep only what
  // the weather actually calls for.
  const tripKinds = useMemo(() => {
    if (!activeTrip) return new Set();
    const t = activeTrip.trip || {};
    const list = t.suggested || [];
    const legs = t.legs || [];
    const days = t.tripDays || Math.max(1, daysBetween(t.startDate, t.endDate));
    const conditions = t.conditions || null;
    const occasions = t.occasions || [];
    const gated = conditions
      ? list.filter((i) => recommendFor(i, conditions, legs, days, occasions).show)
      // No stored forecast on older saves — fall back rather than badge
      // nothing, but still drop occasion rows, which are gated on context the
      // user gave explicitly and don't depend on the weather at all.
      : list.filter((i) => !i.occasions || i.occasions.some((o) => occasions.includes(o)));
    return new Set(gated.map((i) => i.kind).filter(Boolean));
  }, [activeTrip]);
  const tripActive = tripOn && tripKinds.size > 0;

  const isLiked = useCallback((item) => liked.some((l) => l.id === item.id), [liked]);
  const toggleLike = useCallback((item) => {
    setLiked((l) => (l.some((x) => x.id === item.id) ? l.filter((x) => x.id !== item.id) : [...l, item]));
  }, [setLiked]);

  // Ranking: trip relevance first, then taste (the same scorer Discover uses),
  // then the editorially "popular" flag as a tiebreak.
  const forYou = useMemo(() => {
    let pool = focusKind ? products.filter((i) => i.kind === focusKind) : products;
    if (pool.length === 0) pool = products;
    if (tripActive) pool = pool.filter((i) => tripKinds.has(i.kind));
    const q = query.trim().toLowerCase();
    if (q) {
      pool = pool.filter((i) =>
        [i.title, i.category, i.kind, i.store].filter(Boolean).some((f) => String(f).toLowerCase().includes(q))
      );
    }
    const scored = pool.map((item) => {
      let score = 0;
      if (tripKinds.has(item.kind)) score += 5;
      if (liked.length > 0) score += scoreAgainstBoard(item, liked).total;
      if (item.popular) score += 0.4;
      return { item, score };
    });
    return scored.sort((a, b) => b.score - a.score).map((x) => x.item);
  }, [tripKinds, tripActive, liked, focusKind, query, products]);

  const shown = segment === "tobuy" ? liked : forYou;
  const toBuyTotal = liked.reduce((n, i) => n + (i.price || 0), 0);

  return (
    <div>
      <header style={{ padding: "2px 18px 12px" }}>
        <h1 style={{ fontFamily: F.disp, fontWeight: 700, fontSize: 30, lineHeight: 1.02, letterSpacing: "-0.02em", margin: 0 }}>
          {query.trim() ? `"${query.trim()}"` : "Feed"}
        </h1>
        <div style={{ display: "flex", alignItems: "center", gap: 8, marginTop: 8, flexWrap: "wrap" }}>
          {/* Trip filter — opt in to narrow the feed to what a trip calls for. */}
          {activeTrip && tripKinds.size > 0 && (
            <button
              className="focus-ring"
              onClick={() => setTripOn((v) => !v)}
              aria-pressed={tripActive}
              style={{ ...CHIP, cursor: "pointer", background: tripActive ? C.ink : C.wash, color: tripActive ? C.canvas : C.ink, borderColor: tripActive ? C.ink : C.line }}
            >
              <Plane size={12} /> Shop for this trip
              {tripActive && <X size={12} />}
            </button>
          )}
          {liked.length > 0 && (
            <span style={{ ...CHIP, color: C.muted }}>
              <span style={{ color: C.ink }}>{liked.length}</span> to buy · ${toBuyTotal}
            </span>
          )}
          {focusKind && (
            <button className="focus-ring" onClick={onClearFocus} style={{ ...CHIP, cursor: "pointer", background: C.ink, color: C.canvas, borderColor: C.ink }}>
              {focusKind} <X size={12} />
            </button>
          )}
        </div>
      </header>

      {/* Which trip this feed is shopping for. Only the facts the trip actually
          holds — destination, the real forecast range, the context you gave. */}
      {activeTrip && (
        <div style={{ display: "flex", alignItems: "center", gap: 10, margin: "0 18px 14px", padding: "11px 14px", background: C.wash, borderRadius: 12 }}>
          <span style={{ flex: 1, minWidth: 0, fontFamily: F.sans, fontSize: 13, color: C.muted, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
            <span style={{ fontWeight: 600, color: C.ink }}>{activeTrip.title}</span>
            {tripSummary ? ` · ${tripSummary}` : ""}
          </span>
          {savedTrips.length > 1 && (
            <button
              className="focus-ring"
              onClick={() => setShowTripPicker(true)}
              style={{ background: "none", border: "none", padding: 0, cursor: "pointer", fontFamily: F.sans, fontSize: 13, fontWeight: 600, color: C.accent, flexShrink: 0 }}
            >
              Change
            </button>
          )}
        </div>
      )}

      {showTripPicker && (
        <div style={{ position: "fixed", inset: 0, background: "rgba(33,29,24,0.42)", display: "flex", alignItems: "center", justifyContent: "center", zIndex: 50, padding: 20 }} onClick={() => setShowTripPicker(false)}>
          <div onClick={(e) => e.stopPropagation()} style={{ background: C.canvas, borderRadius: 16, padding: "22px 22px 18px", width: 420, maxWidth: "100%", maxHeight: "88vh", overflowY: "auto" }}>
            <h2 style={{ fontFamily: F.disp, fontWeight: 700, fontSize: 21, letterSpacing: "-0.02em", margin: "0 0 14px" }}>Shop for which trip?</h2>
            {savedTrips.map((t) => {
              const on = activeTrip && t.id === activeTrip.id;
              const c = (t.trip || {}).conditions;
              return (
                <button
                  key={t.id}
                  className="focus-ring"
                  onClick={() => { setTripId(t.id); setShowTripPicker(false); }}
                  aria-pressed={on}
                  style={{ display: "block", width: "100%", textAlign: "left", background: on ? C.wash : "transparent", border: `1px solid ${on ? C.ink : C.line}`, borderRadius: 12, padding: "13px 14px", marginBottom: 8, cursor: "pointer" }}
                >
                  <span style={{ display: "block", fontFamily: F.sans, fontSize: 14.5, fontWeight: 600, color: C.ink }}>{t.title}</span>
                  <span style={{ display: "block", fontFamily: F.sans, fontSize: 12.5, color: C.muted, marginTop: 1 }}>
                    {[t.dates, c ? `${c.minLo}–${c.maxHi}°C` : null].filter(Boolean).join(" · ")}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* segments */}
      <div style={{ display: "flex", gap: 22, padding: "0 18px", borderBottom: `1px solid ${C.line}` }}>
        {[{ id: "foryou", label: "For you" }, { id: "tobuy", label: `To buy${liked.length ? ` (${liked.length})` : ""}` }].map((sgm) => (
          <button
            key={sgm.id}
            className="focus-ring"
            onClick={() => setSegment(sgm.id)}
            style={{
              background: "none", border: "none", cursor: "pointer",
              padding: "0 0 12px", position: "relative",
              fontFamily: F.sans, fontSize: 13, fontWeight: 600,
              color: segment === sgm.id ? C.ink : C.muted,
              borderBottom: `2px solid ${segment === sgm.id ? C.ink : "transparent"}`,
              marginBottom: -1,
            }}
          >
            {sgm.label}
          </button>
        ))}
      </div>

      {shown.length === 0 ? (
        <div style={{ padding: "18px" }}>
          <EmptyState
            title={segment === "tobuy" ? "Nothing saved to buy yet." : "Nothing to show yet."}
            body={segment === "tobuy"
              ? "Tap the heart on anything in the feed and it collects here, ready to shop in one go."
              : query.trim()
                ? "No pieces match that search. Try a category like dresses or shoes."
                : tripActive
                  ? "Nothing in the catalogue matches this trip yet. Turn the trip filter off to browse everything."
                  : "Nothing to show yet."}
            cta={segment === "tobuy" ? "Browse the feed" : tripActive ? "Show everything" : "Plan a trip"}
            onClick={() => {
              if (segment === "tobuy") return setSegment("foryou");
              if (tripActive) return setTripOn(false);
              return onGoTo && onGoTo("trips");
            }}
          />
        </div>
      ) : (
        <div className="fly-grid" style={{ gap: 10, padding: "14px 12px 8px", alignItems: "start" }}>
          {shown.map((item, idx) => {
            const saved = isLiked(item);
            const realPrice = hasRealPrice(item);
            const onSale = realPrice && item.was && item.was > item.price;
            return (
              <div key={item.id} style={{ borderRadius: 14, overflow: "hidden", background: C.wash, border: `1px solid ${C.line}` }}>
                {/* Uniform square frame with padding: product photos are cut-outs,
                    so they're contained rather than cropped, and every card sits
                    in the same box so the eye can compare across the grid. */}
                <div
                  style={{ position: "relative", cursor: "pointer", aspectRatio: "1 / 1", background: C.canvas, overflow: "hidden" }}
                  onClick={() => onOpenLook && onOpenLook(item)}
                >
                  {/* Extra bottom inset leaves the category eyebrow its own
                      clear band instead of the photo sitting on top of it. */}
                  <div style={{ position: "absolute", top: 12, left: 12, right: 12, bottom: 24 }}>
                    <ProductVisual imageUrl={item.imageUrl} imageFallback={item.imageFallback} color={item.color} kind={item.kind} height="100%" radius={0} fit="contain" />
                  </div>
                  <button
                    className="focus-ring"
                    onClick={(e) => { e.stopPropagation(); toggleLike(item); }}
                    aria-pressed={saved}
                    aria-label={saved ? `Remove ${item.title} from To buy` : `Save ${item.title} to To buy`}
                    style={{ position: "absolute", top: 9, right: 9, width: 30, height: 30, borderRadius: "50%", background: "rgba(255,255,255,.92)", border: 0, display: "grid", placeItems: "center", cursor: "pointer", boxShadow: "0 2px 8px rgba(0,0,0,.12)" }}
                  >
                    <Heart size={15} color={saved ? C.accent : C.muted} fill={saved ? C.accent : "none"} />
                  </button>
                  {item.category && (
                    <span style={{ position: "absolute", left: 10, bottom: 8, fontFamily: F.sans, fontSize: 9, fontWeight: 600, letterSpacing: "0.14em", textTransform: "uppercase", color: C.muted }}>
                      {item.category}
                    </span>
                  )}
                </div>
                <div style={{ padding: "9px 10px 11px", borderTop: `1px solid ${C.line}`, background: C.wash }}>
                  <div style={{ fontFamily: F.disp, fontWeight: 600, fontSize: 13, letterSpacing: "-0.01em", lineHeight: 1.25, height: "2.5em", display: "-webkit-box", WebkitLineClamp: 2, WebkitBoxOrient: "vertical", overflow: "hidden" }}>{item.title}</div>
                  <div style={{ fontFamily: F.sans, fontSize: 11.5, color: C.muted, marginTop: 2 }}>
                    {realPrice ? <>${item.price}{onSale && <span style={{ textDecoration: "line-through", marginLeft: 5 }}>${item.was}</span>} · {item.store}</> : "Price shown on Amazon"}
                  </div>
                  {tripKinds.has(item.kind) && (
                    <div style={{ display: "inline-block", fontFamily: F.sans, fontSize: 10, fontWeight: 600, letterSpacing: "0.02em", marginTop: 7, padding: "3px 7px", borderRadius: 6, color: C.accent, background: "#F7EEF0" }}>
                      your trip needs this
                    </div>
                  )}
                  <button
                    className="focus-ring"
                    onClick={() => onOpenLook && onOpenLook(item)}
                    style={{ display: "block", width: "100%", textAlign: "center", marginTop: 9, background: C.ink, color: C.canvas, border: 0, fontFamily: F.sans, fontSize: 13, fontWeight: 600, letterSpacing: "0.01em", padding: "12px", borderRadius: 14, cursor: "pointer" }}
                  >
                    Find it
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

// Rendered once per tab. `mode` decides which of the three surfaces this is —
// Trips, Closet, or You — so each bottom-nav tab lands on its own screen with
// its own header instead of three tabs showing the same profile page.
function ShelfScreen({ liked, savedTrips = [], onOpenSavedTrip, onRemoveSavedTrip, onTripNote, onNewTrip, wardrobe = [], setWardrobe, onGoTo, mode = "trips", onAddPhotos, onRemovePhoto, query = "", products = CATALOG, authEmail = null, onSignIn, onSignOut, shares = [], onUnshare }) {
  // On the You tab the three counters are a real segmented control — their own
  // page, showing their trips first. Trips and Closet tabs are single-purpose,
  // so they just take the section from `mode`.
  const [youSection, setYouSection] = useState("trips");
  const section = mode === "you" ? youSection : mode; // trips | closet | liked
  const [showCloset, setShowCloset] = useState(false); // swipe-deck setup
  const [showClosetView, setShowClosetView] = useState(false); // saved-closet editor
  const openCloset = useCallback(() => {
    if (wardrobe.length > 0) setShowClosetView(true);
    else setShowCloset(true);
  }, [wardrobe.length]);

  // Trips the user has saved from the Trip planner. A fresh account has none,
  // so the section shows its empty state (never borrowed sample data).
  const myTrips = savedTrips;

  const closetPieces = wardrobe.reduce((n, w) => n + (w.qty || 1), 0);
  const closetDone = wardrobe.length > 0;
  const tripsDone = myTrips.length > 0;
  const showSetup = !closetDone || !tripsDone;

  const goTrip = () => (onNewTrip ? onNewTrip() : onGoTo && onGoTo("trips"));

  return (
    <div>
      {/* One header per mode. Trips and Closet are their own destinations now,
          so neither carries the profile block — that belongs to You alone. */}
      <header style={{ padding: "2px 18px 14px" }}>
        {mode === "you" ? (
          <div style={{ display: "flex", alignItems: "flex-start", gap: 14, flexWrap: "wrap" }}>
            {/* No invented person. `ME` was a leftover from an unbuilt social
                concept — a fixed name ("You"), a fixed avatar colour, and
                follower counts that were never rendered but sat in the file
                waiting to be. The avatar is now the real account's initial, or
                a neutral mark for a guest. */}
            <Avatar color={authEmail ? C.accent : C.muted} name={authEmail || "?"} size={56} />
            <div style={{ flex: 1, minWidth: 180 }}>
              <h1 style={{ fontFamily: F.disp, fontWeight: 700, fontSize: 30, lineHeight: 1.02, letterSpacing: "-0.02em", margin: "0 0 2px" }}>You</h1>
              <p style={{ fontFamily: F.sans, fontSize: 13.5, color: C.muted, margin: "0 0 8px", lineHeight: 1.45 }}>
                Your trips, your style, your way of packing.
              </p>
              {/* Account state, stated plainly. A guest should know their closet
                  lives only in this browser — that's the reason to sign up. */}
              {authEmail ? (
                <p style={{ fontSize: 13, color: C.muted, margin: "0 0 10px", lineHeight: 1.5 }}>
                  Signed in as {authEmail} ·{" "}
                  <button className="focus-ring" onClick={onSignOut} style={{ ...TEXT_LINK, fontSize: 13, cursor: "pointer", textDecoration: "underline" }}>
                    Sign out
                  </button>
                </p>
              ) : (
                <p style={{ fontSize: 13, color: C.muted, margin: "0 0 10px", lineHeight: 1.5 }}>
                  Browsing without an account — your closet and trips are saved only in this browser.{" "}
                  <button className="focus-ring" onClick={onSignIn} style={{ ...TEXT_LINK, fontSize: 13, cursor: "pointer", textDecoration: "underline" }}>
                    Sign in or create one
                  </button>
                </p>
              )}
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                {[
                  { id: "trips", n: myTrips.length, label: myTrips.length === 1 ? "trip" : "trips" },
                  { id: "closet", n: closetPieces, label: closetPieces === 1 ? "piece" : "pieces" },
                  { id: "liked", n: liked.length, label: "liked" },
                ].map((sgm) => {
                  const on = youSection === sgm.id;
                  return (
                    <button
                      key={sgm.id}
                      className="focus-ring"
                      onClick={() => setYouSection(sgm.id)}
                      aria-pressed={on}
                      style={{
                        ...CHIP, cursor: "pointer",
                        background: on ? C.ink : C.wash,
                        borderColor: on ? C.ink : C.line,
                        color: on ? C.canvas : C.ink,
                      }}
                    >
                      <span style={{ color: on ? C.canvas : C.ink }}>{sgm.n}</span>
                      <span style={{ color: on ? "rgba(255,255,255,.7)" : C.muted, fontWeight: 500 }}>{sgm.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        ) : (
          <>
            <h1 style={{ fontFamily: F.disp, fontWeight: 700, fontSize: 30, lineHeight: 1.02, letterSpacing: "-0.02em", margin: 0 }}>
              {mode === "closet" ? "Closet" : "Trips"}
            </h1>
            <div style={{ display: "flex", alignItems: "center", gap: 8, marginTop: 8, flexWrap: "wrap" }}>
              <span style={{ ...CHIP, color: C.muted }}>
                {mode === "closet"
                  ? <><span style={{ color: C.ink }}>{closetPieces}</span> {closetPieces === 1 ? "piece" : "pieces"}</>
                  : <><span style={{ color: C.ink }}>{myTrips.length}</span> saved</>}
              </span>
              <button
                className="focus-ring"
                onClick={mode === "closet" ? openCloset : goTrip}
                style={{ ...CHIP, cursor: "pointer", background: C.ink, color: C.canvas, borderColor: C.ink, marginLeft: "auto" }}
              >
                <Plus size={12} /> {mode === "closet" ? "Add pieces" : "Plan a trip"}
              </button>
            </div>
          </>
        )}
      </header>

      <div style={{ padding: "24px 32px 60px" }}>
        {/* First-run setup — the two core actions, front and centre. Disappears
            once the closet is built and a trip is saved. */}
        {showSetup && mode === "you" && (
          <div style={{ background: "#F6F5F3", border: "1px solid #ECEAE6", borderRadius: 0, padding: "18px 20px", marginBottom: 26 }}>
            <div style={{ fontFamily: FONT_MONO, fontWeight: 600, fontSize: 10.5, letterSpacing: "0.22em", textTransform: "uppercase", color: "#171512", marginBottom: 3 }}>get started</div>
            <h2 style={{ fontFamily: FONT_DISPLAY, letterSpacing: "-0.02em", lineHeight: 1.1, fontSize: 22, fontWeight: 700, margin: "0 0 3px" }}>Set up your FLY</h2>
            <p style={{ fontSize: 13, color: "#8C8880", margin: "0 0 16px", lineHeight: 1.5 }}>
              Tell FLY what you own and where you're headed — then every trip shows exactly what to pack and what's still worth buying.
            </p>
            <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
              <SetupStep
                done={closetDone}
                icon={ShoppingBag}
                title="Build your closet"
                desc={closetDone ? `${closetPieces} ${closetPieces === 1 ? "piece" : "pieces"} in your closet` : "Add what you already own so trips only suggest what's missing."}
                cta={closetDone ? "Edit closet" : "Set up closet"}
                onClick={openCloset}
              />
              <SetupStep
                done={tripsDone}
                icon={Plane}
                title="Plan your first trip"
                desc={tripsDone ? "Your trip is saved." : "Add where you're going and your dates to get a packing plan."}
                cta="Plan a trip"
                onClick={goTrip}
              />
            </div>
          </div>
        )}

        {mode === "you" && section === "trips" && <SharedLinks shares={shares} onOff={onUnshare} />}
        {section === "trips" ? (
          myTrips.length === 0 ? (
            <EmptyState
              icon={Luggage}
              title="No saved trips yet"
              body="Plan a trip and it'll be saved here — ready to reopen and re-pack any time."
              cta="Plan a trip"
              onClick={goTrip}
            />
          ) : (
            <div className="fly-grid-lg" style={{ gap: 16 }}>
              {myTrips.map((t) => <LuggageCard key={t.id} trip={t} onOpen={onOpenSavedTrip} onRemove={onRemoveSavedTrip} onNote={onTripNote} />)}
            </div>
          )
        ) : section === "closet" ? (
          <ClosetSection
            wardrobe={wardrobe}
            onEdit={openCloset}
            onAddPhotos={onAddPhotos}
            onRemovePhoto={onRemovePhoto}
            query={query}
          />
        ) : (
          liked.length === 0 ? (
            <EmptyState
              icon={Heart}
              title="Nothing liked yet"
              body="Heart anything in the Feed and it collects here — it also shapes what your trips recommend."
              cta="Open the Feed"
              onClick={() => onGoTo && onGoTo("feed")}
            />
          ) : (
            <div className="fly-grid" style={{ gap: 14 }}>
              {liked.map((item) => (
                <div key={item.id}>
                  <ProductVisual imageUrl={item.imageUrl} color={item.color} kind={item.kind} height={180} radius={0} fit="contain" />
                  <div style={{ fontSize: 13, fontWeight: 500, marginTop: 7, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{item.title}</div>
                  <div style={{ fontSize: 11, color: "#8C8880", display: "flex", justifyContent: "space-between", marginTop: 2 }}>
                    <span>{item.store}</span>
                    {hasRealPrice(item) && <span style={{ fontFamily: FONT_MONO }}>${item.price}</span>}
                  </div>
                </div>
              ))}
            </div>
          )
        )}
      </div>

      {showCloset && setWardrobe && (
        <ClosetSetup wardrobe={wardrobe} onSave={setWardrobe} onClose={() => setShowCloset(false)} />
      )}
      {showClosetView && setWardrobe && (
        <ClosetView
          wardrobe={wardrobe}
          onSave={setWardrobe}
          onClose={() => setShowClosetView(false)}
          onAddMore={() => { setShowClosetView(false); setShowCloset(true); }}
          products={products}
          onAddPhotos={onAddPhotos}
          onRemovePhoto={onRemovePhoto}
        />
      )}
    </div>
  );
}

// The closet as it appears on the profile: the owned pieces grouped by
// category, with one button back into the same setup/edit flow used in trip
// planning. Read-only here — all editing happens through the shared modals.
// Photo controls for a closet tile. Two things were wrong with the first
// version: `capture="environment"` told phones to skip the photo library and
// open the camera, removing the choice; and a piece could hold only one image
// even though "Tank tops ×3" is three real garments. Now it takes several at
// once, from the camera or the roll, and each can be removed on its own.
function PhotoButton({ piece, onAddPhotos, onRemovePhoto, max = 8, inline = false }) {
  const inputRef = useRef(null);
  const [busy, setBusy] = useState(false);
  const photos = Array.isArray(piece.photos) ? piece.photos : (piece.photo ? [piece.photo] : []);
  const full = photos.length >= max;

  const handleFiles = async (e) => {
    const files = Array.from(e.target.files || []);
    e.target.value = ""; // let the same file be re-picked after a failure
    if (files.length === 0) return;
    setBusy(true);
    try {
      const room = Math.max(0, max - photos.length);
      const picked = files.slice(0, room);
      // Sequential, not parallel: each decode holds a full-size bitmap, and
      // several at once on a phone is a good way to get the tab killed.
      const out = [];
      for (const f of picked) out.push(await resizePhotoFile(f));
      onAddPhotos && onAddPhotos(piece.id, out);
      if (files.length > room) {
        alert(`Added ${room}. A piece can hold ${max} photos.`);
      }
    } catch (err) {
      alert(err.message || "That photo couldn't be added.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <input
        ref={inputRef}
        type="file"
        accept="image/*"
        multiple
        onChange={handleFiles}
        style={{ display: "none" }}
        aria-hidden="true"
        tabIndex={-1}
      />
      <button
        className="focus-ring"
        disabled={busy || full}
        onClick={(e) => { e.stopPropagation(); inputRef.current && inputRef.current.click(); }}
        aria-label={full ? `${piece.label} has the maximum ${max} photos` : `Add photos of ${piece.label}`}
        title={full ? `Maximum ${max} photos` : "Add photos"}
        style={inline
          ? {
              width: 26, height: 26, borderRadius: "50%", background: C.canvas,
              border: `1px solid ${C.line}`, display: "grid", placeItems: "center",
              cursor: busy || full ? "default" : "pointer", color: C.ink,
              opacity: busy || full ? 0.5 : 1, padding: 0, flexShrink: 0,
            }
          : {
              position: "absolute", top: 7, right: 7, width: 28, height: 28,
              borderRadius: "50%", background: "rgba(255,255,255,.94)", border: 0,
              display: "grid", placeItems: "center", cursor: busy || full ? "default" : "pointer",
              boxShadow: "0 2px 8px rgba(0,0,0,.14)", color: C.ink, opacity: busy || full ? 0.5 : 1,
            }}
      >
        <Plus size={14} />
      </button>
      {!inline && photos.length > 1 && (
        <span style={{ position: "absolute", top: 7, left: 7, fontFamily: F.sans, fontSize: 10, fontWeight: 600, background: "rgba(255,255,255,.94)", color: C.ink, borderRadius: 999, padding: "2px 7px", boxShadow: "0 2px 8px rgba(0,0,0,.14)" }}>
          {photos.length}
        </span>
      )}
    </>
  );
}

// The photos themselves, so each can be removed individually rather than the
// tile silently keeping whichever one happened to be first.
// Photo management lives on the full-width rows of the closet editor, not on
// the 132px grid tiles. A tile that size can carry a cover image and a count;
// adding a counter, an add button and a delete control on every thumbnail made
// each card five tap targets in a space narrower than a business card.
function PhotoStrip({ piece, onRemovePhoto }) {
  const photos = Array.isArray(piece.photos) ? piece.photos : (piece.photo ? [piece.photo] : []);
  if (photos.length === 0) return null;
  return (
    <div style={{ marginTop: 8, paddingTop: 8, borderTop: `1px dashed ${C.line}` }}>
      <div style={{ fontFamily: F.sans, fontSize: 10.5, color: C.muted, marginBottom: 6 }}>
        {photos.length === 1 ? "1 photo" : `${photos.length} photos`}
      </div>
      <div style={{ display: "flex", gap: 7, flexWrap: "wrap" }}>
        {photos.map((src, i) => (
          <span key={i} style={{ position: "relative", width: 54, height: 54, borderRadius: 8, overflow: "hidden", background: C.canvas, border: `1px solid ${C.line}` }}>
            <img src={src} alt="" style={{ width: "100%", height: "100%", objectFit: "cover", display: "block" }} />
            <button
              className="focus-ring"
              onClick={(e) => { e.stopPropagation(); onRemovePhoto && onRemovePhoto(piece.id, i); }}
              aria-label={`Remove photo ${i + 1} of ${piece.label}`}
              style={{ position: "absolute", top: 2, right: 2, width: 18, height: 18, borderRadius: "50%", background: "rgba(23,21,18,.8)", color: "#fff", border: 0, display: "grid", placeItems: "center", cursor: "pointer", padding: 0, lineHeight: 1 }}
            >
              <X size={11} />
            </button>
          </span>
        ))}
      </div>
    </div>
  );
}

function ClosetSection({ wardrobe, onEdit, onAddPhotos, onRemovePhoto, query = "" }) {
  const totalPieces = wardrobe.reduce((s, w) => s + (w.qty || 0), 0);
  const q = query.trim().toLowerCase();
  const matches = (w) =>
    !q || [w.label, w.category, w.kind].filter(Boolean).some((f) => String(f).toLowerCase().includes(q));
  const grouped = CLOSET_CATEGORY_ORDER
    .map((cat) => ({ cat, items: wardrobe.filter((w) => w.category === cat && matches(w)) }))
    .filter((g) => g.items.length > 0);
  const noResults = !!q && grouped.length === 0 && wardrobe.length > 0;

  return (
    <div>
      {/* The header owns the primary action now, so this row is just context. */}
      {wardrobe.length > 0 && (
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 12, marginBottom: 18 }}>
          <div style={{ fontSize: 13, color: C.muted }}>
            {`${wardrobe.length} ${wardrobe.length === 1 ? "type" : "types"} · ${totalPieces} ${totalPieces === 1 ? "piece" : "pieces"}, reused on every trip.`}
          </div>
          <button className="focus-ring" onClick={onEdit} style={{ ...CHIP, cursor: "pointer" }}>
            View &amp; edit
          </button>
        </div>
      )}

      {wardrobe.length === 0 ? (
        <div style={{ border: "1.5px dashed #ECEAE6", borderRadius: 0, padding: "44px 24px", textAlign: "center", color: "#8C8880", fontSize: 15 }}>
          Nothing in your closet yet. Set it up so every trip can tell you what you still need to buy.
        </div>
      ) : noResults ? (
        <p style={{ fontFamily: F.sans, fontSize: 14, color: C.muted, padding: "20px 0" }}>
          Nothing in your closet matches that.
        </p>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
          {grouped.map((g) => (
            <div key={g.cat}>
              <div style={{ fontFamily: FONT_MONO, fontWeight: 600, fontSize: 10.5, letterSpacing: "0.22em", textTransform: "uppercase", color: "#171512", marginBottom: 10 }}>
                {g.cat}
              </div>
              <div style={{ display: "flex", flexWrap: "wrap", gap: 10 }}>
                {g.items.map((w) => {
                  // A linked piece renders as a real product card with a photo
                  // and a buy button; an unlinked piece stays a simple chip.
                  if (w.product) {
                    const { url, tracked } = buyLinkFor(w.product);
                    return (
                      <div key={w.id} style={{ width: 132, background: C.wash, border: `1px solid ${C.line}`, borderRadius: 14, overflow: "hidden" }}>
                        <div style={{ position: "relative", background: C.canvas, padding: 8 }}>
                          <ProductVisual imageUrl={(w.photos && w.photos[0]) || w.photo || w.product.imageUrl} color={w.product.color} kind={w.product.kind || w.kind} height={116} radius={0} fit="contain" />
                          <PhotoButton piece={w} onAddPhotos={onAddPhotos} onRemovePhoto={onRemovePhoto} />
                        </div>
                        <div style={{ padding: "8px 9px 9px" }}>
                          <div style={{ fontSize: 13, fontWeight: 500, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{w.product.title || w.label}</div>
                          <div style={{ fontSize: 10.5, color: "#8C8880", display: "flex", justifyContent: "space-between", marginTop: 1 }}>
                            <span style={{ whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{w.product.store}</span>
                            {w.product.price != null && hasRealPrice(w.product) && <span style={{ fontFamily: FONT_MONO }}>${w.product.price}</span>}
                          </div>
                          <a
                            href={url}
                            target="_blank"
                            rel={tracked ? "noopener noreferrer sponsored" : "noopener noreferrer"}
                            style={{ ...BTN_PRIMARY, marginTop: 10, padding: "12px 0", borderRadius: 12, fontSize: 13, letterSpacing: "0", textTransform: "none", fontFamily: F.sans, textDecoration: "none" }}
                          >
                            Find it
                          </a>
                          {w.qty > 1 && <div style={{ fontFamily: FONT_MONO, fontWeight: 600, letterSpacing: "0.14em", fontSize: 10, color: "#8C8880", textAlign: "center", marginTop: 5 }}>×{w.qty} owned</div>}
                        </div>
                      </div>
                    );
                  }
                  // Unlinked pieces still render as a photo card (using the
                  // per-kind stock image, falling back to icon/swatch), so the
                  // closet reads as one coherent visual grid rather than a mix
                  // of cards and text chips.
                  return (
                    <div key={w.id} style={{ width: 132, background: C.wash, border: `1px solid ${C.line}`, borderRadius: 14, overflow: "hidden", alignSelf: "flex-start" }}>
                      <div style={{ position: "relative", background: C.canvas, padding: 8 }}>
                        <ProductVisual imageUrl={(w.photos && w.photos[0]) || w.photo || null} color={pieceColor(w)} kind={w.kind} height={116} radius={0} fit="contain" />
                        <PhotoButton piece={w} onAddPhotos={onAddPhotos} onRemovePhoto={onRemovePhoto} />
                      </div>

                      <div style={{ padding: "8px 9px 9px" }}>
                        <div style={{ fontSize: 13, fontWeight: 500, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{w.label}</div>
                        <div style={{ fontFamily: FONT_MONO, fontWeight: 600, letterSpacing: "0.22em", fontSize: 10.5, color: "#8C8880", marginTop: 1 }}>×{w.qty} owned</div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

/* ---------------------------------------------------
   APP SHELL: shared state + tab navigation
--------------------------------------------------- */

// Brand lockup: luggage outline holding "FLY", with the full name alongside.
// The stacked FEEL/LIKE/YOU version only reads above ~80px, so the mark here
// carries FLY and the full name sits beside it.
function Logo() {
  return (
    <svg width="212" height="44" viewBox="0 0 230 48" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Feel Like You">
      <path d="M16 13 L16 9.5 Q16 8 17.5 8 L24.5 8 Q26 8 26 9.5 L26 13" fill="none" stroke="#171512" strokeWidth="2" strokeLinecap="round" />
      <rect x="7" y="13" width="28" height="26" rx="4" fill="none" stroke="#171512" strokeWidth="2" />
      <text x="21" y="30" textAnchor="middle" fontFamily={FONT_DISPLAY} fontSize="10.5" fontWeight="700" letterSpacing="-0.02em" fill="#171512">FLY</text>
      <text x="46" y="24" fontFamily={FONT_DISPLAY} fontSize="19" fontWeight="700" letterSpacing="-0.02em" fill="#171512">Feel Like You</text>
      <text x="47" y="36" fontFamily={FONT_BODY} fontSize="7.5" letterSpacing="1.4" fill="#8C8880">PLAN, PACK, SHARE</text>
    </svg>
  );
}

/* ---------------------------------------------------
   PRIVACY POLICY
   Plain content, not styling, so it's easy for Chris to edit the actual
   wording later without touching layout code.
--------------------------------------------------- */
const AFFILIATE_DISCLOSURE = "Feel Like You (FLY) is a style discovery utility. When you purchase clothing items through our partner boutique links, we may earn a small affiliate commission at no extra cost to you. This helps support our platform.";

const PRIVACY_LAST_UPDATED = "July 2026";
const PRIVACY_CONTACT_EMAIL = "hello@shopfeellikeyou.com"; // placeholder — swap for your real inbox

const PRIVACY_SECTIONS = [
  {
    heading: "What we collect",
    body: "If you sign in, we collect the email address you give us. As you use FLY we also store the choices you make in the app itself: items you like or skip, your closet and how many of each thing you own, trips you plan, and products you watch. None of this requires a photo of you or your things.",
  },
  {
    heading: "How we use it",
    body: "Your likes and closet build the taste and packing signal that powers recommendations, so the app can tell you what a trip needs and what you're missing. Your email lets us keep your account across visits. We don't sell any of this.",
  },
  {
    heading: "Affiliate links",
    body: "Product links in FLY are affiliate links. If you buy something after clicking one, we may earn a small commission from the retailer. It costs you nothing extra, and it's how FLY stays free to use.",
  },
  {
    heading: "Sharing a trip",
    body: "Trips are private unless you share one. Sharing makes a separate copy of the packing list that anyone with its link can open. It leaves out your email, notes, closet, documents and medication, and shows your first name or exact dates only if you turn them on. You can turn a link off at any time, but we can't recall anything someone has already copied from it.",
  },
  {
    heading: "Third parties",
    body: "We share the minimum needed to run the app: affiliate networks to track qualifying purchases, and standard hosting and analytics providers to keep FLY running and to see which features are actually used.",
  },
  {
    heading: "Your choices",
    body: "You can ask us to delete your account and the data tied to it at any time. Reach out using the contact info below and we'll take care of it.",
  },
  {
    heading: "Children",
    body: "FLY isn't directed at children and we don't knowingly collect data from anyone under 13.",
  },
  {
    heading: "Changes",
    body: "If this policy changes in a meaningful way, we'll update the date below and post the new version here.",
  },
];

function PrivacyModal({ onClose }) {
  return (
    <div style={{ position: "fixed", inset: 0, background: "rgba(33,29,24,0.55)", display: "flex", alignItems: "center", justifyContent: "center", zIndex: 80, padding: 20 }} onClick={onClose}>
      <div onClick={(e) => e.stopPropagation()} style={{ background: "#F6F5F3", borderRadius: 0, padding: "26px 28px", width: 520, maxWidth: "100%", maxHeight: "86vh", overflowY: "auto" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 4 }}>
          <div>
            <h2 style={{ fontFamily: FONT_DISPLAY, letterSpacing: "-0.02em", lineHeight: 1.1, fontSize: 22, fontWeight: 700, margin: 0 }}>Privacy policy</h2>
            <p style={{ fontFamily: FONT_MONO, fontWeight: 600, letterSpacing: "0.22em", fontSize: 10.5, color: "#8C8880", margin: "4px 0 0" }}>Last updated {PRIVACY_LAST_UPDATED}</p>
          </div>
          <button className="focus-ring" onClick={onClose} style={{ background: "none", border: "none" }}><X size={18} /></button>
        </div>
        <div style={{ marginTop: 18 }}>
          {PRIVACY_SECTIONS.map((s) => (
            <div key={s.heading} style={{ marginBottom: 16 }}>
              <div style={{ fontFamily: FONT_MONO, fontWeight: 600, fontSize: 10.5, letterSpacing: "0.22em", textTransform: "uppercase", color: "#171512", marginBottom: 5 }}>{s.heading}</div>
              <p style={{ fontSize: 13, lineHeight: 1.5, margin: 0, color: "#171512" }}>{s.body}</p>
            </div>
          ))}
          <div style={{ marginTop: 4, paddingTop: 14, borderTop: "1px solid #ECEAE6" }}>
            <div style={{ fontFamily: FONT_MONO, fontWeight: 600, fontSize: 10.5, letterSpacing: "0.22em", textTransform: "uppercase", color: "#171512", marginBottom: 5 }}>Contact</div>
            <p style={{ fontSize: 13, lineHeight: 1.5, margin: 0, color: "#171512" }}>Questions or a deletion request go to {PRIVACY_CONTACT_EMAIL}.</p>
          </div>
        </div>
      </div>
    </div>
  );
}

/* ---------------------------------------------------
   GATEWAY
   The public-facing front door, shown before someone is signed in. Explains
   what FLY does in plain terms and gates the app behind a lightweight sign-in,
   the same shape as LTK's landing flow: explain, then let the person in.
--------------------------------------------------- */
// Only what someone can use today. This list once sold two features that had
// been taken out of the app.
const GATEWAY_FEATURES = [
  { icon: CloudSun, title: "Packed for the forecast", body: "Add your stops and dates. Your list is built around the weather expected at each one." },
  { icon: Luggage, title: "And for your plans", body: "Beach days, dinner plans, a wedding. Say what you'll be doing and the list changes to match." },
  { icon: ShoppingBag, title: "Your closet counts", body: "Tell FLY what you own, with photos or just rough numbers, and it comes off what you need to buy." },
  { icon: Heart, title: "Shop only the gap", body: "See what's missing before you go, with picks that learn from the pieces you like." },
];

// Where a password-reset link actually lands. Supabase has already signed the
// user in on a temporary recovery session by this point, so all that's left is
// to set the new password — but if nothing asks for it, the link looks broken.
function SetNewPassword({ onDone }) {
  const [password, setPassword] = useState("");
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState(false);

  const longEnough = password.length >= 6;

  const save = async (e) => {
    e.preventDefault();
    if (!longEnough) { setError("Passwords need at least 6 characters."); return; }
    setError(""); setBusy(true);
    try {
      const { error } = await supabase.auth.updateUser({ password });
      if (error) throw error;
      setDone(true);
      setTimeout(onDone, 1400);
    } catch (err) {
      setError(err?.message || "Couldn't update your password. Try the link again.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div style={{ fontFamily: FONT_BODY, background: C.canvas, minHeight: "100dvh", color: C.ink, display: "grid", placeItems: "center", padding: 24 }}>
      <style>{GLOBAL_STYLES}</style>
      <div style={{ width: "100%", maxWidth: 420, background: C.ink, borderRadius: 16, padding: "28px 24px" }}>
        <div style={{ fontFamily: F.sans, fontSize: 11, fontWeight: 600, letterSpacing: "0.12em", textTransform: "uppercase", color: "#B8B2A8", marginBottom: 10 }}>
          Feel Like You
        </div>
        {done ? (
          <>
            <div style={{ fontFamily: F.disp, fontWeight: 700, fontSize: 22, letterSpacing: "-0.02em", color: C.canvas, marginBottom: 8 }}>Password updated</div>
            <p style={{ fontFamily: F.sans, fontSize: 13.5, color: "#ECEAE6", margin: 0, lineHeight: 1.5 }}>You're signed in. Taking you to FLY…</p>
          </>
        ) : (
          <>
            <div style={{ fontFamily: F.disp, fontWeight: 700, fontSize: 22, letterSpacing: "-0.02em", color: C.canvas, marginBottom: 8 }}>Set a new password</div>
            <p style={{ fontFamily: F.sans, fontSize: 13.5, color: "#ECEAE6", margin: "0 0 16px", lineHeight: 1.5 }}>
              Choose a new password and we'll sign you straight in.
            </p>
            <form onSubmit={save} style={{ display: "flex", flexDirection: "column", gap: 12 }}>
              <div style={{ position: "relative" }}>
                <input
                  type={show ? "text" : "password"} value={password} autoFocus
                  onChange={(e) => setPassword(e.target.value)} placeholder="New password"
                  autoComplete="new-password" className="focus-ring"
                  style={{ width: "100%", boxSizing: "border-box", padding: "13px 62px 13px 14px", borderRadius: 10, border: `1px solid ${C.muted}`, background: C.ink, color: C.canvas, fontSize: 14 }}
                />
                <button type="button" className="focus-ring" onClick={() => setShow((v) => !v)}
                  style={{ position: "absolute", right: 12, top: "50%", transform: "translateY(-50%)", background: "none", border: "none", cursor: "pointer", fontFamily: F.sans, fontSize: 12, color: "#B8B2A8" }}>
                  {show ? "Hide" : "Show"}
                </button>
              </div>
              <span style={{ fontFamily: F.sans, fontSize: 11.5, color: password.length === 0 || longEnough ? "#B8B2A8" : "#E7A2AF" }}>
                At least 6 characters.
              </span>
              {error && <span style={{ fontSize: 12.5, color: "#E7A2AF", lineHeight: 1.45 }}>{error}</span>}
              <button className="focus-ring" type="submit" disabled={busy || !longEnough}
                style={{ background: C.canvas, color: C.ink, border: "none", borderRadius: 10, padding: "14px 0", fontFamily: F.sans, fontSize: 13.5, fontWeight: 600, cursor: "pointer", opacity: busy || !longEnough ? 0.55 : 1 }}>
                {busy ? "Saving…" : "Save password"}
              </button>
            </form>
          </>
        )}
      </div>
    </div>
  );
}

function Gateway({ onEnter, startOn = "trip" }) {
  // Opens on the trip, not on a form: nobody needs an account to find out
  // whether FLY is any good. "account" is the sign-in card, one tap away.
  const [view, setView] = useState(startOn); // trip | account
  // Two clear choices, not three text links, and never a heading that says one
  // thing above a button that says another.
  const [tab, setTab] = useState("create");   // create | signin
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [showPrivacy, setShowPrivacy] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [needsConfirm, setNeedsConfirm] = useState(false);
  const [sent, setSent] = useState(null);     // null | confirm | link | reset

  const allowSkip = true;
  const addr = email.trim().toLowerCase();
  const validEmail = /\S+@\S+\.\S+/.test(addr);
  const longEnough = password.length >= 6;

  // Supabase writes errors for developers. These are the cases a person hits,
  // in words that say what to do next.
  const humanError = (err) => {
    const m = (err?.message || "").toLowerCase();
    if (m.includes("email not confirmed")) return "__confirm__";
    if (m.includes("invalid login")) return "That email and password don't match. If you haven't signed up yet, use Create account.";
    if (m.includes("already registered") || m.includes("already been registered")) return "There's already an account with that email — switch to Sign in.";
    if (m.includes("weak") || m.includes("at least") || m.includes("6 characters")) return "Passwords need at least 6 characters.";
    if (m.includes("rate") || m.includes("limit") || m.includes("too many")) return "Too many attempts. Wait a minute, then try again.";
    if (m.includes("network") || m.includes("failed to fetch")) return "Couldn't reach the server. Check your connection.";
    return err?.message || "Something went wrong. Try again.";
  };

  const run = async (fn) => {
    setError(""); setNeedsConfirm(false); setBusy(true);
    try { await fn(); }
    catch (err) {
      const msg = humanError(err);
      if (msg === "__confirm__") setNeedsConfirm(true);
      else setError(msg);
    }
    finally { setBusy(false); }
  };

  const submit = (e) => {
    e.preventDefault();
    if (!validEmail) { setError("Enter a valid email address."); return; }
    if (!longEnough) { setError("Passwords need at least 6 characters."); return; }
    if (!supabaseReady) { setError("Accounts aren't available right now — you can still browse."); return; }
    run(async () => {
      if (tab === "create") {
        const { error } = await supabase.auth.signUp({ email: addr, password, options: { emailRedirectTo: window.location.origin } });
        if (error) throw error;
        fly("entered", { how: "signup" });
        setSent("confirm");
      } else {
        const { error } = await supabase.auth.signInWithPassword({ email: addr, password });
        if (error) throw error;
        fly("entered", { how: "password" });
      }
    });
  };

  // The three recovery paths the old version had none of.
  const resendConfirmation = () => run(async () => {
    const { error } = await supabase.auth.resend({ type: "signup", email: addr, options: { emailRedirectTo: window.location.origin } });
    if (error) throw error;
    setSent("confirm");
  });

  const sendMagicLink = () => run(async () => {
    if (!validEmail) throw new Error("Enter your email first, then tap this again.");
    const { error } = await supabase.auth.signInWithOtp({ email: addr, options: { emailRedirectTo: window.location.origin } });
    if (error) throw error;
    fly("entered", { how: "magic" });
    setSent("link");
  });

  const sendReset = () => run(async () => {
    if (!validEmail) throw new Error("Enter your email first, then tap this again.");
    const { error } = await supabase.auth.resetPasswordForEmail(addr, { redirectTo: window.location.origin });
    if (error) throw error;
    setSent("reset");
  });

  const switchTab = (next) => { setTab(next); setError(""); setNeedsConfirm(false); setSent(null); };

  return (
    <div style={{ fontFamily: FONT_BODY, minHeight: "100%", color: "#171512" }}>
      <style>{GLOBAL_STYLES}</style>
      <div className="fly-page" style={{ background: "#FFFFFF", minHeight: "100dvh", padding: "40px 22px 64px" }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12 }}>
          <Logo />
          <button type="button" className="focus-ring" onClick={() => { switchTab("signin"); setView(view === "account" ? "trip" : "account"); }}
            style={{ flexShrink: 0, minHeight: 44, background: "none", border: "none", padding: "0 2px", fontFamily: F.sans, fontSize: 14, fontWeight: 600, color: C.ink, textDecoration: "underline", textUnderlineOffset: 3 }}>
            {view === "account" ? "Back" : "Sign in"}
          </button>
        </div>

        {view === "trip" && (
        <div className="fly-land">
          <div style={{ marginTop: 40 }}>
            <h1 style={{ fontFamily: F.disp, letterSpacing: "-0.02em", fontSize: 36, lineHeight: 1.05, fontWeight: 700, margin: "0 0 14px", maxWidth: 520 }}>
              Pack for the weather, starting with what you own.
            </h1>
            <p style={{ fontFamily: F.sans, fontSize: 16, lineHeight: 1.55, color: C.soft, margin: "0 0 24px", maxWidth: 520 }}>
              Tell FLY where you're going. It checks the forecast, looks through your closet, and shows you what to pack and what's missing before you go.
            </p>
            <div style={{ maxWidth: 520 }}>
              <TripStart onPick={(place) => onEnter("", place)} />
              <p style={{ fontFamily: F.sans, fontSize: 13.5, lineHeight: 1.5, color: C.soft, margin: "18px 0 0" }}>
                No account needed to plan a trip.{" "}
                <button type="button" className="focus-ring" onClick={() => onEnter("")}
                  style={{ background: "none", border: "none", padding: "4px 0", fontFamily: F.sans, fontSize: 13.5, color: C.ink, textDecoration: "underline", textUnderlineOffset: 3 }}>
                  Browse without an account
                </button>
              </p>
            </div>
          </div>
          <ul style={{ listStyle: "none", padding: 0, margin: "44px 0 0", display: "flex", flexDirection: "column", gap: 22 }}>
            {GATEWAY_FEATURES.map((f) => {
              const Icon = f.icon;
              return (
                <li key={f.title} style={{ display: "flex", gap: 14 }}>
                  <span style={{ width: 40, height: 40, borderRadius: 12, background: C.wash, display: "grid", placeItems: "center", flexShrink: 0 }}><Icon size={18} color={C.ink} /></span>
                  <span>
                    <span style={{ display: "block", fontFamily: F.disp, fontSize: 17, fontWeight: 600, letterSpacing: "-0.01em", lineHeight: 1.2, marginBottom: 4 }}>{f.title}</span>
                    <span style={{ display: "block", fontFamily: F.sans, fontSize: 14, lineHeight: 1.5, color: C.soft }}>{f.body}</span>
                  </span>
                </li>
              );
            })}
          </ul>
        </div>
        )}

        {view === "account" && (
        <div style={{ margin: "40px auto 0", background: C.ink, borderRadius: 18, padding: "26px 24px 24px", maxWidth: 460 }}>
          {/* Two tabs, so which action you're taking is never ambiguous. */}
          <div style={{ display: "flex", gap: 4, background: "rgba(255,255,255,.08)", borderRadius: 12, padding: 4, marginBottom: 18 }}>
            {[{ id: "create", label: "Create account" }, { id: "signin", label: "Sign in" }].map((t) => (
              <button key={t.id} type="button" className="focus-ring" onClick={() => switchTab(t.id)}
                style={{ flex: 1, border: "none", borderRadius: 9, cursor: "pointer", padding: "9px 0", fontFamily: F.sans, fontSize: 13, fontWeight: 600,
                  background: tab === t.id ? C.canvas : "transparent", color: tab === t.id ? C.ink : "#ECEAE6" }}>
                {t.label}
              </button>
            ))}
          </div>

          {sent ? (
            /* Replaces the form rather than sitting beneath one that still
               looks actionable. */
            <div>
              <div style={{ fontFamily: F.disp, fontWeight: 700, fontSize: 20, letterSpacing: "-0.02em", color: C.canvas, marginBottom: 8 }}>Check your inbox</div>
              <p style={{ fontFamily: F.sans, fontSize: 13.5, color: "#ECEAE6", margin: "0 0 6px", lineHeight: 1.5 }}>
                {sent === "confirm" && <>We sent a confirmation link to <strong style={{ color: C.canvas }}>{addr}</strong>. Open it to finish setting up your account.</>}
                {sent === "link" && <>We sent a sign-in link to <strong style={{ color: C.canvas }}>{addr}</strong>. Open it and you're in — no password needed.</>}
                {sent === "reset" && <>We sent a link to <strong style={{ color: C.canvas }}>{addr}</strong> so you can set a new password.</>}
              </p>
              <p style={{ fontFamily: F.sans, fontSize: 12, color: "#B8B2A8", margin: "0 0 16px", lineHeight: 1.5 }}>
                Give it a minute. If it hasn't arrived, check your spam folder — we're a new sender, so mail apps are still learning to trust us.
              </p>
              <div style={{ display: "flex", gap: 16, flexWrap: "wrap" }}>
                <button type="button" className="focus-ring" onClick={resendConfirmation} disabled={busy}
                  style={{ background: "none", border: "none", padding: 0, cursor: "pointer", fontFamily: F.sans, fontSize: 12.5, color: "#ECEAE6", textDecoration: "underline" }}>Send it again</button>
                <button type="button" className="focus-ring" onClick={() => setSent(null)}
                  style={{ background: "none", border: "none", padding: 0, cursor: "pointer", fontFamily: F.sans, fontSize: 12.5, color: "#ECEAE6", textDecoration: "underline" }}>Use a different email</button>
              </div>
              {error && <p style={{ fontSize: 12.5, color: "#E7A2AF", margin: "12px 0 0" }}>{error}</p>}
            </div>
          ) : (
            <>
              <p style={{ fontFamily: F.sans, fontSize: 13, color: "#ECEAE6", margin: "0 0 16px", lineHeight: 1.5 }}>
                {tab === "create"
                  ? "An account keeps your closet, trips and saved pieces on every device you use."
                  : "Welcome back — your closet and trips are where you left them."}
              </p>

              <form onSubmit={submit} style={{ display: "flex", flexDirection: "column", gap: 12 }}>
                <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@email.com"
                  autoComplete="email" className="focus-ring"
                  style={{ width: "100%", boxSizing: "border-box", padding: "13px 14px", borderRadius: 10, border: `1px solid ${C.muted}`, background: C.ink, color: C.canvas, fontSize: 14 }} />

                <div style={{ position: "relative" }}>
                  <input type={showPassword ? "text" : "password"} value={password} onChange={(e) => setPassword(e.target.value)}
                    placeholder={tab === "create" ? "Choose a password" : "Password"}
                    autoComplete={tab === "create" ? "new-password" : "current-password"} className="focus-ring"
                    style={{ width: "100%", boxSizing: "border-box", padding: "13px 62px 13px 14px", borderRadius: 10, border: `1px solid ${C.muted}`, background: C.ink, color: C.canvas, fontSize: 14 }} />
                  {/* Typing an unseen password on a phone is how people lock
                      themselves out of accounts they just made. */}
                  <button type="button" className="focus-ring" onClick={() => setShowPassword((v) => !v)}
                    style={{ position: "absolute", right: 12, top: "50%", transform: "translateY(-50%)", background: "none", border: "none", cursor: "pointer", fontFamily: F.sans, fontSize: 12, color: "#B8B2A8" }}>
                    {showPassword ? "Hide" : "Show"}
                  </button>
                </div>

                {tab === "create" && (
                  <span style={{ fontFamily: F.sans, fontSize: 11.5, color: password.length === 0 || longEnough ? "#B8B2A8" : "#E7A2AF" }}>
                    At least 6 characters.
                  </span>
                )}

                {needsConfirm && (
                  <div style={{ fontFamily: F.sans, fontSize: 12.5, color: "#ECEAE6", lineHeight: 1.5, background: "rgba(255,255,255,.07)", borderRadius: 10, padding: "10px 12px" }}>
                    Your account exists, but the email isn't confirmed yet.{" "}
                    <button type="button" className="focus-ring" onClick={resendConfirmation} disabled={busy}
                      style={{ background: "none", border: "none", padding: 0, cursor: "pointer", fontFamily: F.sans, fontSize: 12.5, color: C.canvas, textDecoration: "underline" }}>Send the link again</button>
                  </div>
                )}

                {error && <span style={{ fontSize: 12.5, color: "#E7A2AF", lineHeight: 1.45 }}>{error}</span>}

                <button className="focus-ring" type="submit" disabled={busy || !validEmail || !longEnough}
                  style={{ background: C.canvas, color: C.ink, border: "none", borderRadius: 10, padding: "14px 0", fontFamily: F.sans, fontSize: 13.5, fontWeight: 600, cursor: "pointer", opacity: busy || !validEmail || !longEnough ? 0.55 : 1 }}>
                  {busy ? "One moment…" : tab === "create" ? "Create account" : "Sign in"}
                </button>
              </form>

              <div style={{ display: "flex", gap: 16, flexWrap: "wrap", marginTop: 14 }}>
                <button type="button" className="focus-ring" onClick={sendMagicLink} disabled={busy}
                  style={{ background: "none", border: "none", padding: 0, cursor: "pointer", fontFamily: F.sans, fontSize: 12.5, color: "#ECEAE6", textDecoration: "underline" }}>Email me a link instead</button>
                {tab === "signin" && (
                  <button type="button" className="focus-ring" onClick={sendReset} disabled={busy}
                    style={{ background: "none", border: "none", padding: 0, cursor: "pointer", fontFamily: F.sans, fontSize: 12.5, color: "#ECEAE6", textDecoration: "underline" }}>Forgot password</button>
                )}
              </div>
            </>
          )}

          {allowSkip && (
            <button className="focus-ring" type="button"
              onClick={() => onEnter("")}
              style={{ marginTop: 20, width: "100%", background: "none", border: `1px solid ${C.muted}`, borderRadius: 10, padding: "12px 0", fontFamily: F.sans, fontSize: 13, color: "#ECEAE6", cursor: "pointer" }}>
              Browse without an account →
            </button>
          )}
        </div>
        )}

        <div style={{ marginTop: 34, paddingTop: 20, borderTop: "1px solid #ECEAE6", display: "flex", gap: 16, flexWrap: "wrap", alignItems: "center" }}>
          <a href="/about/" style={{ fontSize: 13, color: "#8C8880" }}>About</a>
          <a href="/privacy/" style={{ fontSize: 13, color: "#8C8880" }}>Privacy</a>
          <a href="/affiliate-disclosure/" style={{ fontSize: 13, color: "#8C8880" }}>Affiliate disclosure</a>
          <a href="/terms/" style={{ fontSize: 13, color: "#8C8880" }}>Terms</a>
          <a href="/contact/" style={{ fontSize: 13, color: "#8C8880" }}>Contact</a>
          <a href="/guides/" style={{ fontSize: 13, color: "#8C8880" }}>Packing guides</a>
          <button className="focus-ring" onClick={() => setShowPrivacy(true)} style={{ background: "none", border: "none", padding: 0, fontSize: 13, color: "#8C8880", textDecoration: "underline", cursor: "pointer" }}>
            Quick view
          </button>
        </div>
        <p style={{ marginTop: 14, fontSize: 11.5, lineHeight: 1.5, color: "#8C8880", maxWidth: 560 }}>
          Some links on Feel Like You are affiliate links — if you buy through one we may earn a small commission at no extra cost to you.{" "}
          <a href="/affiliate-disclosure/" style={{ color: "#8C8880" }}>Learn more</a>.
        </p>
      </div>

      {showPrivacy && <PrivacyModal onClose={() => setShowPrivacy(false)} />}
    </div>
  );
}

// Four tabs, bottom nav. Watch and Discover stay out until a real product feed
// exists. Only their <ComingSoon /> router branches remain; the screens
// themselves were deleted and live in git history.
// Trips leads. The trip is where FLY's actual idea lives — a weather-matched
// list built against a closet you own — and a first-time visitor lands on a
// populated sample trip rather than a sparse product grid. The Feed is where
// intent formed on Trips gets spent, so it sits second. Worth revisiting once
// there are more advertisers than one and enough taste signal to rank on.
const TABS = [
  { id: "trips", label: "Trips" },
  { id: "feed", label: "Feed" },
  { id: "closet", label: "Closet" },
  { id: "shelf", label: "You" },
];

// Taste-profile persistence. The Gateway promises your closet and taste are
// saved between visits — this is the taste half: what you've liked in Discover
// (the signal every recommendation is ranked against), what you're watching,
// and the price-tracking list behind it. Stored as one versioned blob so the
// shape can evolve without choking on stale saves.
const TASTE_STORE_KEY = "fly_taste_v1";
const TASTE_STORE_VERSION = 1;

function loadSavedTaste() {
  try {
    const raw = localStorage.getItem(TASTE_STORE_KEY);
    if (!raw) return null;
    const t = JSON.parse(raw);
    if (!t || typeof t !== "object" || t.v !== TASTE_STORE_VERSION) return null;
    return t;
  } catch { return null; }
}

// Closet persistence. The closet is no longer tied to a single trip — it's who
// the user is, reused across every trip and shown on their profile. So it gets
// its own store, separate from the trip blob, plus a public/private flag for
// whether the profile shows it to others. Migrates any closet that was saved
// inside an older trip blob so nobody loses what they'd already entered.
const CLOSET_STORE_KEY = "fly_closet_v1";
const GARMENTS_STORE_KEY = "fly_garments_v1";
const CLOSET_STORE_VERSION = 1;

function loadSavedCloset() {
  try {
    const raw = localStorage.getItem(CLOSET_STORE_KEY);
    if (raw) {
      const c = JSON.parse(raw);
      if (c && typeof c === "object" && c.v === CLOSET_STORE_VERSION) {
        // Same re-hydration as trips: refresh each owned piece's static fields
        // (notably `kind`) from the archetype list, keeping how many the user
        // owns and any product they linked. Without this an owned belt saved
        // before `kind` existed still counts as generic "accessories" and would
        // wrongly satisfy a sunglasses or hat row in the packing check.
        const wardrobe = Array.isArray(c.wardrobe)
          ? rehydrateById(c.wardrobe, WARDROBE_ARCHETYPES, ["qty", "product"])
          : [];
        return { wardrobe, public: !!c.public };
      }
    }
    // Migration: pull a wardrobe out of a pre-existing trip blob, if any.
    const legacy = loadSavedTrip();
    if (legacy && Array.isArray(legacy.wardrobe) && legacy.wardrobe.length > 0) {
      return { wardrobe: rehydrateById(legacy.wardrobe, WARDROBE_ARCHETYPES, ["qty", "product"]), public: false };
    }
  } catch {}
  return { wardrobe: [], public: false };
}

// Saved trips — the collection shown on the "You" tab. Distinct from the single
// in-progress trip in fly_trip_v1: this is a list of trips the user has chosen
// to keep. Each entry carries the display fields the trip card needs (title,
// cities, duration, cover) plus a `trip` snapshot of the planner state so the
// trip can be reopened and resumed exactly where it was left.
const SAVED_TRIPS_KEY = "fly_trips_v1";
const SAVED_TRIPS_VERSION = 1;

function loadSavedTrips() {
  try {
    const raw = localStorage.getItem(SAVED_TRIPS_KEY);
    if (!raw) return [];
    const d = JSON.parse(raw);
    if (d && typeof d === "object" && d.v === SAVED_TRIPS_VERSION && Array.isArray(d.trips)) return d.trips;
  } catch {}
  return [];
}

export default function App() {
  const [tab, setTab] = useState("trips"); // matches the leftmost tab — landing and order agree
  const [lookItem, setLookItem] = useState(null); // product open in Shop the look
  const [feedFocus, setFeedFocus] = useState(null); // kind the Feed should lead with
  const [feedSegment, setFeedSegment] = useState("foryou"); // lifted so the segment survives tab switches
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const searchable = tab === "feed" || tab === "closet";
  // Preview convenience: skip the sign-in gate on any host that ISN'T the live
  // production domain — local dev servers, network IPs, sandbox/preview hosts,
  // file://, etc. — so the whole app can be reviewed without logging in. Only
  // the real domain requires sign-in. Append ?login to force the gate anywhere.
  const previewBypass = (() => {
    try {
      if (typeof window === "undefined") return false;
      if (window.location.search.includes("login")) return false;
      const host = window.location.hostname || "";
      const isProd = host === "shopfeellikeyou.com" || host === "www.shopfeellikeyou.com";
      return !isProd;
    } catch { return false; }
  })();
  // Lightweight sign-in gate. Real auth can replace this later; for now it's
  // enough to give the app a public landing page and a returning-user memory.
  // Guest preference: `null` = hasn't chosen, `""` = chose to browse without an
  // account. Kept separate from the Supabase session so signing out returns you
  // to browsing rather than bouncing you back to the landing page.
  const [guestPref, setGuestPref] = useState(() => {
    try {
      const stored = localStorage.getItem("fly_email");
      if (stored !== null) return stored;
    } catch {}
    return previewBypass ? "" : null;
  });

  // Real session. `authReady` stops the landing page flashing for a signed-in
  // user while getSession() resolves on first paint.
  const [session, setSession] = useState(null);
  const [recovering, setRecovering] = useState(false);
  const [authReady, setAuthReady] = useState(!supabaseReady);
  useEffect(() => {
    if (!supabase) return;
    let cancelled = false;
    supabase.auth.getSession().then(({ data }) => {
      if (cancelled) return;
      setSession(data.session ?? null);
      setAuthReady(true);
    });
    const { data: sub } = supabase.auth.onAuthStateChange((event, s) => {
      setSession(s ?? null);
      setAuthReady(true);
      // A reset link signs the user in with a temporary recovery session and
      // fires this event. Without catching it, the link appears to do nothing:
      // they land in the app still not knowing their password.
      if (event === "PASSWORD_RECOVERY") setRecovering(true);
    });
    return () => { cancelled = true; sub.subscription.unsubscribe(); };
  }, []);

  const signedInEmail = session?.user?.email ?? null;
  // Declared here, with the session they derive from, because all three sync
  // blocks below (closet, trips, liked) read them. Leaving them further down
  // put them in the temporal dead zone for the first effect that ran, which
  // throws during render and blanks the whole app.
  const userId = session?.user?.id ?? null;
  const cloudCloset = Boolean(supabaseReady && userId);
  const userEmail = signedInEmail ?? guestPref;

  // Sending a guest back to the landing page is how they reach sign-in.
  // Where the landing page opens. Someone who tapped "Sign in" inside the app
  // should get the form, not the pitch.
  const [gatewayView, setGatewayView] = useState("trip");
  const handleShowSignIn = useCallback(() => {
    try { localStorage.removeItem("fly_email"); } catch {}
    setGatewayView("account");
    setGuestPref(null);
  }, []);

  const handleSignOut = useCallback(async () => {
    if (supabase) await supabase.auth.signOut();
    // Clear the on-device copy. Without this, the signed-out browser keeps the
    // closet that was just loaded from the cloud, and the next person to use
    // this device — a shared laptop, a friend's phone — sees someone else's
    // wardrobe. The cloud copy is untouched and returns on next sign-in.
    setWardrobe([]);
    setClosetPublic(false);
    setSavedTrips([]);
    setShares([]);
    try {
      localStorage.removeItem(CLOSET_STORE_KEY);
      localStorage.removeItem(SAVED_TRIPS_KEY);
      localStorage.removeItem(TRIP_STORE_KEY); // the in-progress trip too
      localStorage.removeItem(TASTE_STORE_KEY);
      localStorage.removeItem(GARMENTS_STORE_KEY);
      localStorage.removeItem(OWNED_EXACT_KEY);
    } catch {}
    setLiked([]);
    setWatchlist([]);
    setTracked([]);
    setGarments([]);
    // Land them in guest mode, not back at the front door.
    try { localStorage.setItem("fly_email", ""); } catch {}
    setGuestPref("");
  }, []);
  // Liked items ARE the style profile now — what used to be manually pinned
  // is now built up by swiping. Downstream screens (trip planner, trip detail)
  // read this as the taste signal. Rehydrate from a prior visit if we have one,
  // otherwise start EMPTY — a brand-new account is a net-new experience with no
  // seeded likes or tracked items. Recommendations fall back to trend picks
  // ("popular picks for you") until the user swipes a real signal.
  const savedTaste = useMemo(loadSavedTaste, []);
  const [liked, setLiked] = useState(savedTaste?.liked ?? []);
  const [watchlist, setWatchlist] = useState(savedTaste?.watchlist ?? []);
  const [tracked, setTracked] = useState(savedTaste?.tracked ?? []);

  const [tasteLoaded, setTasteLoaded] = useState(false);

  // Third and last of the two-home stores. Liked is the one that changes the
  // product experience most — the Feed ranks against it — so syncing it is what
  // makes recommendations follow someone between devices.
  useEffect(() => {
    if (!cloudCloset) { setTasteLoaded(false); return; }
    let cancelled = false;
    (async () => {
      try {
        const adopted = await adoptLocalLiked(userId, liked);
        const cloudLiked = adopted ?? (await fetchLiked(userId)) ?? [];
        const cloudTaste = (await fetchTaste(userId)) ?? { watchlist: [], tracked: [] };
        if (cancelled) return;
        setLiked(cloudLiked);
        setWatchlist(cloudTaste.watchlist);
        setTracked(cloudTaste.tracked);
        setTasteLoaded(true);
      } catch (err) {
        if (cancelled) return;
        console.warn("[FLY] taste load failed", err);
        setTasteLoaded(true);
      }
    })();
    return () => { cancelled = true; };
  }, [cloudCloset, userId]);

  // Guests keep the local mirror; signed-in users don't write to it, so a stale
  // browser copy can't overwrite the cloud on reload.
  useEffect(() => {
    if (cloudCloset) return;
    try {
      localStorage.setItem(
        TASTE_STORE_KEY,
        JSON.stringify({ v: TASTE_STORE_VERSION, liked, watchlist, tracked })
      );
    } catch {}
  }, [liked, watchlist, tracked, cloudCloset]);

  // Watchlist and tracked are read and written whole, so they go up together
  // whenever they settle. Guarded on tasteLoaded so the initial load can't
  // immediately push an empty list back over real data.
  useEffect(() => {
    if (!cloudCloset || !tasteLoaded) return;
    pushTaste(userId, { watchlist, tracked }).catch((e) => console.warn("[FLY] taste save", e));
  }, [watchlist, tracked, cloudCloset, tasteLoaded, userId]);

  // The closet is a top-level, cross-trip concept: the user sets it up once and
  // reuses it on every trip, and it shows on their profile. `closetPublic`
  // controls whether other people can see it there.
  const savedCloset = useMemo(loadSavedCloset, []);
  const [wardrobe, setWardrobe] = useState(savedCloset.wardrobe);
  const [closetPublic, setClosetPublic] = useState(savedCloset.public);

  // The closet has two homes. Signed in, Supabase is the source of truth and
  // the closet follows you between devices. As a guest it stays in this
  // browser. `cloudCloset` is the switch, and `syncedRef` holds the last
  // known cloud state so writes can send only what changed.
  const syncedRef = useRef([]);
  const [closetLoaded, setClosetLoaded] = useState(false);

  // Individual garments — the real wardrobe. Separate from wardrobe_items,
  // which stays the archetype-and-quantity model the trip flow uses.
  const [garments, setGarments] = useState(() => {
    try {
      const raw = localStorage.getItem(GARMENTS_STORE_KEY);
      const parsed = raw ? JSON.parse(raw) : null;
      return Array.isArray(parsed) ? parsed : [];
    } catch { return []; }
  });

  useEffect(() => {
    if (cloudCloset) return; // signed in: Supabase owns this
    try { localStorage.setItem(GARMENTS_STORE_KEY, JSON.stringify(garments)); } catch {}
  }, [garments, cloudCloset]);

  useEffect(() => {
    if (!cloudCloset) return;
    let cancelled = false;
    (async () => {
      try {
        const adopted = await adoptLocalGarments(userId, garments);
        const cloud = adopted ?? (await fetchGarments(userId)) ?? [];
        if (!cancelled) setGarments(cloud);
      } catch (err) {
        if (!cancelled) console.warn("[FLY] garments load failed", err);
      }
    })();
    return () => { cancelled = true; };
  }, [cloudCloset, userId]);

  const handleAddGarments = useCallback((made) => {
    setGarments((g) => [...made, ...g]);
    if (cloudCloset) {
      addGarments(userId, made).catch((err) => {
        console.warn("[FLY] garment add failed", err);
        setToast("Couldn't save that to your closet — check your connection.");
        setTimeout(() => setToast(null), 3600);
      });
    }
  }, [cloudCloset, userId]);

  const handleUpdateGarment = useCallback((g) => {
    setGarments((list) => list.map((x) => (x.id === g.id ? g : x)));
    if (cloudCloset) updateGarment(userId, g).catch((e) => console.warn("[FLY] garment update", e));
  }, [cloudCloset, userId]);

  const handleRemoveGarment = useCallback((id) => {
    setGarments((list) => list.filter((x) => x.id !== id));
    if (cloudCloset) deleteGarment(userId, id).catch((e) => console.warn("[FLY] garment delete", e));
  }, [cloudCloset, userId]);

  useEffect(() => {
    if (!cloudCloset) { setClosetLoaded(false); return; }
    let cancelled = false;
    (async () => {
      try {
        // Someone who built a closet as a guest and then signed up keeps it —
        // adoptLocalCloset only writes when the account's closet is empty.
        const adopted = await adoptLocalCloset(userId, wardrobe);
        const cloud = adopted ?? (await fetchCloset(userId)) ?? [];
        if (cancelled) return;
        // Same rehydration guests get: refresh static fields from the archetype
        // list so an old row missing `kind` can't wrongly satisfy a packing row.
        const fresh = rehydrateById(cloud, WARDROBE_ARCHETYPES, ["qty", "product", "photo"]);
        syncedRef.current = fresh;
        setWardrobe(fresh);
        setClosetPublic(await fetchClosetPublic(userId));
        setClosetLoaded(true);
      } catch (err) {
        if (cancelled) return;
        console.warn("[FLY] closet load failed", err);
        setToast("Couldn't load your closet — showing this device's copy.");
        setTimeout(() => setToast(null), 3600);
        setClosetLoaded(true);
      }
    })();
    return () => { cancelled = true; };
  }, [cloudCloset, userId]);

  // Guests keep the localStorage mirror. Signed-in users don't write to it —
  // two writers would let a stale browser copy overwrite the cloud on reload.
  useEffect(() => {
    if (cloudCloset) return;
    try {
      localStorage.setItem(
        CLOSET_STORE_KEY,
        JSON.stringify({ v: CLOSET_STORE_VERSION, wardrobe, public: closetPublic })
      );
    } catch {}
  }, [wardrobe, closetPublic, cloudCloset]);

  useEffect(() => {
    if (!cloudCloset || !closetLoaded) return;
    pushClosetPublic(userId, closetPublic).catch((e) => console.warn("[FLY] closet visibility", e));
  }, [closetPublic, cloudCloset, closetLoaded, userId]);

  // Photos are the only thing large enough to exhaust localStorage, so the
  // write is attempted BEFORE the state changes. If the quota is blown we keep
  // the old closet and tell the user, instead of silently dropping the save
  // (the persistence effect below catches and discards, which would look like
  // the photo vanished on reload).
  const commitWardrobe = useCallback((next) => {
    if (cloudCloset) {
      // Optimistic: show it immediately, then send only the changed rows.
      // There's no quota to hit here, so the failure mode is a network error,
      // not a full disk — hence a different message and no rollback.
      setWardrobe(next);
      pushClosetDiff(userId, syncedRef.current, next)
        .then(() => { syncedRef.current = next; })
        .catch((err) => {
          console.warn("[FLY] closet save failed", err);
          setToast("Couldn't save that — check your connection.");
          setTimeout(() => setToast(null), 3600);
        });
      return true;
    }
    try {
      localStorage.setItem(
        CLOSET_STORE_KEY,
        JSON.stringify({ v: CLOSET_STORE_VERSION, wardrobe: next, public: closetPublic })
      );
    } catch {
      setToast("No room left for more photos — remove one and try again.");
      setTimeout(() => setToast(null), 3200);
      return false;
    }
    setWardrobe(next);
    return true;
  }, [closetPublic, cloudCloset, userId]);

  // Every closet write goes through here so nothing can bypass the sync. Child
  // screens receive this in place of the raw setState — passing setWardrobe down
  // would let ClosetSetup or ClosetView save to state only, and a signed-in
  // user's changes would vanish on reload.
  const saveWardrobe = useCallback((updater) => {
    const next = typeof updater === "function" ? updater(wardrobe) : updater;
    commitWardrobe(next);
  }, [wardrobe, commitWardrobe]);

  // Computed outside the updater on purpose: React can invoke a state updater
  // more than once, so scheduling the write from inside it could fire the
  // localStorage save twice. commitWardrobe writes first, then sets state.
  // A piece is an archetype with a quantity — "Tank tops ×3" is three real
  // garments — so photos are a list, not one slot. Capped at 8 because each is
  // ~59KB and a guest's whole closet has to fit in localStorage.
  const PHOTOS_PER_PIECE = 8;

  const handleAddPiecePhotos = useCallback((pieceId, dataUrls) => {
    const incoming = Array.isArray(dataUrls) ? dataUrls : [dataUrls];
    commitWardrobe(
      wardrobe.map((x) => {
        if (x.id !== pieceId) return x;
        const current = Array.isArray(x.photos) ? x.photos : (x.photo ? [x.photo] : []);
        return { ...x, photos: [...current, ...incoming].slice(0, PHOTOS_PER_PIECE), photo: undefined };
      })
    );
  }, [wardrobe, commitWardrobe]);

  const handleRemovePiecePhoto = useCallback((pieceId, index) => {
    commitWardrobe(
      wardrobe.map((x) => {
        if (x.id !== pieceId) return x;
        const current = Array.isArray(x.photos) ? x.photos : (x.photo ? [x.photo] : []);
        return { ...x, photos: current.filter((_, i) => i !== index), photo: undefined };
      })
    );
  }, [wardrobe, commitWardrobe]);

  // Live affiliate products, loaded once for the whole app. This has to live
  // here rather than in a screen: a product only carries the tracked
  // aw_deep_link (`sourceUrl`) if it came from the feed, so anything mounted
  // without it can only ever produce untracked search links.
  const [feedProducts, setFeedProducts] = useState([]);
  const [feedState, setFeedState] = useState("loading"); // loading | ready | error
  useEffect(() => {
    let cancelled = false;
    fetchFeedProducts()
      .then((p) => {
        if (cancelled) return;
        setFeedProducts(p);
        setFeedState("ready");
      })
      .catch(() => { if (!cancelled) setFeedState("error"); });
    return () => { cancelled = true; };
  }, []);

  // Real products lead; the sample catalog fills categories the feed doesn't
  // cover yet. As more advertisers are approved the samples crowd out.
  const allProducts = useMemo(() => {
    if (feedProducts.length === 0) return CATALOG;
    const feedCats = new Set(feedProducts.map((p) => p.category));
    return [...feedProducts, ...CATALOG.filter((c) => !feedCats.has(c.category))];
  }, [feedProducts]);

  const [openTrip, setOpenTrip] = useState(null);
  const [toast, setToast] = useState(null);

  // Saved trips shown on the "You" tab, persisted independently of the single
  // in-progress trip. plannerKey is bumped to force the trip planner to remount
  // and re-read localStorage when the user reopens a saved trip.
  const [savedTrips, setSavedTrips] = useState(loadSavedTrips);
  const [tripsLoaded, setTripsLoaded] = useState(false);

  // Same two-home arrangement as the closet: cloud when signed in, this
  // browser when not, and a guest's trips come with them on sign-up.
  useEffect(() => {
    if (!cloudCloset) { setTripsLoaded(false); return; }
    let cancelled = false;
    (async () => {
      try {
        const adopted = await adoptLocalTrips(userId, savedTrips);
        const cloud = adopted ?? (await fetchTrips(userId)) ?? [];
        if (cancelled) return;
        setSavedTrips(cloud);
        setTripsLoaded(true);
      } catch (err) {
        if (cancelled) return;
        console.warn("[FLY] trips load failed", err);
        setTripsLoaded(true);
      }
    })();
    return () => { cancelled = true; };
  }, [cloudCloset, userId]);
  // Links to shared trips. They only exist in the cloud, so a guest has none.
  const [shares, setShares] = useState([]);
  useEffect(() => {
    if (!cloudCloset) { setShares([]); return; }
    let cancelled = false;
    fetchShares(userId).then((list) => { if (!cancelled) setShares(list); }).catch((err) => console.warn("[FLY] links load failed", err));
    return () => { cancelled = true; };
  }, [cloudCloset, userId]);
  const [plannerKey, setPlannerKey] = useState(0);
  useEffect(() => {
    try {
      if (cloudCloset) return; // signed in: Supabase owns trips, not this browser
      localStorage.setItem(SAVED_TRIPS_KEY, JSON.stringify({ v: SAVED_TRIPS_VERSION, trips: savedTrips }));
    } catch {}
  }, [savedTrips, cloudCloset]);

  const pins = liked; // style profile alias for screens that match against taste

  const handleTrackPrice = useCallback((pin) => {
    setTracked((t) => {
      if (t.some((x) => x.title === pin.title && x.store === pin.store)) {
        setToast(`Already tracking "${pin.title}"`);
        return t;
      }
      setToast(`Now tracking "${pin.title}"`);
      return [...t, { id: Date.now(), title: pin.title, store: pin.store, history: [pin.price, pin.price], tag: pin.tag, droppedAt: null, threshold: Math.round(pin.price * 0.85) }];
    });
    setTimeout(() => setToast(null), 2600);
  }, []);

  // Starring an item on the swipe deck adds it to the watchlist AND to price
  // tracking, since "watch this" and "tell me when it drops" are the same intent.
  const handleToggleWatch = useCallback(
    (item) => {
      setWatchlist((w) => {
        const already = w.some((x) => x.id === item.id);
        if (already) {
          setToast(`Removed "${item.title}" from watchlist`);
          setTracked((t) => t.filter((x) => !(x.title === item.title && x.store === item.store)));
          setTimeout(() => setToast(null), 2200);
          return w.filter((x) => x.id !== item.id);
        }
        setToast(`Watching "${item.title}"`);
        setTracked((t) =>
          t.some((x) => x.title === item.title && x.store === item.store)
            ? t
            : [...t, { id: Date.now(), title: item.title, store: item.store, history: [item.was || item.price, item.price], tag: item.tag, color: item.color, imageUrl: item.imageUrl, droppedAt: item.was && item.was > item.price ? "just now" : null, threshold: Math.round(item.price * 0.85) }]
        );
        setTimeout(() => setToast(null), 2200);
        return [...w, item];
      });
    },
    []
  );

  // Same archetype resolution the feed heart uses, so a piece added from Shop
  // the look is indistinguishable from one added via the closet deck.
  const handleOwnFromLook = useCallback((item) => {
    fly("closet_add", { surface: "look", kind: item.kind || "unknown" });
    const archetype =
      (item.kind && WARDROBE_ARCHETYPES.find((a) => a.kind === item.kind)) ||
      WARDROBE_ARCHETYPES.find((a) => a.category === item.category);
    if (!archetype) return;
    saveWardrobe((w) => {
      const existing = w.find((x) => x.id === archetype.id);
      if (existing) return w.map((x) => (x.id === archetype.id ? { ...x, qty: (x.qty || 0) + 1 } : x));
      return [...w, { ...archetype, qty: 1 }];
    });
    setLookItem(null);
  }, [saveWardrobe]);

  // Drop-in replacement for setLiked that syncs whatever changed. Handed to
  // FeedScreen in place of the raw setter, so it can't update likes without the
  // cloud hearing about it — and it didn't need its API changed.
  //
  // `next` is computed outside the updater deliberately: React can invoke an
  // updater more than once, and side effects belong nowhere near that.
  const syncLiked = useCallback((updater) => {
    const prev = liked;
    const next = typeof updater === "function" ? updater(prev) : updater;
    if (cloudCloset) {
      const prevIds = new Set(prev.map((i) => i.id));
      const nextIds = new Set(next.map((i) => i.id));
      next.filter((i) => !prevIds.has(i.id)).forEach((i) =>
        addLiked(userId, i).catch((e) => console.warn("[FLY] like sync", e))
      );
      prev.filter((i) => !nextIds.has(i.id)).forEach((i) =>
        removeLiked(userId, i.id).catch((e) => console.warn("[FLY] unlike sync", e))
      );
    }
    setLiked(next);
  }, [liked, cloudCloset, userId]);

  const handleToggleLiked = useCallback((item) => {
    syncLiked((l) => (l.some((x) => x.id === item.id) ? l.filter((x) => x.id !== item.id) : [...l, item]));
  }, [syncLiked]);

  // "Find it" on a packing item hands off to the Feed, focused on that kind,
  // instead of opening a retailer-picker modal. One tap, and the user lands
  // somewhere they can actually browse.
  const handleFindIt = useCallback((item, opts = {}) => {
    // Reached from "Browse more" inside the packing picker, so the surface is
    // "browse_more", not "packing" — the row tap already fired that one. The
    // split answers a question worth knowing: how often is our shortlist not
    // enough? `covered` separates "I need this" from "I fancy a new one".
    fly("find_it", { surface: "browse_more", kind: item.kind || "unknown", covered: !!opts.covered });
    setFeedFocus(item.kind || null);
    setOpenTrip(null);
    setTab("feed");
  }, []);

  const handleOpenTrip = useCallback((trip) => setOpenTrip(trip), []);

  const goToTab = useCallback((id) => {
    setOpenTrip(null);
    // Leaving a searchable tab drops the query, so a stale filter can't hide
    // content on a tab with no search box to explain it.
    setSearchOpen(false);
    setSearchQuery("");
    setTab(id);
  }, []);

  // Save (or update) a trip into the "You" tab collection. Upserts by id so
  // re-saving an already-saved trip refreshes the same card instead of piling
  // up duplicates.
  // Notes written after a trip. Stored inside the trip snapshot, so they ride
  // along with everything else — the same upsert, the same row, no migration.
  // This is the hook the October retrospective hangs off: "what did you
  // actually wear" needs somewhere to put the answer, and a trip needs to know
  // it's over before it's worth asking.
  const handleTripNote = useCallback((tripId, notes) => {
    const current = savedTrips.find((t) => t.id === tripId);
    if (!current) return;
    const next = { ...current, trip: { ...(current.trip || {}), notes } };
    // Computed OUTSIDE the updater: React can run updaters twice, so a network
    // call inside one fires twice. Same trap as the queueMicrotask bug.
    setSavedTrips((list) => list.map((t) => (t.id === tripId ? next : t)));
    if (cloudCloset) {
      upsertTrip(userId, next).catch((err) => console.warn("[FLY] note save failed", err));
    }
  }, [savedTrips, cloudCloset, userId]);

  const putTrip = (snap) => setSavedTrips((list) =>
    list.some((t) => t.id === snap.id) ? list.map((t) => (t.id === snap.id ? snap : t)) : [snap, ...list]);
  // `row` is null when the link is off.
  const putShare = (tripId, row) => setShares((list) => {
    const rest = list.filter((x) => x.client_id !== tripId);
    return row ? [...rest, row] : rest;
  });

  // `live` is the new copy for this trip's link, when it has one.
  const handleSaveTrip = useCallback((snap, live) => {
    fly("trip_save", { stops: (snap.cities || []).length });
    if (cloudCloset) {
      upsertTrip(userId, snap).then(async () => {
        if (!live) return;
        try { putShare(snap.id, await updateShare(userId, snap.id, live)); }
        catch (err) {
          console.warn("[FLY] link update failed", err);
          setToast("Trip saved, but its link still shows the old list.");
          setTimeout(() => setToast(null), 3600);
        }
      }).catch((err) => {
        console.warn("[FLY] trip save failed", err);
        setToast("Couldn't save that trip — check your connection.");
        setTimeout(() => setToast(null), 3600);
      });
    }
    putTrip(snap);
    setToast("Trip saved to your You tab");
    setTimeout(() => setToast(null), 2600);
  }, [cloudCloset, userId]);

  // Sharing saves the trip first: the database only shares a trip it has.
  const handleShare = useCallback(async (snap, copy) => {
    await upsertTrip(userId, snap);
    putTrip(snap);
    putShare(snap.id, await createShare(userId, snap.id, copy));
    fly("trip_share");
  }, [userId]);
  const handleUnshare = useCallback(async (tripId) => {
    await deleteShare(userId, tripId);
    putShare(tripId, null);
  }, [userId]);

  const handleRemoveSavedTrip = useCallback((id) => {
    if (cloudCloset) {
      deleteTrip(userId, id).catch((err) => console.warn("[FLY] trip delete failed", err));
    }
    setSavedTrips((list) => list.filter((t) => t.id !== id));
    putShare(id, null); // the database turns the link off with the trip
  }, [cloudCloset, userId]);

  // Reopen a saved trip: drop its snapshot into the in-progress slot the planner
  // reads on mount, then jump to the Trip tab and remount the planner so it
  // hydrates from that snapshot.
  // Start a fresh trip. Without this the planner keeps the first trip's
  // savedTripId forever, so every later save updates that same record and a
  // profile can only ever show one trip. Clearing the in-progress blob and
  // remounting gives the planner a null savedTripId, which makes the next save
  // create a new trip instead of overwriting.
  // Returns false if the person chose to keep the trip they're planning.
  const clearCurrentTrip = useCallback(() => {
    try {
      const raw = localStorage.getItem(TRIP_STORE_KEY);
      const cur = raw ? JSON.parse(raw) : null;
      // Only nag when there's genuine unsaved work to lose.
      const unsaved = cur && !cur.savedTripId && Array.isArray(cur.legs) && cur.legs.length > 0;
      if (unsaved && !window.confirm("Start a new trip? The one you're planning hasn't been saved.")) return false;
      localStorage.removeItem(TRIP_STORE_KEY);
    } catch {}
    return true;
  }, []);

  const handleNewTrip = useCallback(() => {
    if (!clearCurrentTrip()) return;
    setOpenTrip(null);
    setPlannerKey((k) => k + 1);
    setTab("trips");
  }, [clearCurrentTrip]);

  // A place picked on the landing page. The planner reads it once, as it mounts.
  const [startPlace, setStartPlace] = useState(null);

  const handleOpenSavedTrip = useCallback((snap) => {
    try {
      localStorage.setItem(
        TRIP_STORE_KEY,
        JSON.stringify({ v: TRIP_STORE_VERSION, ...snap.trip, savedTripId: snap.id })
      );
    } catch {}
    setOpenTrip(null);
    setTab("trips");
    setPlannerKey((k) => k + 1);
  }, []);

  // Hold the first paint until we know whether there's a session, otherwise a
  // returning signed-in user sees the landing page flash before the app.
  if (!authReady) return null;

  // Arriving from a reset link: ask for the new password before anything else.
  if (recovering) {
    return <SetNewPassword onDone={() => setRecovering(false)} />;
  }

  // Strict null check: "" is a guest who chose to browse, and `!""` is true,
  // so a loose check would bounce them straight back to the landing page.
  if (userEmail === null) {
    return (
      <Gateway
        startOn={gatewayView}
        onEnter={(email, place) => {
          if (place && !clearCurrentTrip()) return;
          fly("entered", { how: "guest" });
          try { localStorage.setItem("fly_email", email); } catch {}
          if (place) { setStartPlace(place); setTab("trips"); }
          setGatewayView("trip");
          setGuestPref(email);
        }}
      />
    );
  }

  return (
    // Flex column at full viewport height: the screen area grows to fill
    // whatever is left, so the bottom nav sits on the bottom edge even when a
    // tab has almost no content. 100dvh (not vh) so mobile browser chrome
    // collapsing doesn't leave the nav floating.
    <div className="fly-shell" style={{ fontFamily: FONT_BODY, background: C.canvas, minHeight: "100dvh", color: C.ink }}>
      <style>{GLOBAL_STYLES}</style>

      {/* Desktop navigation. Rendered always, shown only at >=1024px — the
          phone keeps its bottom tab bar, and display:none keeps whichever one
          is inactive out of the accessibility tree, so a screen reader never
          meets two sets of tabs. */}
      <nav className="fly-rail" aria-label="Sections">
        <span style={{ fontFamily: F.disp, fontWeight: 800, fontSize: 24, letterSpacing: "-0.03em", color: C.ink, padding: "0 10px 24px" }}>FLY</span>
        {TABS.map((t) => {
          const active = tab === t.id && !openTrip;
          return (
            <button
              key={t.id}
              className="focus-ring"
              onClick={() => goToTab(t.id)}
              aria-current={active ? "page" : undefined}
              style={{
                display: "flex", alignItems: "center", gap: 10, width: "100%",
                padding: "11px 12px", borderRadius: 10, border: "none", cursor: "pointer",
                background: active ? C.wash : "transparent",
                color: active ? C.ink : C.muted,
                fontFamily: F.sans, fontSize: 14, fontWeight: 600, letterSpacing: "0.01em", textAlign: "left",
              }}
            >
              <span style={{ width: 6, height: 6, borderRadius: "50%", flexShrink: 0, background: active ? C.accent : "currentColor", opacity: 0.9 }} />
              {t.label}
            </button>
          );
        })}
      </nav>

      <div className="fly-main">

      {/* Top bar: wordmark left, actions right. Navigation lives at the
          bottom now, so this stays out of the way of the feed. */}
      <div style={{ background: C.canvas, position: "sticky", top: 0, zIndex: 20, display: "flex", alignItems: "center", justifyContent: "space-between", padding: "20px 18px 12px" }}>
        {searchOpen ? (
          <input
            autoFocus
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Escape") { setSearchQuery(""); setSearchOpen(false); } }}
            placeholder={tab === "closet" ? "Search your closet…" : "Search pieces, categories…"}
            aria-label="Search"
            style={{ flex: 1, border: "none", borderBottom: `1px solid ${C.ink}`, background: "transparent", fontFamily: F.sans, fontSize: 15, color: C.ink, padding: "6px 0", outline: "none" }}
          />
        ) : (
          <>
            <span className="fly-phone-only" style={{ fontFamily: F.disp, fontWeight: 800, fontSize: 22, letterSpacing: "-0.03em", color: C.ink }}>FLY</span>
            <span className="fly-desk-only" style={{ fontFamily: F.disp, fontWeight: 700, fontSize: 22, letterSpacing: "-0.02em", color: C.ink }}>
              {openTrip ? "Trip" : (TABS.find((t) => t.id === tab) || {}).label || "FLY"}
            </span>
          </>
        )}
        <span style={{ display: "flex", alignItems: "center", gap: 16, color: C.ink, marginLeft: 16 }}>
          {/* Search only appears on the two tabs it can actually filter. */}
          {searchable && (
          <button
            className="focus-ring"
            onClick={() => { if (searchOpen) { setSearchQuery(""); } setSearchOpen((v) => !v); }}
            aria-label={searchOpen ? "Close search" : "Search"}
            style={{ background: "none", border: "none", padding: 0, cursor: "pointer", color: C.ink, display: "grid", placeItems: "center" }}
          >
            {searchOpen ? <X size={20} /> : <Search size={20} />}
          </button>
          )}
        </span>
      </div>

      {/* Everything that scrolls. flex:1 pushes the nav to the bottom edge. */}
      <div style={{ flex: 1, display: "flex", flexDirection: "column" }}>
      {/* Screens */}
      {tab === "board" ? (
        // Placeholder for Discover. Not reachable: "board" is not in TABS.
        <ComingSoon
          icon={Compass}
          title="Discover your taste"
          description="A swipe feed that learns what you love. Like the pieces that feel like you and skip the ones that don't — FLY builds a picture of your style so every trip's packing and shopping picks are chosen for you, not generic."
          points={[
            "Swipe through real, shoppable pieces to teach FLY your taste.",
            "The more you swipe, the sharper your recommendations get.",
            "Your style then shapes what each trip suggests you pack and buy.",
          ]}
        />
      ) : tab === "watch" ? (
        // Placeholder for Watch. Not reachable: "watch" is not in TABS.
        <ComingSoon
          icon={Bell}
          title="Watch the pieces you love"
          description="Save the items you're not ready to buy yet and let FLY keep an eye on them. When a piece you're watching drops in price, you'll get a nudge — so you buy at the right moment instead of guessing."
          points={[
            "Save pieces from Discover and your trips to a watchlist.",
            "FLY tracks their prices in the background.",
            "Get alerted the moment something you want goes on sale.",
          ]}
        />
      ) : tab === "trips" ? (
        // Trip planning, itinerary and the packing list all live here.
        <TripPlannerScreen key={plannerKey} pins={pins} wardrobe={wardrobe} setWardrobe={saveWardrobe} onSaveTrip={handleSaveTrip} onFindIt={handleFindIt} products={allProducts} onNewTrip={handleNewTrip} onAddPhotos={handleAddPiecePhotos} onRemovePhoto={handleRemovePiecePhoto} garments={garments} startPlace={startPlace} onStartPlaceUsed={() => setStartPlace(null)} shares={shares} signedIn={cloudCloset} onShare={handleShare} onUnshare={handleUnshare} onSignIn={handleShowSignIn} />
      ) : tab === "closet" ? (
        <ClosetScreen
          garments={garments}
          onAdd={handleAddGarments}
          onUpdate={handleUpdateGarment}
          onRemove={handleRemoveGarment}
          query={searchQuery}
          onGoTo={goToTab}
          archetypeCount={wardrobe.length}
        />
      ) : tab === "feed" ? (
        <FeedScreen
          liked={liked}
          setLiked={syncLiked}
          savedTrips={savedTrips}
          focusKind={feedFocus}
          onClearFocus={() => setFeedFocus(null)}
          segment={feedSegment}
          onSegment={setFeedSegment}
          query={searchQuery}
          products={allProducts}
          onOpenLook={setLookItem}
          onGoTo={goToTab}
        />
      ) : (
        <ShelfScreen
          key={tab}
          mode={tab === "closet" ? "closet" : tab === "shelf" ? "you" : "trips"}
          liked={liked}
          savedTrips={savedTrips}
          onOpenSavedTrip={handleOpenSavedTrip}
          onNewTrip={handleNewTrip}
          onRemoveSavedTrip={handleRemoveSavedTrip}
          onTripNote={handleTripNote}
          onGoTo={goToTab}
          wardrobe={wardrobe}
          setWardrobe={saveWardrobe}
          onAddPhotos={handleAddPiecePhotos}
          onRemovePhoto={handleRemovePiecePhoto}
          query={tab === "closet" ? searchQuery : ""}
          products={allProducts}
          authEmail={signedInEmail}
          onSignIn={handleShowSignIn}
          onSignOut={handleSignOut}
          shares={shares}
          onUnshare={handleUnshare}
        />
      )}

      {lookItem && (
        <ShopTheLook
          item={lookItem}
          liked={liked}
          onToggleLike={handleToggleLiked}
          onAddToCloset={handleOwnFromLook}
          onClose={() => setLookItem(null)}
        />
      )}

      {/* Global footer — persistent affiliate disclosure + policy links, shown
          under every screen (including those with shoppable buttons). */}
      <footer style={{ borderTop: "1px solid #ECEAE6", padding: "22px 32px 32px", marginTop: 8 }}>
        <p style={{ fontSize: 11.5, lineHeight: 1.5, color: "#8C8880", margin: "0 0 12px", maxWidth: 620 }}>
          Some links on Feel Like You are affiliate links — if you buy through one we may earn a small commission at no extra cost to you.{" "}
          <a href="/affiliate-disclosure/" style={{ color: "#171512" }}>Learn more</a>.
        </p>
        <div style={{ display: "flex", gap: 16, flexWrap: "wrap", alignItems: "center" }}>
          <a href="/about/" style={{ fontSize: 13, color: "#8C8880" }}>About</a>
          <a href="/privacy/" style={{ fontSize: 13, color: "#8C8880" }}>Privacy</a>
          <a href="/affiliate-disclosure/" style={{ fontSize: 13, color: "#8C8880" }}>Affiliate disclosure</a>
          <a href="/terms/" style={{ fontSize: 13, color: "#8C8880" }}>Terms</a>
          <a href="/contact/" style={{ fontSize: 13, color: "#8C8880" }}>Contact</a>
          <a href="/guides/" style={{ fontSize: 13, color: "#8C8880" }}>Packing guides</a>
          <span style={{ fontSize: 13, color: "#8C8880" }}>© Feel Like You</span>
        </div>
      </footer>
      </div>

      {/* Bottom nav — four tabs, dot indicator, active in ink with an accent
          dot. Sits above the safe-area inset so it clears the home bar. */}
      <nav className="fly-bottom-nav" aria-label="Sections" style={{ position: "sticky", bottom: 0, zIndex: 20, flexShrink: 0, borderTop: `1px solid ${C.line}`, background: C.canvas }}>
        {TABS.map((t) => {
          const active = tab === t.id && !openTrip;
          return (
            <button
              key={t.id}
              className="nav-tab focus-ring"
              onClick={() => goToTab(t.id)}
              aria-current={active ? "page" : undefined}
              style={{
                flex: 1, display: "flex", flexDirection: "column", alignItems: "center", gap: 5,
                padding: "11px 0 calc(14px + env(safe-area-inset-bottom))",
                background: "none", border: "none", cursor: "pointer",
                fontFamily: F.sans, fontSize: 10, fontWeight: 600, letterSpacing: "0.02em",
                color: active ? C.ink : C.muted,
              }}
            >
              <span style={{ width: 6, height: 6, borderRadius: "50%", background: active ? C.accent : "currentColor", opacity: 0.9 }} />
              {t.label}
            </button>
          );
        })}
      </nav>
      </div>{/* /fly-main */}


      {/* Toast */}
      {toast && (
        <div
          style={{
            position: "fixed",
            bottom: 24,
            left: "50%",
            transform: "translateX(-50%)",
            background: "#171512",
            color: "#FFFFFF",
            padding: "10px 18px",
            borderRadius: 0,
            fontSize: 13,
            
            zIndex: 60,
          }}
        >
          {toast}
        </div>
      )}
    </div>
  );
}
