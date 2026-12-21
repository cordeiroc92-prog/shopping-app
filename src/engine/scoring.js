import { CATALOG, SWATCHES, COLOUR_WORD_MAP } from "../data/catalog.js";
import { CATEGORY_ALIASES, CLIMATE_KEYWORDS, CLIMATE_PRIORITY } from "../data/packing-rows.js";
import { requiredClimateFor, pieceSuits } from "./wardrobe.js";

export function hexToRgb(hex) {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

export function colorDistance(a, b) {
  const [r1, g1, b1] = hexToRgb(a);
  const [r2, g2, b2] = hexToRgb(b);
  return Math.sqrt((r1 - r2) ** 2 + (g1 - g2) ** 2 + (b1 - b2) ** 2);
}

export function avgColor(hexes) {
  if (hexes.length === 0) return "#8A8172";
  const rgbs = hexes.map(hexToRgb);
  const avg = rgbs
    .reduce((acc, [r, g, b]) => [acc[0] + r, acc[1] + g, acc[2] + b], [0, 0, 0])
    .map((v) => Math.round(v / rgbs.length));
  return `#${avg.map((v) => v.toString(16).padStart(2, "0")).join("")}`;
}

// Shared scoring engine: ranks a catalog item against a style profile
// (the pins on the mood board), optionally weighted toward one focal pin.
export function scoreAgainstBoard(item, board, focalPin) {
  const factors = [];
  let total = 0;
  if (board.length === 0) return { total: 0, factors: [] };

  if (focalPin) {
    const sameTagCount = board.filter((p) => p.tag === item.tag).length;
    const clickedMatches = item.tag === focalPin.tag;
    let catScore = 0;
    if (clickedMatches) catScore += 2.2;
    if (sameTagCount >= 2) catScore += 1.3;
    if (catScore > 0) {
      factors.push({
        detail: clickedMatches ? `matches "${focalPin.tag}" you pinned` : `"${item.tag}" appears ${sameTagCount}x on your board`,
        weight: catScore,
      });
      total += catScore;
    }
    const dFocal = colorDistance(item.color, focalPin.color);
    const focalColorScore = Math.max(0, 2.4 - dFocal / 90);
    if (focalColorScore > 0.3) {
      factors.push({ detail: "close tonal match to the piece you pinned", weight: focalColorScore });
      total += focalColorScore;
    }
  } else {
    const sameTagCount = board.filter((p) => p.tag === item.tag || p.tag === item.category).length;
    if (sameTagCount > 0) {
      factors.push({ detail: `matches ${sameTagCount} piece${sameTagCount > 1 ? "s" : ""} on your board`, weight: 1.6 });
      total += 1.6;
    }
  }

  const boardAvg = avgColor(board.map((p) => p.color));
  const dBoard = colorDistance(item.color, boardAvg);
  const boardColorScore = Math.max(0, 1.4 - dBoard / 130);
  if (boardColorScore > 0.3) {
    factors.push({ detail: "fits your board's overall palette", weight: boardColorScore });
    total += boardColorScore;
  }

  const avgPrice = board.reduce((s, p) => s + p.price, 0) / board.length;
  const priceDelta = Math.abs(item.price - avgPrice) / Math.max(avgPrice, 1);
  const priceScore = Math.max(0, 1.4 - priceDelta * 1.6);
  if (priceScore > 0.25) {
    factors.push({ detail: `near your board's typical $${Math.round(avgPrice)} spend`, weight: priceScore });
    total += priceScore;
  }

  // "You already like this store" only means something for a real brand. Amazon
  // is a generic marketplace every item currently links through, so counting it
  // would give every card the same meaningless boost — skip it.
  if (item.store && item.store !== "Amazon") {
    const sameStoreCount = board.filter((p) => p.store === item.store).length;
    if (sameStoreCount > 0) {
      factors.push({ detail: `you already like ${item.store}`, weight: 0.7 });
      total += 0.7;
    }
  }

  const onSale = item.was && item.was > item.price;
  if (onSale) {
    factors.push({ detail: `${Math.round((1 - item.price / item.was) * 100)}% off right now`, weight: 0.5 });
    total += 0.5;
  }

  return { total, factors: factors.sort((a, b) => b.weight - a.weight) };
}

// Resolves a free-text colour name (from manual entry or imported real
// product data, e.g. "light birch/black", "cream", "wlsn strp crfl bl/wht")
// to a visual hex swatch. Real retailer colour names rarely match the app's
// 8 curated swatch names, so this checks for common colour words anywhere
// in the string and falls back to a neutral grey rather than guessing wrong.
export function resolveColour(input) {
  if (!input) return "#8A8172";
  if (/^#[0-9A-Fa-f]{6}$/.test(input.trim())) return input.trim();
  const lower = input.toLowerCase();
  const exact = SWATCHES.find((s) => s.name === lower);
  if (exact) return exact.hue;
  for (const [word, hex] of Object.entries(COLOUR_WORD_MAP)) {
    if (lower.includes(word)) return hex;
  }
  return "#8A8172"; // neutral fallback for unrecognized colour text
}

export function normalizeCategory(raw) {
  if (!raw) return "accessories";
  const key = String(raw).trim().toLowerCase();
  if (CATEGORY_ALIASES[key]) return CATEGORY_ALIASES[key];
  for (const [word, cat] of Object.entries(CATEGORY_ALIASES)) {
    if (key.includes(word)) return cat;
  }
  return key; // unknown wording — keep it so it's at least filterable
}

// Scans a product's name and description for climate keywords, scores each
// climate by how many terms match, and returns the strongest signal. Falls
// back to a category-based default when nothing in the text gives a clue,
// so it degrades gracefully instead of leaving items untagged.
export function inferClimate(name, description, category) {
  const text = `${name || ""} ${description || ""}`.toLowerCase();
  const scores = { rain: 0, water: 0, cool: 0, warm: 0 };
  for (const climate of CLIMATE_PRIORITY) {
    for (const term of CLIMATE_KEYWORDS[climate]) {
      if (text.includes(term)) scores[climate] += 1;
    }
  }
  let best = null;
  let bestScore = 0;
  for (const climate of CLIMATE_PRIORITY) {
    if (scores[climate] > bestScore) {
      best = climate;
      bestScore = scores[climate];
    }
  }
  if (best) return best;
  // No keyword hit — fall back to the category's usual climate.
  switch (category) {
    case "tops": return "warm";
    case "knitwear": return "cool";
    case "outerwear": return "cool";
    case "swimwear": return "water";
    default: return "any";
  }
}

// A "popularity" score used when we have no style signal to rank on: favour the
// hand-picked `popular` items, then whatever's discounted hardest. Keeps the
// shop picker from ever showing an empty or arbitrary list.
export function trendScore(item) {
  let s = 0;
  if (item.popular) s += 2;
  if (item.was && item.was > item.price) s += (1 - item.price / item.was); // 0–1 by discount depth
  return s;
}

export function shopMatchesFor(target, pins, catalog = CATALOG) {
  if (!target || !target.category) return [];
  const climate = requiredClimateFor(target);

  // Filter to the same fine-grained kind first (so "Sunglasses" returns
  // sunglasses, not belts). Only widen to the whole category if the kind match
  // comes up empty — e.g. a target with no kind, or a kind we don't stock yet.
  const suits = (c) => pieceSuits(c, climate);
  let candidates =
    target.kind
      ? catalog.filter((c) => c.kind === target.kind && suits(c))
      : [];
  if (candidates.length === 0) {
    candidates = catalog.filter((c) => c.category === target.category && suits(c));
  }
  if (candidates.length === 0) return [];

  const scored = candidates.map((item) => {
    const s = scoreAgainstBoard(item, pins, null);
    // Blend in a small popularity term so that when the style signal is thin
    // (few or no pins, or nothing tonally close) we still surface sensible,
    // on-trend picks instead of a flat or arbitrary order.
    const trend = trendScore(item);
    return { item, ...s, total: s.total + trend * 0.4, factors: s.factors };
  });

  // When there's no real style signal at all, say so honestly: label these as
  // popular picks rather than pretending they matched a taste profile.
  const haveSignal = pins.length > 0 && scored.some((r) => r.total - trendScore(r.item) * 0.4 > 0.3);
  return scored
    .map((r) =>
      haveSignal
        ? r
        : { ...r, factors: [{ detail: r.item.popular ? "a popular pick right now" : "on-trend pick", weight: 1 }] }
    )
    .sort((a, b) => b.total - a.total)
    .slice(0, 4);
}

export function findSimilar(untaggedItem, pins, catalog = CATALOG) {
  const candidates = catalog.filter((c) => c.category === untaggedItem.category);
  if (pins.length === 0) {
    return candidates.slice(0, 3).map((item) => ({ item, factors: [{ detail: "close to the color in the photo", weight: 1 }] }));
  }
  const viewerAvg = avgColor(pins.map((p) => p.color));
  return candidates
    .map((item) => {
      const factors = [];
      let total = 0;
      const dItem = colorDistance(item.color, untaggedItem.color);
      const itemColorScore = Math.max(0, 2.2 - dItem / 100);
      if (itemColorScore > 0.3) { factors.push({ detail: "close to the color in the photo", weight: itemColorScore }); total += itemColorScore; }
      const dViewer = colorDistance(item.color, viewerAvg);
      const viewerColorScore = Math.max(0, 1.6 - dViewer / 120);
      if (viewerColorScore > 0.3) { factors.push({ detail: "fits your mood board palette", weight: viewerColorScore }); total += viewerColorScore; }
      if (item.store && item.store !== "Amazon") {
        const storeCount = pins.filter((p) => p.store === item.store).length;
        if (storeCount > 0) { factors.push({ detail: `you already like ${item.store}`, weight: 0.7 }); total += 0.7; }
      }
      const onSale = item.was > item.price;
      if (onSale) { factors.push({ detail: `${Math.round((1 - item.price / item.was) * 100)}% off`, weight: 0.4 }); total += 0.4; }
      return { item, total, factors: factors.sort((a, b) => b.weight - a.weight) };
    })
    .sort((a, b) => b.total - a.total)
    .slice(0, 3);
}
