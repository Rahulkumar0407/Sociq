import { NextRequest, NextResponse } from "next/server";
import { fetchGa4Report, isGa4Configured, type Ga4Report } from "@/lib/analytics/ga4";

export const dynamic = "force-dynamic";

const CACHE_TTL_MS = 5 * 60 * 1000; // 5 minutes fresh
const MAX_STALE_MS = 60 * 60 * 1000; // 1 hour bounded stale fallback
const MAX_RATE_BUCKETS = 1000;

const cache = new Map<string, { data: Ga4Report; expires: number; cachedAt: number }>();
const inflight = new Map<string, Promise<Ga4Report>>();
const rateBuckets = new Map<string, { count: number; reset: number }>();

function rateLimit(ip: string, now = Date.now()): boolean {
  if (rateBuckets.size > MAX_RATE_BUCKETS) {
    for (const [key, b] of rateBuckets.entries()) {
      if (now > b.reset) rateBuckets.delete(key);
    }
  }
  const bucket = rateBuckets.get(ip);
  if (!bucket || now > bucket.reset) {
    rateBuckets.set(ip, { count: 1, reset: now + 60_000 });
    return true;
  }
  if (bucket.count >= 30) return false;
  bucket.count += 1;
  return true;
}

export async function GET(request: NextRequest) {
  const ip =
    request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    request.headers.get("x-real-ip") ||
    "unknown";

  if (!rateLimit(ip)) {
    return NextResponse.json(
      { error: "Rate limit exceeded" },
      { status: 429 },
    );
  }

  if (!isGa4Configured()) {
    return NextResponse.json(
      { configured: false, error: "Analytics not configured" },
      { status: 200 },
    );
  }

  const range = request.nextUrl.searchParams.get("range") || "30d";
  const allowed = ["7d", "30d", "90d"];
  const safeRange = allowed.includes(range) ? range : "30d";

  const cacheKey = `analytics:${safeRange}`;
  const now = Date.now();
  const cached = cache.get(cacheKey);
  if (cached && cached.expires > now) {
    return NextResponse.json(cached.data, {
      headers: { "X-Cache": "HIT", "Cache-Control": "public, max-age=60" },
    });
  }

  let promise = inflight.get(cacheKey);
  if (!promise) {
    promise = fetchGa4Report(safeRange)
      .then((data) => {
        cache.set(cacheKey, {
          data,
          expires: Date.now() + CACHE_TTL_MS,
          cachedAt: Date.now(),
        });
        return data;
      })
      .finally(() => {
        inflight.delete(cacheKey);
      });
    inflight.set(cacheKey, promise);
  }

  try {
    const data = await promise;
    return NextResponse.json(data, {
      headers: { "X-Cache": "MISS", "Cache-Control": "public, max-age=60" },
    });
  } catch {
    if (cached && now - cached.cachedAt <= MAX_STALE_MS) {
      return NextResponse.json(
        { ...cached.data, stale: true },
        { headers: { "X-Cache": "STALE", "Cache-Control": "no-store" } },
      );
    }
    return NextResponse.json(
      { configured: true, error: "Analytics temporarily unavailable" },
      { status: 502 },
    );
  }
}
