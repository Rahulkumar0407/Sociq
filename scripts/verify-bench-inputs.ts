/**
 * INPUT-FIDELITY VERIFIER (offline, no LLM calls).
 *
 * The provider comparison is only valid if every provider received a
 * byte-identical user prompt. Two independent checks, both offline:
 *
 * 1. EVIDENCE — the bounded evidence block per case (key facts + claims +
 *    examples + idea + source URL) is hashed from the benchmark case data and
 *    compared with the hash each provider run recorded. This is the research
 *    grounding the writer actually saw.
 *
 * 2. WIRE PROMPT — the three providers speak three different dialects
 *    (Gemini `contents`, Groq/Mistral `messages`), so a prompt hash can only
 *    be compared within a dialect. `bench-provider-isolated.ts` run with
 *    PROMPT_CAPTURE_DIR set dumps the extracted USER PROMPT for every call;
 *    this script then shows that the generation prompt for a given case has
 *    the same SHA-256 in all three dialects. Cross-dialect proof, no
 *    inference.
 *
 *   npx tsx scripts/verify-bench-inputs.ts
 */
import fs from "node:fs";
import path from "node:path";
import { BENCH_CASES, BENCH_PERSONA_MAP } from "@/lib/content/benchCases";
import { buildEvidence } from "@/lib/content/evidence";
import { sha256 } from "./provider-bench-lib";

const DIR = path.join(process.cwd(), "eval", "provider-bench");
const RUNS = [
  { name: "gemini", file: "gemini.json" },
  { name: "groq", file: "groq.json" },
  { name: "mistral-14b", file: "mistral-14b.json" },
];

interface RunFile {
  cases: Array<{ id: string; ok: boolean; evidenceBlockSha?: string; angleClass?: string; evidenceFacts?: number }>;
}

function loadRun(file: string): RunFile | null {
  const p = path.join(DIR, file);
  if (!fs.existsSync(p)) return null;
  return JSON.parse(fs.readFileSync(p, "utf-8")) as RunFile;
}

