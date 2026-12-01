/**
 * Bounded, SSRF-hardened HTTP for agent/source fetches.
 *
 * SECURITY MODEL / RESIDUAL RISK
 * ------------------------------
 * `isSafeUrl` is a synchronous, DNS-free check of the URL literal. It blocks
 * loopback/private/link-local/unique-local/CGNAT/metadata targets, including
 * the alternate IPv4 encodings (decimal/octal/hex) that WHATWG URL normalizes
 * before we see them, and IPv4-mapped IPv6.
 *
 * It cannot detect a PUBLIC hostname that resolves to a PRIVATE address
 * (e.g. `attacker.test` -> 127.0.0.1), nor DNS rebinding where the answer
 * changes between validation and connect. We deliberately do not perform a
 * live DNS lookup by default because (a) tests must stay offline and (b) a
 * separate lookup without pinning the resolved IP is still TOCTOU-racy.
 * Callers that need stronger guarantees can pass `resolveHost` (an injectable
 * resolver); every returned address is then checked with the same IP rules.
 */

/** Maximum redirect hops we are willing to follow. */
const MAX_REDIRECTS = 3;

export type HostResolver = (
  hostname: string,
) => Promise<string[]> | string[];

export type HttpOptions = RequestInit & {
  maxBytes?: number;
  validateUrl?: boolean;
  /** Opt-in DNS validation hook. Default path performs no DNS lookup. */
  resolveHost?: HostResolver;
};

// Hostnames that are known cloud-metadata / local-only endpoints.
const BLOCKED_HOSTNAMES = new Set<string>([
  "localhost",
  "metadata.google.internal",
  "metadata.goog",
  "instance-data",
  "instance-data.ec2.internal",
  "host.docker.internal",
  "gateway.docker.internal",
  "kubernetes.default",
  "kubernetes.default.svc",
]);

function stripBrackets(host: string): string {
  return host.startsWith("[") && host.endsWith("]")
    ? host.slice(1, -1)
    : host;
}

/** Lowercase, drop IPv6 brackets and the optional FQDN root dot. */
function normalizeHost(host: string): string {
  return stripBrackets(host.trim().toLowerCase()).replace(/\.+$/, "");
}

function parseIpv4Literal(host: string): number[] | null {
  const parts = host.split(".");
  if (parts.length !== 4) return null;
  if (parts.some((p) => !/^\d{1,3}$/.test(p))) return null;
  const nums = parts.map((p) => Number(p));
  if (nums.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) {
    return null;
  }
  return nums;
}

function isUnsafeIpv4(parts: number[]): boolean {
  const [a, b, c] = parts;
  if ([a, b, c, parts[3]].some((n) => !Number.isInteger(n) || n < 0 || n > 255)) {
    return true;
  }
  // 0.0.0.0/8 (unspecified + "this network")
  if (a === 0) return true;
  // 10.0.0.0/8
  if (a === 10) return true;
  // 100.64.0.0/10 CGNAT
  if (a === 100 && b >= 64 && b <= 127) return true;
  // 127.0.0.0/8 loopback
  if (a === 127) return true;
  // 169.254.0.0/16 link-local (includes 169.254.169.254 metadata)
  if (a === 169 && b === 254) return true;
  // 172.16.0.0/12 private
  if (a === 172 && b >= 16 && b <= 31) return true;
  // 192.0.0.0/24 IETF protocol assignments, 192.0.2.0/24 documentation
  if (a === 192 && b === 0 && (c === 0 || c === 2)) return true;
  // 192.88.99.0/24 6to4 relay anycast (reserved)
  if (a === 192 && b === 88 && c === 99) return true;
  // 192.168.0.0/16 private
  if (a === 192 && b === 168) return true;
  // 198.18.0.0/15 benchmarking
  if (a === 198 && (b === 18 || b === 19)) return true;
  // 198.51.100.0/24 documentation
  if (a === 198 && b === 51 && c === 100) return true;
  // 203.0.113.0/24 documentation
  if (a === 203 && b === 0 && c === 113) return true;
  // 224.0.0.0/4 multicast, 240.0.0.0/4 reserved + broadcast
  if (a >= 224) return true;
  return false;
}

