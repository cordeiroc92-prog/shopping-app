// Amazon Associates tracking tag. Appended to every Amazon URL (product or
// search) so qualifying purchases earn commission — without this tag, Amazon
// clicks pay nothing. Set once here; never scatter it across the codebase.
export const AMAZON_TAG = "feellikeyou-20";

// Ensure any Amazon URL carries our Associates tag. Non-Amazon URLs pass
// through untouched. Works for both product links and search links.
export function withAmazonTag(url) {
  try {
    const u = new URL(url);
    if (!/(^|\.)amazon\.[a-z.]+$/i.test(u.hostname)) return url;
    u.searchParams.set("tag", AMAZON_TAG);
    return u.toString();
  } catch {
    return url;
  }
}

// linkUrl ends up in an href, so a javascript: URL must never count as a link.
function isWebUrl(url) {
  return typeof url === "string" && /^https?:\/\//i.test(url);
}

// A pasted Amazon link can already carry our tag, if it was copied out of FLY.
// It would then earn, and need a sponsored label. Dropping the tag keeps
// "links you add yourself earn us nothing" true without exceptions.
export function withoutAmazonTag(url) {
  try {
    const u = new URL(url);
    if (!/(^|\.)amazon\.[a-z.]+$/i.test(u.hostname) || !u.searchParams.has("tag")) return url;
    u.searchParams.delete("tag");
    return u.toString();
  } catch {
    return url;
  }
}

// Every product card needs somewhere to click. Live feed products carry a
// tracked affiliate deep link in `sourceUrl` — that's the one that actually
// earns commission, so it always wins. Next, an explicit Amazon product link
// earns once it carries our tag. Failing both, we fall back to a *tagged*
// Amazon search: unlike the old Google Shopping link (which earned nothing),
// this still earns commission on anything bought in that session while keeping
// the card from being a dead end. `tracked` tells the UI whether to present the
// link as a direct product ("View" + rel=sponsored) vs. a search ("Find it").
export function buyLinkFor(item) {
  // Two separate questions, previously conflated into one flag:
  //   `tracked` — does this link earn? True for an affiliate deep link AND for
  //     an Amazon search carrying our Associates tag. This is what drives
  //     rel="sponsored", which belongs on every monetised link, not just deep
  //     ones. A tagged search is a paid link.
  //   `exact`   — does it land on the specific product, or on results? Purely a
  //     UI concern (wording, expectations), never a disclosure one.
  if (item && item.sourceUrl) return { url: item.sourceUrl, tracked: true, exact: true };
  // A product page the user pasted in themselves. It IS the product, so its
  // price is real; but we earn nothing from it, so it must never be marked
  // sponsored. Kept in its own field because `sourceUrl` means "affiliate deep
  // link" everywhere else and would come out tracked.
  if (item && isWebUrl(item.linkUrl)) return { url: item.linkUrl, tracked: false, exact: true };
  if (item && item.amazonUrl) {
    const url = withAmazonTag(item.amazonUrl);
    // withAmazonTag leaves non-Amazon hosts alone, so confirm the tag actually
    // landed rather than assuming it did.
    return { url, tracked: url.includes(`tag=${AMAZON_TAG}`), exact: true };
  }
  // Boutique store names (COS, Toast) aren't on Amazon, so search the generic
  // title/category for relevant results rather than the boutique brand.
  const query = encodeURIComponent(item?.title || item?.category || "");
  const url = withAmazonTag(`https://www.amazon.com/s?k=${query}`);
  return { url, tracked: url.includes(`tag=${AMAZON_TAG}`), exact: false };
}

// A price is only a fact when the link goes to that exact product. For the
// keyword-search fallback the price belongs to no page the user will land on —
// and a struck-through "was" asserts a specific discount that doesn't exist.
// Showing it is a pricing claim we can't stand behind, so anything non-exact
// shows no price at all.
export function hasRealPrice(item) {
  try { return buyLinkFor(item).exact === true; } catch { return false; }
}

// The price as its page stated it. With no stated currency the number stands
// alone: assuming dollars would be inventing half the claim.
export function formatPrice(price, currency) {
  if (typeof price !== "number" || !Number.isFinite(price)) return "";
  if (currency) {
    try { return new Intl.NumberFormat("en-US", { style: "currency", currency }).format(price); } catch {}
  }
  return price.toFixed(2);
}

// "www.cos.com/en/…" → "cos.com". For pages that don't name their site.
export function siteFromUrl(url) {
  try { return new URL(url).hostname.replace(/^www\./, ""); } catch { return ""; }
}
