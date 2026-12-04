/**
 * Network helpers.
 *
 * - `apiJson` / `apiText`: requests to known, trusted metadata APIs (Crossref,
 *   Open Library, NCBI, ...). Plain fetch with a timeout and a polite User-Agent.
 * - `safeFetch`: requests to arbitrary user-supplied URLs, with SSRF protection:
 *   http/https only, ports 80/443 only, no credentials in the URL, every hostname
 *   resolved with node:dns and rejected if *any* address is private / loopback /
 *   link-local / CGNAT / metadata / multicast / reserved (IPv4 and IPv6, including
 *   IPv4-mapped, NAT64 and 6to4 forms). The check runs inside the socket's DNS
 *   lookup hook, so the address we validated is the address we connect to (no
 *   DNS-rebinding window), and it re-runs on every redirect hop.
 */
import http from "node:http";
import https from "node:https";
import dns from "node:dns";
import net from "node:net";
import zlib from "node:zlib";
import type { Readable } from "node:stream";

const USER_AGENT = "BibCitationBot/1.0 (+https://bib.garhyan.com)";
/** Browser-compatible form of the same identity, used when fetching web pages. */
const PAGE_USER_AGENT = "Mozilla/5.0 (compatible; BibCitationBot/1.0; +https://bib.garhyan.com)";

const DEFAULT_TIMEOUT_MS = 6000;
const MAX_BODY_BYTES = 2.5 * 1024 * 1024;
const MAX_REDIRECTS = 5;
/** Media bodies are never parsed (only their headers matter), so read just a little. */
const MAX_MEDIA_BYTES = 64 * 1024;

/* ------------------------------------------------------------------ */
/* Trusted API requests                                                */
/* ------------------------------------------------------------------ */

export type ApiOptions = {
  timeoutMs?: number;
  headers?: Record<string, string>;
  signal?: AbortSignal;
};

export type ApiResult<T> = { ok: boolean; status: number; data?: T; url?: string };

async function apiRequest(url: string, opts: ApiOptions = {}): Promise<Response | null> {
  const signals = [AbortSignal.timeout(opts.timeoutMs ?? DEFAULT_TIMEOUT_MS)];
  if (opts.signal) signals.push(opts.signal);
  try {
    return await fetch(url, {
      headers: { "User-Agent": USER_AGENT, Accept: "application/json", ...opts.headers },
      redirect: "follow",
      signal: AbortSignal.any(signals),
      cache: "no-store",
    });
  } catch {
    return null;
  }
}

/** GET a trusted API and parse the body; non-2xx, network and parse failures give ok: false. Never throws. */
async function apiGet<T>(url: string, opts: ApiOptions, parse: (text: string) => T): Promise<ApiResult<T>> {
  const res = await apiRequest(url, opts);
  if (!res) return { ok: false, status: 0 };
  if (!res.ok) {
    res.body?.cancel().catch(() => {});
    return { ok: false, status: res.status, url: res.url };
  }
  try {
    return { ok: true, status: res.status, data: parse(await res.text()), url: res.url };
  } catch {
    return { ok: false, status: res.status, url: res.url };
  }
}

/** GET JSON from a trusted API. Never throws. */
export function apiJson<T = unknown>(url: string, opts: ApiOptions = {}): Promise<ApiResult<T>> {
  return apiGet(url, opts, (text) => JSON.parse(text) as T);
}

/** GET text from a trusted API. Never throws. */
export function apiText(url: string, opts: ApiOptions = {}): Promise<ApiResult<string>> {
  return apiGet(url, opts, (text) => text);
}

/* ------------------------------------------------------------------ */
/* IP classification                                                   */
/* ------------------------------------------------------------------ */

function v4ToInt(ip: string): number | undefined {
  const parts = ip.split(".");
  if (parts.length !== 4) return undefined;
  let n = 0;
  for (const p of parts) {
    if (!/^\d{1,3}$/.test(p)) return undefined;
    const v = Number(p);
    if (v > 255) return undefined;
    n = n * 256 + v;
  }
  return n;
}