/**
 * Parses an IPv6 literal into 8 hextets (16 bytes). The WHATWG URL parser has
 * already compressed/lowercased the literal by the time we see it, but we still
 * support an embedded dotted-quad tail for resolver output.
 */
function parseIpv6(host: string): number[] | null {
  if (!host.includes(":")) return null;

  const halves = host.split("::");
  if (halves.length > 2) return null;

  const expand = (tokens: string[]): string[] | null => {
    if (tokens.length === 0) return tokens;
    const last = tokens[tokens.length - 1];
    if (!last.includes(".")) return tokens;
    const v4 = parseIpv4Literal(last);
    if (!v4) return null;
    const hi = ((v4[0] << 8) | v4[1]).toString(16);
    const lo = ((v4[2] << 8) | v4[3]).toString(16);
    return [...tokens.slice(0, -1), hi, lo];
  };

  let head = halves[0] ? halves[0].split(":") : [];
  let tail = halves.length === 2 && halves[1] ? halves[1].split(":") : [];

  const headExpanded = expand(head);
  const tailExpanded = expand(tail);
  if (!headExpanded || !tailExpanded) return null;
  head = headExpanded;
  tail = tailExpanded;

  const total = head.length + tail.length;
  if (halves.length === 2) {
    if (total >= 8) return null;
  } else if (total !== 8) {
    return null;
  }

  const hextets: string[] = [
    ...head,
    ...new Array<string>(8 - total).fill("0"),
    ...tail,
  ];
  if (hextets.length !== 8) return null;

  const bytes: number[] = [];
  for (const hextet of hextets) {
    if (!/^[0-9a-f]{1,4}$/.test(hextet)) return null;
    const value = parseInt(hextet, 16);
    bytes.push((value >> 8) & 0xff, value & 0xff);
  }
  return bytes;
}

function isUnsafeIpv6(bytes: number[]): boolean {
  if (bytes.length !== 16) return true;

  // :: unspecified
  if (bytes.every((b) => b === 0)) return true;

  // ::1 loopback
  if (bytes.slice(0, 15).every((b) => b === 0) && bytes[15] === 1) {
    return true;
  }

  // ::ffff:a.b.c.d IPv4-mapped
  if (
    bytes.slice(0, 10).every((b) => b === 0) &&
    bytes[10] === 0xff &&
    bytes[11] === 0xff
  ) {
    return isUnsafeIpv4([bytes[12], bytes[13], bytes[14], bytes[15]]);
  }

  // ::a.b.c.d IPv4-compatible (deprecated) — evaluate the embedded IPv4.
  if (bytes.slice(0, 12).every((b) => b === 0)) {
    return isUnsafeIpv4([bytes[12], bytes[13], bytes[14], bytes[15]]);
  }

  // fc00::/7 unique local
  if ((bytes[0] & 0xfe) === 0xfc) return true;

  // fe80::/10 link-local
  if (bytes[0] === 0xfe && (bytes[1] & 0xc0) === 0x80) return true;

  // ff00::/8 multicast
  if (bytes[0] === 0xff) return true;

  return false;
}

/** Returns true/false for an IP literal, or null when the string is not an IP. */
function isUnsafeIpLiteral(host: string): boolean | null {
  const normalized = normalizeHost(host);
  if (normalized.includes(":")) {
    const bytes = parseIpv6(normalized);
    return bytes ? isUnsafeIpv6(bytes) : true;
  }
  const v4 = parseIpv4Literal(normalized);
  if (!v4) return null;
  return isUnsafeIpv4(v4);
}

function isIpLiteral(host: string): boolean {
  return isUnsafeIpLiteral(host) !== null;
}

export function isSafeUrl(url: string): boolean {
  try {
    const u = new URL(url);
    if (u.protocol !== "http:" && u.protocol !== "https:") return false;

    // Credentials in the URL are never needed for outbound fetches.
    if (u.username || u.password) return false;

    const host = normalizeHost(u.hostname);
    if (!host) return false;

    // IPv6 literal (hostname keeps brackets in WHATWG URLs).
    if (host.includes(":")) {
      const bytes = parseIpv6(host);
      if (!bytes) return false;
      return !isUnsafeIpv6(bytes);
    }

    // IPv4 literal, including the decimal/octal/hex forms already normalized
    // by `new URL()` (e.g. 2130706433 -> 127.0.0.1).
    const v4 = parseIpv4Literal(host);
    if (v4) return !isUnsafeIpv4(v4);

    if (BLOCKED_HOSTNAMES.has(host)) return false;
    if (host.endsWith(".localhost")) return false;
    if (host === "local" || host.endsWith(".local")) return false;
    if (host.endsWith(".internal")) return false;
    if (host.endsWith(".home.arpa")) return false;

    return true;
  } catch {
    return false;
  }
}

