/**
 * Phase 3/2.2: lightweight, best-effort rate limiter.
 *
 * Bounded: max 10,000 buckets, TTL-based eviction, LRU eviction when full.
 * Per-instance only — NOT distributed on Vercel. Documented limitation.
 */

interface Bucket {
  tokens: number;
  lastRefill: number;
  lastAccess: number;
}

const MAX_BUCKETS = 10_000;
const DEFAULT_TTL_MS = 5 * 60 * 1000; // 5 minutes
const buckets = new Map<string, Bucket>();

export interface RateLimitResult {
  allowed: boolean;
  retryAfterSeconds: number;
}

export function checkRateLimit(
  key: string,
  maxRequests: number,
  windowMs: number,
  ttlMs: number = DEFAULT_TTL_MS,
): RateLimitResult {
  const now = Date.now();

  // Evict expired buckets.
  if (buckets.size > 0) {
    for (const [k, b] of buckets) {
      if (now - b.lastAccess > ttlMs) {
        buckets.delete(k);
      }
    }
  }

  // LRU eviction if at capacity.
  if (!buckets.has(key) && buckets.size >= MAX_BUCKETS) {
    let oldestKey: string | null = null;
    let oldestAccess = Infinity;
    for (const [k, b] of buckets) {
      if (b.lastAccess < oldestAccess) {
        oldestAccess = b.lastAccess;
        oldestKey = k;
      }
    }
    if (oldestKey) buckets.delete(oldestKey);
  }

  let bucket = buckets.get(key);
  if (!bucket) {
    bucket = { tokens: maxRequests, lastRefill: now, lastAccess: now };
    buckets.set(key, bucket);
  } else {
    bucket.lastAccess = now;
    const elapsed = now - bucket.lastRefill;
    if (elapsed >= windowMs) {
      bucket.tokens = maxRequests;
      bucket.lastRefill = now;
    } else {
      const refillRate = maxRequests / windowMs;
      bucket.tokens = Math.min(maxRequests, bucket.tokens + elapsed * refillRate);
      bucket.lastRefill = now;
    }
  }

  if (bucket.tokens >= 1) {
    bucket.tokens -= 1;
    return { allowed: true, retryAfterSeconds: 0 };
  }

  const elapsed = now - bucket.lastRefill;
  const retryAfter = Math.ceil((windowMs - elapsed) / 1000);
  return { allowed: false, retryAfterSeconds: Math.max(1, retryAfter) };
}

export function getClientIp(request: Request): string {
  // TRUSTED PROXY BOUNDARY: Cloudflare and Vercel set x-forwarded-for.
  // In direct access (no trusted proxy), this header is spoofable.
  // We trust it because the app is deployed behind Cloudflare/Vercel.
  // For authenticated endpoints, prefer user identity over IP.
  // In local dev (no proxy), falls back to a constant.
  const xff = request.headers.get("x-forwarded-for");
  if (xff) {
    const first = xff.split(",")[0]?.trim();
    if (first) return first;
  }
  const realIp = request.headers.get("x-real-ip");
  if (realIp) return realIp.trim();
  return "unknown";
}

export function clearRateLimitBuckets(): void {
  buckets.clear();
}