/** Blocked IPv4 ranges as [first, end) integer pairs. */
const V4_BLOCKS: [number, number][] = ([
  ["0.0.0.0", 8], // "this" network
  ["10.0.0.0", 8], // private
  ["100.64.0.0", 10], // CGNAT
  ["127.0.0.0", 8], // loopback
  ["169.254.0.0", 16], // link-local, cloud metadata
  ["172.16.0.0", 12], // private
  ["192.0.0.0", 24], // IETF protocol assignments
  ["192.0.2.0", 24], // TEST-NET-1
  ["192.88.99.0", 24], // 6to4 relay anycast
  ["192.168.0.0", 16], // private
  ["198.18.0.0", 15], // benchmarking
  ["198.51.100.0", 24], // TEST-NET-2
  ["203.0.113.0", 24], // TEST-NET-3
  ["224.0.0.0", 4], // multicast
  ["240.0.0.0", 4], // reserved + broadcast
] as [string, number][]).map(([base, bits]) => {
  const start = v4ToInt(base)!;
  return [start, start + 2 ** (32 - bits)];
});

function isBlockedV4(ip: string): boolean {
  const n = v4ToInt(ip);
  if (n === undefined) return true;
  return V4_BLOCKS.some(([start, end]) => n >= start && n < end);
}

/** Expand an IPv6 address to 8 16-bit groups (handles "::" and a dotted IPv4 tail). */
function expandV6(ip: string): number[] | undefined {
  let s = ip.toLowerCase();
  const zone = s.indexOf("%");
  if (zone >= 0) s = s.slice(0, zone);
  const lastColon = s.lastIndexOf(":");
  const maybeV4 = s.slice(lastColon + 1);
  if (maybeV4.includes(".")) {
    const n = v4ToInt(maybeV4);
    if (n === undefined) return undefined;
    s = s.slice(0, lastColon + 1) + Math.floor(n / 65536).toString(16) + ":" + (n % 65536).toString(16);
  }
  const halves = s.split("::");
  if (halves.length > 2) return undefined;
  const parse = (h: string) => (h === "" ? [] : h.split(":").map((g) => (/^[0-9a-f]{1,4}$/.test(g) ? parseInt(g, 16) : NaN)));
  const head = parse(halves[0]);
  const rest = halves.length === 2 ? parse(halves[1]) : [];
  let groups: number[];
  if (halves.length === 2) {
    const fill = 8 - head.length - rest.length;
    if (fill < 0) return undefined;
    groups = [...head, ...new Array(fill).fill(0), ...rest];
  } else {
    groups = head;
  }
  if (groups.length !== 8 || groups.some((g) => Number.isNaN(g))) return undefined;
  return groups;
}

function v4FromGroups(hi: number, lo: number): string {
  return [hi >> 8, hi & 255, lo >> 8, lo & 255].join(".");
}

function isBlockedV6(ip: string): boolean {
  const g = expandV6(ip);
  if (!g) return true;
  const allZeroUpTo = (k: number) => g.slice(0, k).every((x) => x === 0);
  // :: and ::1
  if (allZeroUpTo(7) && (g[7] === 0 || g[7] === 1)) return true;
  // IPv4-mapped ::ffff:a.b.c.d and IPv4-compatible ::a.b.c.d
  if (allZeroUpTo(5) && g[5] === 0xffff) return isBlockedV4(v4FromGroups(g[6], g[7]));
  if (allZeroUpTo(6)) return isBlockedV4(v4FromGroups(g[6], g[7]));
  // IPv4-translated ::ffff:0:a.b.c.d
  if (allZeroUpTo(4) && g[4] === 0xffff && g[5] === 0) return isBlockedV4(v4FromGroups(g[6], g[7]));
  // NAT64 64:ff9b::/96 and 64:ff9b:1::/48
  if (g[0] === 0x64 && g[1] === 0xff9b) {
    if (g[2] === 0 && g[3] === 0 && g[4] === 0 && g[5] === 0) return isBlockedV4(v4FromGroups(g[6], g[7]));
    return true;
  }
  // 6to4 2002::/16 embeds an IPv4 address in groups 1-2
  if (g[0] === 0x2002) return isBlockedV4(v4FromGroups(g[1], g[2]));
  if (g[0] === 0x2001 && g[1] === 0) return true; // Teredo
  if (g[0] === 0x2001 && g[1] === 0xdb8) return true; // documentation
  if (g[0] === 0x0100 && g[1] === 0 && g[2] === 0 && g[3] === 0) return true; // discard
  if ((g[0] & 0xfe00) === 0xfc00) return true; // unique local fc00::/7
  if ((g[0] & 0xffc0) === 0xfe80) return true; // link-local fe80::/10
  if ((g[0] & 0xffc0) === 0xfec0) return true; // site-local (deprecated)
  if ((g[0] & 0xff00) === 0xff00) return true; // multicast
  // Only global unicast (2000::/3) is allowed.
  if ((g[0] & 0xe000) !== 0x2000) return true;
  return false;
}

