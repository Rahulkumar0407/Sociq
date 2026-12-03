import { NextRequest, NextResponse } from "next/server";
import { fetchGa4Report, isGa4Configured } from "@/lib/analytics/ga4";

export const dynamic = "force-dynamic";

// Simple in-memory cache + dedup
const cache = new Map<string, { data: unknown; expires: number }>();
const inflight = new Map<string, Promise<unknown>>();

const CACHE_TTL_MS = 5 * 60 * 1000; // 5 minutes

// Rate limit: per IP 30/min
const rateBuckets = new Map<string, { count: number; reset: number }>();

function rateLimit(ip: string): boolean {
  const now = Date.now();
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

  const cached = cache.get(cacheKey);
  if (cached && cached.expires > Date.now()) {
    return NextResponse.json(cached.data, {
      headers: { "X-Cache": "HIT" },
    });
  }

  // dedup
  let promise = inflight.get(cacheKey);
  if (!promise) {
    promise = fetchGa4Report(safeRange)
      .then((data) => {
        cache.set(cacheKey, { data, expires: Date.now() + CACHE_TTL_MS });
        return data;
      })
      .finally(() => {
        inflight.delete(cacheKey);
      });
    inflight.set(cacheKey, promise);
  }

  try {
    const data = await promise;
    return NextResponse.json(data, { headers: { "X-Cache": "MISS" } });
  } catch (err) {
    // stale fallback
    if (cached) {
      return NextResponse.json(cached.data, {
        headers: { "X-Cache": "STALE" },
      });
    }
    const message = err instanceof Error ? err.message : "Analytics fetch failed";
    return NextResponse.json(
      { configured: true, error: message },
      { status: 502 },
    );
  }
}