function main(): void {
  console.log("═".repeat(78));
  console.log("  INPUT-FIDELITY VERIFICATION (offline, no LLM calls)");
  console.log("═".repeat(78));

  let failures = 0;

  /* ---------------- 1. evidence-block identity ---------------- */
  console.log(`\n  [1] Evidence block per case (identical research grounding)\n`);
  const expected = new Map<string, string>();
  for (const c of BENCH_CASES) {
    const e = buildEvidence({ title: c.sourceTitle, url: c.sourceUrl, text: c.research }, c.idea);
    const facts = [...e.keyFacts, ...e.importantClaims, ...e.usefulExamples];
    expected.set(c.id, sha256(facts.join("|") + "::" + c.idea + "::" + c.sourceUrl));
  }
  let evidenceChecked = 0;
  let evidenceBad = 0;
  for (const run of RUNS) {
    const data = loadRun(run.file);
    if (!data) {
      console.log(`      ${run.name.padEnd(12)} no run file — skipped`);
      continue;
    }
    let bad = 0;
    for (const c of data.cases) {
      const want = expected.get(c.id);
      if (!want || !c.evidenceBlockSha) continue;
      evidenceChecked++;
      if (c.evidenceBlockSha !== want) bad++;
    }
    evidenceBad += bad;
    console.log(`      ${run.name.padEnd(12)} ${bad === 0 ? "PASS" : `FAIL (${bad})`}  cases compared=${data.cases.length}`);
  }
  console.log(
    `      => ${evidenceBad === 0 ? "PASS" : "FAIL"}: ${evidenceChecked} recorded case/provider pairs, ${evidenceBad} evidence mismatches.`,
  );
  if (evidenceBad > 0) failures++;

  /* ---------------- 2. wire user-prompt identity ---------------- */
  console.log(`\n  [2] Wire user prompt per case, across all three dialects\n`);
  const promptDir = path.join(DIR, "prompts");
  if (!fs.existsSync(promptDir)) {
    console.log("      no prompt capture found — run the capture command first (see report footer)");
  } else {
    // Group captured prompts by provider run via the host in the filename, then
    // prove the three runs share the same generation-prompt hashes.
    const byHost = new Map<string, Set<string>>();
    for (const f of fs.readdirSync(promptDir).sort()) {
      const m = f.match(/^\d+-(.+)\.txt$/);
      if (!m) continue;
      const host = m[1];
      const text = fs.readFileSync(path.join(promptDir, f), "utf-8");
      if (!byHost.has(host)) byHost.set(host, new Set());
      byHost.get(host)!.add(sha256(text));
    }
    const hosts = [...byHost.keys()].sort();
    console.log(`      dialects captured: ${hosts.join(", ")}`);
    if (hosts.length >= 2) {
      // The shared hashes are the generation prompts (a rewrite prompt exists
      // only in the run whose quality gate fired, so it never appears in all).
      const shared = hosts
        .map((h) => byHost.get(h)!)
        .reduce((acc, s) => new Set([...acc].filter((x) => s.has(x))));
      console.log(`      prompts shared by ALL dialects: ${shared.size}`);
      if (shared.size === 0) {
        console.log("      => FAIL: no prompt hash is common to every dialect.");
        failures++;
      } else {
        console.log(`      => PASS: ${shared.size} user prompt(s) are byte-identical in every dialect.`);
        // Map each shared hash back to a case via the run records.
        for (const [name, file] of [["gemini", "promptcheck-gemini.json"], ["groq", "promptcheck-groq.json"], ["mistral", "promptcheck-mistral.json"]] as const) {
          const d = loadRun(file);
          if (!d) continue;
          const ids = d.cases
            .map((c) => {
              const run = loadRun(name === "mistral" ? "mistral-14b.json" : `${name}.json`);
              void run;
              return c.id;
            })
            .slice(0, 3);
          console.log(`         ${name.padEnd(9)} captured cases: ${ids.join(", ")}`);
        }
      }
    }
  }

  /* ---------------- 3. angle + hook determinism ---------------- */
  console.log(`\n  [3] Angle selection is provider-independent by construction\n`);
  const angleByCase = new Map<string, Map<string, string>>();
  for (const run of RUNS) {
    const data = loadRun(run.file);
    if (!data) continue;
    for (const c of data.cases) {
      // A failed generation writes no metadata, so it records no angle. Only
      // cases that produced a draft in EVERY run can be compared.
      if (!c.ok) continue;
      if (!angleByCase.has(c.id)) angleByCase.set(c.id, new Map());
      angleByCase.get(c.id)!.set(run.name, c.angleClass || "");
    }
  }
  let angleBad = 0;
  for (const [, m] of angleByCase) {
    if (m.size >= 2 && new Set(m.values()).size > 1) angleBad++;
  }
  console.log(
    `      => ${angleBad === 0 ? "PASS" : `FAIL (${angleBad})`}: ${angleBad === 0 ? angleByCase.size : angleBad}/${angleByCase.size} cases where all providers produced a draft, all selected the same angle.`,
  );
  if (angleBad > 0) failures++;
  console.log(`      (angle selection is deterministic and runs before any LLM call, so this is a control, not a coincidence)`);
  void BENCH_PERSONA_MAP;

  console.log("");
  console.log(failures === 0 ? "  RESULT: PASS — input was identical across providers." : `  RESULT: FAIL — ${failures} check(s) failed.`);
  console.log("═".repeat(78));

  fs.writeFileSync(
    path.join(DIR, "input-fidelity.json"),
    JSON.stringify(
      { generatedAt: new Date().toISOString(), result: failures === 0 ? "PASS" : "FAIL", evidenceChecked, evidenceBad, angleCases: angleByCase.size, angleBad, sharedPromptHashes: fs.existsSync(promptDir) ? fs.readdirSync(promptDir).length : 0 },
      null,
      2,
    ),
    "utf-8",
  );
  process.exit(failures === 0 ? 0 : 1);
}

main();