/** True if this IP literal must not be fetched. Unparseable input counts as blocked. */
export function isBlockedIp(ip: string): boolean {
  const s = ip.replace(/^\[|\]$/g, "");
  const fam = net.isIP(s);
  if (fam === 4) return isBlockedV4(s);
  if (fam === 6) return isBlockedV6(s);
  return true;
}

/* ------------------------------------------------------------------ */
/* URL validation                                                      */
/* ------------------------------------------------------------------ */

export class SafeFetchError extends Error {
  constructor(
    public code: "invalid_url" | "blocked" | "timeout" | "network" | "too_many_redirects" | "too_large",
    message: string,
  ) {
    super(message);
    this.name = "SafeFetchError";
  }
}

const BLOCKED_HOST_SUFFIXES = [".localhost", ".local", ".internal", ".intranet", ".lan", ".home.arpa", ".corp"];
const BLOCKED_HOSTS = new Set(["localhost", "metadata", "metadata.google.internal", "instance-data", "kubernetes", "kubernetes.default"]);

export type SafeFetchTestOverrides = {
  /** Extra ports to allow (tests only). */
  allowPorts?: number[];
  /** IPs to allow despite being private (tests only). */
  allowIps?: string[];
};

/** Parse and validate a user URL. Throws SafeFetchError on anything unsafe. */
export function validateUrl(input: string, t?: SafeFetchTestOverrides): URL {
  let u: URL;
  try {
    u = new URL(input);
  } catch {
    throw new SafeFetchError("invalid_url", "That doesn't look like a valid URL.");
  }
  if (u.protocol !== "http:" && u.protocol !== "https:") throw new SafeFetchError("blocked", "Only http and https links can be cited.");
  if (u.username || u.password) throw new SafeFetchError("blocked", "Links with credentials can't be fetched.");
  const port = u.port ? Number(u.port) : u.protocol === "https:" ? 443 : 80;
  if (port !== 80 && port !== 443 && !t?.allowPorts?.includes(port)) throw new SafeFetchError("blocked", "Only standard web ports (80/443) can be fetched.");
  const host = u.hostname.toLowerCase().replace(/\.$/, "");
  if (!host) throw new SafeFetchError("invalid_url", "That URL has no host.");
  const bare = host.replace(/^\[|\]$/g, "");
  if (net.isIP(bare)) {
    if (isBlockedIp(bare) && !t?.allowIps?.includes(bare)) throw new SafeFetchError("blocked", "That address is on a private network.");
  } else {
    if (BLOCKED_HOSTS.has(host) || BLOCKED_HOST_SUFFIXES.some((s) => host.endsWith(s))) throw new SafeFetchError("blocked", "That host is on a private network.");
    if (!host.includes(".")) throw new SafeFetchError("blocked", "That host is not a public domain.");
  }
  return u;
}

type LookupCb = (err: NodeJS.ErrnoException | null, address: string | dns.LookupAddress[], family?: number) => void;

