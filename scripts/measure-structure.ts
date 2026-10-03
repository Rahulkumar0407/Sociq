/**
 * Structural diversity, offline: runs the shared structure module over the
 * posts stored in eval/linkedin-bench-v3.json (same code path the live
 * benchmark uses). No LLM calls.
 *
 *   npx tsx scripts/measure-structure.ts [--posts <json>] [--out <json>]
 *
 * Outputs: eval/structure.json
 */
import fs from "node:fs";
import path from "node:path";
import { analyzeStructure, summarizeStructures } from "@/lib/content/structure";

function arg(name: string): string | null {
  const i = process.argv.indexOf(name);
  return i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : null;
}

async function main(): Promise<void> {
  const postsPath = arg("--posts") || path.join(process.cwd(), "eval", "linkedin-bench-v3.json");
  const outPath = arg("--out") || path.join(process.cwd(), "eval", "structure.json");
  const raw = JSON.parse(fs.readFileSync(postsPath, "utf-8"));
  const rows = (raw.cases || [])
    .filter((c: { post?: unknown }) => typeof c.post === "string" && (c.post as string).length > 0)
    .map((c: { id: string; post: string }) => ({ id: c.id, features: analyzeStructure(c.post) }));
  const payload = {
    generatedAt: new Date().toISOString(),
    source: postsPath,
    summary: summarizeStructures(rows.map((r: { features: unknown }) => r.features) as never),
    posts: rows.map((r: { id: string; features: object }) => ({ id: r.id, ...r.features })),
  };
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, JSON.stringify(payload, null, 2), "utf-8");
  console.log(`structure: n=${rows.length} -> ${outPath}`);
  console.log(JSON.stringify(payload.summary, null, 2));
}

main().catch((err) => {
  console.error("measure-structure failed:", (err as Error).message);
  process.exit(1);
});
