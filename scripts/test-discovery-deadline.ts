import "./loadEnv";
process.env.SOCIQ_STORAGE = "memory";
process.env.SOCIQ_ENCRYPTION_KEY = "test-secret-encryption-key-for-sociq-32bytes!!";
import assert from "node:assert/strict";
import { discoverTopicsWithReport } from "@/lib/agent/discovery";

async function main() {
  // Mock a hanging source by overriding global fetch to never resolve for one URL.
  const realFetch = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = async (url: any) => {
    calls++;
    // Hang indefinitely
    return new Promise(() => {}) as any;
  };

  const start = Date.now();
  const result = await discoverTopicsWithReport(
    { hn: 2, github: 2, arxiv: 2, rss: 2 },
    ["AI agents"],
    200,
  );
  const elapsed = Date.now() - start;
  globalThis.fetch = realFetch;

  assert.ok(elapsed < 1500, `discovery must respect deadline; took ${elapsed}ms`);
  assert.ok(Array.isArray(result.items), "items must be array");
  assert.ok(Array.isArray(result.reports), "reports must be array");
  console.log(`✓ discovery deadline respected (${elapsed}ms, ${result.items.length} items)`);

  // Partial results: a fast source returning items should be preserved.
  globalThis.fetch = async (url: any) => {
    // RSS fast path returns empty-ish but valid; simulate by returning minimal JSON for HN
    if (String(url).includes("hacker-news")) {
      return { ok: true, status: 200, json: async () => [], text: async () => "[]" } as any;
    }
    return new Promise(() => {}) as any;
  };
  const r2 = await discoverTopicsWithReport({ hn: 2, github: 2, arxiv: 2, rss: 2 }, ["AI agents"], 500);
  globalThis.fetch = realFetch;
  console.log(`✓ partial-results path completed (${r2.items.length} items)`);
  console.log("\n✅ Discovery deadline tests passed.");
}

main().catch((e) => { console.error(e); process.exit(1); });