function makeSafeLookup(t?: SafeFetchTestOverrides) {
  return (hostname: string, options: dns.LookupOptions, cb: LookupCb) => {
    dns.lookup(hostname, { all: true, verbatim: true }, (err, addresses) => {
      if (err) return cb(err, "", 4);
      const list = (addresses as dns.LookupAddress[]).filter(Boolean);
      if (!list.length) return cb(Object.assign(new Error("ENOTFOUND"), { code: "ENOTFOUND" }), "", 4);
      const bad = list.find((a) => isBlockedIp(a.address) && !t?.allowIps?.includes(a.address));
      if (bad) {
        const e = Object.assign(new Error(`Blocked private address ${bad.address}`), { code: "EBLOCKED" });
        return cb(e, "", 4);
      }
      const wanted = options?.family === 4 || options?.family === 6 ? list.filter((a) => a.family === options.family) : list;
      const pick = wanted.length ? wanted : list;
      if (options?.all) return cb(null, pick);
      cb(null, pick[0].address, pick[0].family);
    });
  };
}

/* ------------------------------------------------------------------ */
/* safeFetch                                                           */
/* ------------------------------------------------------------------ */

export type SafeResponse = {
  /** Final URL after redirects. */
  url: string;
  status: number;
  headers: Record<string, string>;
  contentType: string;
  body: Buffer;
  truncated: boolean;
  redirects: string[];
};

export type SafeFetchOptions = {
  timeoutMs?: number;
  maxBytes?: number;
  maxRedirects?: number;
  headers?: Record<string, string>;
  test?: SafeFetchTestOverrides;
};