async function assertSafeTarget(
  url: string,
  blockedMessage: string,
  resolver?: HostResolver,
): Promise<void> {
  if (!isSafeUrl(url)) {
    throw new Error(blockedMessage);
  }
  if (!resolver) return;

  let hostname: string;
  try {
    hostname = normalizeHost(new URL(url).hostname);
  } catch {
    throw new Error(blockedMessage);
  }

  // Literal IPs were already fully checked above.
  if (isIpLiteral(hostname)) return;

  let addresses: string[];
  try {
    const resolved = await resolver(hostname);
    addresses = Array.isArray(resolved) ? resolved : [];
  } catch {
    // Fail closed: an unresolvable/unsafe DNS answer must not reach the network.
    throw new Error(blockedMessage);
  }

  if (addresses.length === 0) {
    throw new Error(blockedMessage);
  }

  for (const address of addresses) {
    const unsafe = isUnsafeIpLiteral(address);
    // Any non-IP answer from a resolver is treated as unsafe.
    if (unsafe === null || unsafe) {
      throw new Error(blockedMessage);
    }
  }
}

function isRedirectStatus(status: number): boolean {
  return (
    status === 301 ||
    status === 302 ||
    status === 303 ||
    status === 307 ||
    status === 308
  );
}

/** Mirror the Fetch spec's method/body rewriting for 301/302/303. */
function redirectInit(init: RequestInit, status: number): RequestInit {
  const method = (init.method ?? "GET").toUpperCase();
  if (
    status === 303 ||
    ((status === 301 || status === 302) && method === "POST")
  ) {
    const next: RequestInit = { ...init, method: "GET" };
    delete next.body;
    return next;
  }
  return init;
}

function toRequestInit(opts: HttpOptions): RequestInit {
  const {
    maxBytes: _maxBytes,
    validateUrl: _validateUrl,
    resolveHost: _resolveHost,
    ...init
  } = opts;
  // The three control options above are destructured solely to exclude them
  // from the RequestInit we hand to fetch; reference them so the unused-var
  // lint rule stays clean without changing runtime behavior.
  void _maxBytes;
  void _validateUrl;
  void _resolveHost;
  // Never forward cookies/credentials to external hosts.
  return { ...init, credentials: "omit" };
}

/**
 * Performs the request with `redirect: "manual"` and re-validates every hop.
 * The caller owns the AbortSignal; the timer in fetchText/fetchJson stays
 * armed while this function and the subsequent body read are in flight.
 */
async function requestFollowingRedirects(
  url: string,
  init: RequestInit,
  signal: AbortSignal,
  validate: boolean,
  resolver?: HostResolver,
): Promise<Response> {
  let currentUrl = url;
  let currentInit = init;
  let hops = 0;

  if (validate) {
    await assertSafeTarget(url, "Unsafe URL blocked.", resolver);
  }

  for (;;) {
    const res = await fetch(currentUrl, {
      ...currentInit,
      signal,
      redirect: "manual",
      credentials: "omit",
    });

    if (!isRedirectStatus(res.status)) {
      return res;
    }

    const location = res.headers.get("location");
    if (!location) {
      try {
        await res.body?.cancel();
      } catch {
        /* body already consumed/closed */
      }
      throw new Error("Redirect missing Location header.");
    }

    if (hops >= MAX_REDIRECTS) {
      try {
        await res.body?.cancel();
      } catch {
        /* body already consumed/closed */
      }
      throw new Error("Too many redirects.");
    }
    hops += 1;

    let nextUrl: string;
    try {
      nextUrl = new URL(location, currentUrl).toString();
    } catch {
      try {
        await res.body?.cancel();
      } catch {
        /* body already consumed/closed */
      }
      throw new Error("Invalid redirect Location header.");
    }

    // Validate BEFORE issuing the next request so an unsafe hop is never hit.
    if (validate) {
      await assertSafeTarget(nextUrl, "Unsafe redirect blocked.", resolver);
    }

    try {
      await res.body?.cancel();
    } catch {
      /* body already consumed/closed */
    }

    currentInit = redirectInit(currentInit, res.status);
    currentUrl = nextUrl;
  }
}

