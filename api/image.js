/**
 * GET /api/image?url=…  →  the image itself
 *
 * Serves retailers' photos for pieces added by link, so they load reliably and
 * the visitor's browser never contacts the retailer. Any host is accepted;
 * fetching goes through _fetch.js, which holds the SSRF protection.
 *
 * The bytes come from strangers but are served from OUR domain, so the type we
 * send is decided by looking at the bytes, never by what the other server says.
 * SVG is refused on purpose: it can contain scripts, which would run as us.
 */

import { guardedFetch, serveUrl, FetchError } from "./_fetch.js";

// Vercel caps a function's response at 4.5MB.
const MAX_BYTES = 4 * 1024 * 1024;
const NOT_A_PHOTO = ["not_image", "That link isn't a photo."];

export function imageType(b) {
  const ascii = (from, to) => b.toString("latin1", from, to);
  if (b.length < 12) return null;
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "image/jpeg";
  if (ascii(0, 8) === "\x89PNG\r\n\x1a\n") return "image/png";
  if (ascii(0, 4) === "RIFF" && ascii(8, 12) === "WEBP") return "image/webp";
  if (/^GIF8[79]a$/.test(ascii(0, 6))) return "image/gif";
  if (ascii(4, 8) === "ftyp" && /^avi[fs]$/.test(ascii(8, 12))) return "image/avif";
  return null;
}

export async function fetchImage(raw, opts = {}) {
  const { body } = await guardedFetch(raw, {
    accept: "image/avif,image/webp,image/jpeg,image/png,image/gif",
    // Some image hosts label everything a generic download. imageType() decides.
    typeOk: (t) => t.startsWith("image/") || t === "application/octet-stream" || t === "binary/octet-stream",
    typeError: NOT_A_PHOTO,
    maxBytes: MAX_BYTES, onLimit: "reject", timeoutMs: 8000, ...opts,
  });
  const type = imageType(body);
  if (!type) throw new FetchError(415, ...NOT_A_PHOTO);
  return { body, type };
}

export default function handler(req, res) {
  return serveUrl(req, res, async (target) => {
    // For FLY's own pages, not free image hosting for other sites. Browsers
    // send this header themselves; the resource policy below does the same job
    // for copies served straight from the CDN cache.
    if (req.headers?.["sec-fetch-site"] === "cross-site") throw new FetchError(403, "blocked", "Not available here.");
    const { body, type } = await fetchImage(target);
    res.statusCode = 200;
    res.setHeader("content-type", type);
    res.setHeader("content-length", body.length);
    res.setHeader("x-content-type-options", "nosniff");
    res.setHeader("content-security-policy", "default-src 'none'; sandbox");
    res.setHeader("cross-origin-resource-policy", "same-origin");
    // A week in the browser, a month at the CDN, so a closet doesn't re-run
    // this function for every photo on every visit. Errors are never cached.
    res.setHeader("cache-control", "public, max-age=604800, s-maxage=2592000");
    res.end(body);
  });
}