const BROWSER_HEADERS: Record<string, string> = {
  "User-Agent": PAGE_USER_AGENT,
  Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,application/pdf;q=0.8,*/*;q=0.7",
  "Accept-Language": "en-US,en;q=0.9",
  "Accept-Encoding": "gzip, deflate, br",
  "Cache-Control": "no-cache",
  "Upgrade-Insecure-Requests": "1",
};

type Hop = { status: number; headers: http.IncomingHttpHeaders; stream: http.IncomingMessage };

function requestOnce(u: URL, headers: Record<string, string>, signal: AbortSignal, t?: SafeFetchTestOverrides): Promise<Hop> {
  return new Promise((resolve, reject) => {
    const mod = u.protocol === "https:" ? https : http;
    const req = mod.request(
      u,
      {
        method: "GET",
        headers,
        lookup: makeSafeLookup(t) as unknown as typeof dns.lookup,
        signal,
        // Never reuse a pooled socket that might have been opened to a different address.
        agent: false,
      },
      (res) => {
        resolve({ status: res.statusCode ?? 0, headers: res.headers, stream: res });
      },
    );
    req.on("error", (err: NodeJS.ErrnoException) => {
      if (err.code === "EBLOCKED") reject(new SafeFetchError("blocked", "That link points to a private network address."));
      else if (err.name === "AbortError" || err.code === "ABORT_ERR") reject(new SafeFetchError("timeout", "The page took too long to respond."));
      else reject(new SafeFetchError("network", err.code === "ENOTFOUND" ? "That website couldn't be found." : `Couldn't connect to that website (${err.code ?? err.message}).`));
    });
    req.end();
  });
}

function decodeStream(hop: Hop): Readable {
  const enc = String(hop.headers["content-encoding"] ?? "").toLowerCase().trim();
  const opts = { finishFlush: zlib.constants.Z_SYNC_FLUSH };
  if (enc === "gzip" || enc === "x-gzip") return hop.stream.pipe(zlib.createGunzip(opts));
  if (enc === "deflate") return hop.stream.pipe(zlib.createInflate(opts));
  if (enc === "br") return hop.stream.pipe(zlib.createBrotliDecompress({ finishFlush: zlib.constants.BROTLI_OPERATION_FLUSH }));
  return hop.stream;
}

function readCapped(stream: Readable, maxBytes: number, signal: AbortSignal): Promise<{ body: Buffer; truncated: boolean }> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let size = 0;
    let done = false;
    const finish = (truncated: boolean) => {
      if (done) return;
      done = true;
      signal.removeEventListener("abort", onAbort);
      resolve({ body: Buffer.concat(chunks), truncated });
    };
    const onAbort = () => {
      // Return whatever we have so far; a partial <head> is still useful.
      if (size > 0) finish(true);
      else if (!done) {
        done = true;
        reject(new SafeFetchError("timeout", "The page took too long to respond."));
      }
      stream.destroy();
    };
    signal.addEventListener("abort", onAbort);
    stream.on("data", (c: Buffer) => {
      if (done) return;
      const room = maxBytes - size;
      if (c.length >= room) {
        chunks.push(c.subarray(0, room));
        size += room;
        finish(true);
        stream.destroy();
        return;
      }
      chunks.push(c);
      size += c.length;
    });
    stream.on("end", () => finish(false));
    stream.on("error", (e) => {
      if (size > 0) finish(true);
      else if (!done) {
        done = true;
        signal.removeEventListener("abort", onAbort);
        reject(new SafeFetchError("network", `Error reading the page (${(e as Error).message}).`));
      }
    });
  });
}

function flattenHeaders(h: http.IncomingHttpHeaders): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(h)) if (v !== undefined) out[k.toLowerCase()] = Array.isArray(v) ? v.join(", ") : String(v);
  return out;
}

/**
 * Fetch an untrusted URL safely. Throws SafeFetchError for unsafe/invalid URLs,
 * timeouts and network failures. Non-2xx responses are returned (not thrown) so
 * callers can detect 403/429 bot walls.
 */
export async function safeFetch(input: string, opts: SafeFetchOptions = {}): Promise<SafeResponse> {
  const timeoutMs = opts.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const maxBytes = opts.maxBytes ?? MAX_BODY_BYTES;
  const maxRedirects = opts.maxRedirects ?? MAX_REDIRECTS;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const cookies = new Map<string, string>();
  const redirects: string[] = [];
  try {
    let current = validateUrl(input, opts.test);
    for (let hop = 0; ; hop++) {
      const headers: Record<string, string> = { ...BROWSER_HEADERS, ...opts.headers };
      if (cookies.size) headers.Cookie = [...cookies].map(([k, v]) => `${k}=${v}`).join("; ");
      const res = await requestOnce(current, headers, controller.signal, opts.test);
      const setCookie = res.headers["set-cookie"];
      if (setCookie) {
        for (const c of setCookie) {
          const m = c.match(/^\s*([^=;\s]+)=([^;]*)/);
          if (m && cookies.size < 30) cookies.set(m[1], m[2]);
        }
      }
      const loc = res.headers.location;
      if (res.status >= 300 && res.status < 400 && loc) {
        res.stream.resume();
        res.stream.destroy();
        if (hop >= maxRedirects) throw new SafeFetchError("too_many_redirects", "That link redirects too many times.");
        let next: URL;
        try {
          next = new URL(loc, current);
        } catch {
          throw new SafeFetchError("invalid_url", "That link redirects to an invalid address.");
        }
        current = validateUrl(next.href, opts.test);
        redirects.push(current.href);
        continue;
      }
      const flat = flattenHeaders(res.headers);
      const contentType = (flat["content-type"] ?? "").toLowerCase();
      const cap = /^(image|audio|video|font)\//.test(contentType) ? Math.min(maxBytes, MAX_MEDIA_BYTES) : maxBytes;
      const { body, truncated } = await readCapped(decodeStream(res), cap, controller.signal);
      return {
        url: current.href,
        status: res.status,
        headers: flat,
        contentType,
        body,
        truncated,
        redirects,
      };
    }
  } catch (e) {
    if (e instanceof SafeFetchError) throw e;
    if (controller.signal.aborted) throw new SafeFetchError("timeout", "The page took too long to respond.");
    throw new SafeFetchError("network", `Couldn't load that page (${(e as Error).message}).`);
  } finally {
    clearTimeout(timer);
  }
}

/** Decode a response body to text using the declared or sniffed charset. */
export function decodeBody(body: Buffer, contentType: string): string {
  let charset = contentType.match(/charset=["']?([\w-]+)/i)?.[1];
  if (!charset) {
    const head = body.subarray(0, 4096).toString("latin1");
    charset = head.match(/<meta[^>]+charset=["']?([\w-]+)/i)?.[1];
  }
  charset = (charset ?? "utf-8").toLowerCase();
  if (charset === "utf8") charset = "utf-8";
  try {
    return new TextDecoder(charset, { fatal: false }).decode(body);
  } catch {
    return new TextDecoder("utf-8").decode(body);
  }
}