function createAbortError(): Error {
  if (typeof DOMException !== "undefined") {
    return new DOMException("The operation was aborted.", "AbortError");
  }
  const err = new Error("The operation was aborted.");
  err.name = "AbortError";
  return err;
}

function abortPromise(signal: AbortSignal): Promise<never> {
  return new Promise<never>((_resolve, reject) => {
    if (signal.aborted) {
      reject(createAbortError());
      return;
    }
    signal.addEventListener("abort", () => reject(createAbortError()), {
      once: true,
    });
  });
}

/**
 * Streams the body, enforcing `maxBytes` on actual byte chunks (not UTF-16
 * string length, not only Content-Length) and decoding only at the end.
 */
async function readBodyWithLimit(
  res: Response,
  maxBytes: number | undefined,
  signal: AbortSignal,
): Promise<string> {
  const limit = maxBytes && maxBytes > 0 ? maxBytes : undefined;

  const contentLength = res.headers.get("content-length");
  if (limit && contentLength) {
    const declared = Number(contentLength);
    if (Number.isFinite(declared) && declared > limit) {
      try {
        await res.body?.cancel();
      } catch {
        /* body already consumed/closed */
      }
      throw new Error("Response too large.");
    }
  }

  if (!res.body) {
    const text = await res.text();
    if (limit && new TextEncoder().encode(text).byteLength > limit) {
      throw new Error("Response too large.");
    }
    return text;
  }

  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  const aborted = abortPromise(signal);

  try {
    for (;;) {
      const { done, value } = await Promise.race([reader.read(), aborted]);
      if (done) break;
      if (!value) continue;
      total += value.byteLength;
      if (limit && total > limit) {
        throw new Error("Response too large.");
      }
      chunks.push(value);
    }
  } catch (err) {
    try {
      await reader.cancel();
    } catch {
      /* already closed */
    }
    throw err;
  } finally {
    try {
      reader.releaseLock();
    } catch {
      /* already released */
    }
  }

  const combined = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    combined.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return new TextDecoder().decode(combined);
}

export async function fetchWithTimeout(
  url: string,
  opts: HttpOptions = {},
  timeoutMs: number = 8000,
): Promise<Response> {
  const { maxBytes, validateUrl, resolveHost } = opts;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const res = await requestFollowingRedirects(
      url,
      toRequestInit(opts),
      controller.signal,
      Boolean(validateUrl),
      resolveHost,
    );

    if (maxBytes && maxBytes > 0) {
      const contentLength = res.headers.get("content-length");
      if (contentLength && Number(contentLength) > maxBytes) {
        controller.abort();
        throw new Error("Response too large.");
      }
    }

    return res;
  } finally {
    clearTimeout(timer);
  }
}

export async function fetchJson<T>(
  url: string,
  opts: HttpOptions = {},
  timeoutMs: number = 8000,
): Promise<T> {
  const text = await fetchText(url, opts, timeoutMs);
  return JSON.parse(text) as T;
}

export async function fetchText(
  url: string,
  opts: HttpOptions = {},
  timeoutMs: number = 10000,
): Promise<string> {
  const { maxBytes, validateUrl, resolveHost } = opts;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const res = await requestFollowingRedirects(
      url,
      toRequestInit(opts),
      controller.signal,
      Boolean(validateUrl),
      resolveHost,
    );

    if (!res.ok) {
      try {
        await res.body?.cancel();
      } catch {
        /* body already consumed/closed */
      }
      throw new Error(`HTTP ${res.status} ${res.statusText}`);
    }

    // Timer is still armed here — body reads are covered by the timeout.
    return await readBodyWithLimit(res, maxBytes, controller.signal);
  } finally {
    clearTimeout(timer);
  }
}
