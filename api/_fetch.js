/**
 * The one way this project fetches a URL it didn't choose. Used by unfurl.js
 * (product pages) and image.js (their photos). The leading underscore keeps
 * Vercel from serving this file as an endpoint.
 *
 * SECURITY: these are URLs chosen by strangers, fetched from inside our
 * hosting network. Every hop is checked in two places:
 *   - assertAllowedUrl(): scheme, port, credentials, and literal IP addresses
 *     (Node skips DNS lookup for those, so the lookup guard never sees them)
 *   - guardedLookup(): runs as the socket's own DNS lookup, so the address
 *     that was checked IS the address connected to. Resolving first and then
 *     calling fetch() would resolve twice, and a hostile DNS server can answer
 *     differently the second time.
 * Don't replace this with fetch().
 */

import http from "node:http";
import https from "node:https";
import dns from "node:dns";
import net from "node:net";
import zlib from "node:zlib";

const MAX_REDIRECTS = 3;
const MAX_URL_LENGTH = 2048;

export class FetchError extends Error {
  constructor(status, code, message) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

/* --------------------------------------------------------- address policy */

const blocked4 = new net.BlockList();
for (const [addr, bits] of [
  ["0.0.0.0", 8],       // "this network" — 0.0.0.0 reaches localhost on Linux
  ["10.0.0.0", 8],
  ["100.64.0.0", 10],   // carrier-grade NAT, used inside cloud networks
  ["127.0.0.0", 8],
  ["169.254.0.0", 16],  // link-local, including cloud metadata
  ["172.16.0.0", 12],
  ["192.0.0.0", 24],
  ["192.0.2.0", 24],
  ["192.168.0.0", 16],
  ["198.18.0.0", 15],
  ["198.51.100.0", 24],
  ["203.0.113.0", 24],
  ["224.0.0.0", 4],     // multicast
  ["240.0.0.0", 4],     // reserved, broadcast
]) blocked4.addSubnet(addr, bits, "ipv4");

// IPv6 is an allowlist: only global unicast is public. That excludes ::1,
// fc00::/7, fe80::/10, multicast, and the IPv4-mapped and NAT64 forms that
// would otherwise smuggle a private IPv4 address past the list above.
const global6 = new net.BlockList();
global6.addSubnet("2000::", 3, "ipv6");
const blocked6 = new net.BlockList();
blocked6.addSubnet("2001::", 23, "ipv6");    // Teredo and other special use
blocked6.addSubnet("2001:db8::", 32, "ipv6"); // documentation
blocked6.addSubnet("2002::", 16, "ipv6");    // 6to4, embeds an IPv4 address

export function isPublicAddress(address) {
  const family = net.isIP(address);
  if (family === 4) return !blocked4.check(address, "ipv4");
  if (family === 6) return global6.check(address, "ipv6") && !blocked6.check(address, "ipv6");
  return false;
}

// The handlers always use this. It is a parameter only so the checks can run
// the real fetch path against a server on localhost.
const PUBLIC_WEB = {
  addressOk: isPublicAddress,
  portOk: (port) => port === "", // URL drops the default port for the scheme
};

const refuse = () => new FetchError(400, "blocked", "That address can't be used.");

export function assertAllowedUrl(raw, base, policy = PUBLIC_WEB) {
  let u;
  try { u = new URL(raw, base); } catch { throw new FetchError(400, "bad_url", "That doesn't look like a link."); }
  if (u.protocol !== "https:" && u.protocol !== "http:") {
    throw new FetchError(400, "bad_url", "Only http and https links work.");
  }
  if (u.username || u.password || !policy.portOk(u.port)) throw refuse();
  const host = u.hostname.replace(/^\[|\]$/g, "");
  if (net.isIP(host) && !policy.addressOk(host)) throw refuse();
  return u;
}

function guardedLookup(policy) {
  return (hostname, options, cb) => {
    dns.lookup(hostname, { family: options.family || 0, all: true }, (err, addresses) => {
      if (err) return cb(new FetchError(502, "no_site", "Couldn't find that site. Check the link and try again."));
      // One private answer among public ones is an attack, not a typo.
      if (addresses.length === 0 || !addresses.every((a) => policy.addressOk(a.address))) return cb(refuse());
      if (options.all) return cb(null, addresses);
      cb(null, addresses[0].address, addresses[0].family);
    });
  };
}

/* ------------------------------------------------------------------ fetch */

const DECODERS = {
  gzip: zlib.createGunzip, "x-gzip": zlib.createGunzip,
  deflate: zlib.createInflate, br: zlib.createBrotliDecompress,
};

function requestOnce(u, { policy, signal, accept, typeOk, typeError, maxBytes, onLimit }) {
  return new Promise((resolve, reject) => {
    const req = (u.protocol === "https:" ? https : http).request(u, {
      method: "GET",
      agent: false, // never reuse a socket that a different check approved
      lookup: guardedLookup(policy),
      signal,
      headers: {
        "user-agent": "Mozilla/5.0 (compatible; LinkPreview/1.0)",
        accept,
        "accept-language": "en",
        "accept-encoding": "gzip, br",
      },
    });
    req.on("error", reject);
    req.on("response", (res) => {
      const { statusCode: status, headers } = res;
      if (status >= 300 && status < 400 && headers.location) {
        res.destroy();
        return resolve({ redirect: headers.location });
      }
      if (status < 200 || status >= 300) {
        res.destroy();
        if (status === 404 || status === 410) return reject(new FetchError(502, "gone", "Couldn't open that page. The link may be wrong, or the site may be turning us away."));
        return reject(new FetchError(502, "refused", "That site wouldn't let us read it."));
      }
      const type = String(headers["content-type"] || "");
      if (!typeOk(type.split(";")[0].trim().toLowerCase())) {
        res.destroy();
        return reject(new FetchError(415, ...typeError));
      }

      const makeDecoder = DECODERS[String(headers["content-encoding"] || "").trim().toLowerCase()];
      const body = makeDecoder ? res.pipe(makeDecoder()) : res;
      const chunks = [];
      let size = 0;
      let done = false;
      const finish = () => {
        if (done) return;
        done = true;
        res.destroy();
        resolve({ body: Buffer.concat(chunks), type });
      };
      const fail = (err) => { if (!done) { done = true; res.destroy(); reject(err); } };
      // Counted AFTER decompression, so a small gzip bomb can't expand past
      // the limit.
      body.on("data", (chunk) => {
        if (done) return;
        const room = maxBytes - size;
        if (chunk.length > room && onLimit === "reject") return fail(new FetchError(413, "too_big", "That file is too big."));
        chunks.push(chunk.length > room ? chunk.subarray(0, room) : chunk);
        size += chunk.length;
        if (size >= maxBytes && onLimit === "truncate") finish();
      });
      body.on("end", finish);
      body.on("error", fail);
      res.on("error", fail);
      res.on("aborted", () => fail(new FetchError(502, "unreachable", "Couldn't reach that site.")));
    });
    req.end();
  });
}

/**
 * Fetches a stranger's URL safely. Returns { body, type, url } or throws a
 * FetchError. `timeoutMs` covers the whole request, redirects included.
 *   typeOk(mime)  whether that content type is wanted at all
 *   typeError     [code, message] for when it isn't
 *   onLimit       "truncate" keeps the first maxBytes, "reject" fails
 */
export async function guardedFetch(raw, { accept, typeOk, typeError, maxBytes, onLimit, timeoutMs, policy = PUBLIC_WEB }) {
  const abort = new AbortController();
  let timer;
  // Raced, not just aborted: a hung DNS lookup doesn't respond to the signal.
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => {
      reject(new FetchError(504, "timeout", "That site took too long to answer."));
      abort.abort();
    }, timeoutMs);
  });
  const run = async () => {
    let u = assertAllowedUrl(raw, undefined, policy);
    for (let hop = 0; ; hop++) {
      const r = await requestOnce(u, { policy, signal: abort.signal, accept, typeOk, typeError, maxBytes, onLimit });
      if (!r.redirect) return { body: r.body, type: r.type, url: u.href };
      if (hop >= MAX_REDIRECTS) throw new FetchError(502, "redirects", "That link redirects too many times.");
      u = assertAllowedUrl(r.redirect, u, policy);
    }
  };
  try {
    return await Promise.race([run(), timeout]);
  } catch (err) {
    if (err instanceof FetchError) throw err;
    throw new FetchError(502, "unreachable", "Couldn't reach that site.");
  } finally {
    clearTimeout(timer);
  }
}

/* -------------------------------------------------------- shared handler */

// Plain Node req/res, so Vercel and the Vite dev server can both run it.
export function sendJson(res, status, body) {
  res.statusCode = status;
  res.setHeader("content-type", "application/json; charset=utf-8");
  res.setHeader("cache-control", "no-store");
  res.end(JSON.stringify(body));
}

// GET ?url=… → run(url, res), with every failure turned into a JSON error.
export async function serveUrl(req, res, run) {
  if (req.method !== "GET") {
    res.setHeader("allow", "GET");
    return sendJson(res, 405, { error: "method", message: "GET only." });
  }
  try {
    const target = new URL(req.url, "http://localhost").searchParams.get("url")?.trim();
    if (!target || target.length > MAX_URL_LENGTH) throw new FetchError(400, "bad_url", "Paste a product link.");
    await run(target);
  } catch (err) {
    if (err instanceof FetchError) return sendJson(res, err.status, { error: err.code, message: err.message });
    console.error("[api]", err);
    sendJson(res, 500, { error: "failed", message: "Couldn't read that." });
  }
}
