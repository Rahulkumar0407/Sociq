/**
 * BACKFILL FINAL-VALIDATION VERDICTS (Provider Resilience V2.1 P0).
 *
 * Extends the provider benchmark so every generated case records an explicit
 * final verdict with a consistent vocabulary:
 *
 *   ACCEPT | REPAIRED | BLOCKED | PROVIDER_FAILURE
 *
 * The four categories are mutually exclusive by construction, so totals
 * reconcile:
 *
 *   attempts               = successful generations + provider failures
 *   successful generations = ACCEPT + REPAIRED + BLOCKED
 *   publishable content    = ACCEPT + REPAIRED   (BLOCKED excluded)
 *
 * HOW IT WORKS. Past live runs recorded the quality gate and the post text
 * but not the decisive final-validation verdict (the generator kept it in
 * content metadata, which the bench script did not capture — fixed for
 * future runs in bench-provider-isolated.ts). Re-running 36 live generations
 * per provider would re-bill and re-time everything, so this script replays
 * the DETERMINISTIC part of the pipeline offline on the recorded post text:
 *
 *   1. rebuild the exact validator context from BENCH_CASES (idea, evidence
 *      facts via buildEvidence, story, sourceUrl, user URLs from title+idea,
 *      persona rules) — the same inputs generateContentFromIdea used;
 *   2. re-run runQualityGate on the final text (post-rewrite when applied);
 *   3. re-run validateFinalPost on the exact final text;
 *   4. apply the generator's escalation verbatim: a surviving gate HIGH, or
 *      an unsupported-claim / possible-fabricated-experience MEDIUM, becomes
 *      blocking (the rewrite already had its chance);
 *   5. classify into the four-verdict vocabulary via buildFinalValidationRecord.
 *
 * No network, no LLM, no provider calls. Gate recheck vs the recorded
 * gatePassed is cross-checked per case and mismatches are reported (the
 * recomputed verdict is canonical; the recorded value is preserved).
 *
 * KNOWN LIMITATION (documented, not hidden). Pre-V2.1 blocked runs persisted
 * no draft text and the bench captured `post: ""` for them (variants are
 * empty by design), so the replay validates the empty string and reports
 * `empty-text` as the blocking code. The verdict BLOCKED is still correct —
 * the pipeline completed and produced no publishable output — and the
 * recorded gateIssueCodes / rewriteReasons preserve the true cause signal.
 * Post-fix runs persist metadata.blockedDraftText so future replays see it.
 *
 *   npx tsx scripts/backfill-final-validation.ts
 *   npx tsx scripts/backfill-final-validation.ts --check   (verify only)
 */
import fs from "node:fs";
import path from "node:path";
import "./loadEnv";
import { runQualityGate } from "@/lib/content/qualityGate";
import { validateFinalPost } from "@/lib/content/finalValidator";
import { buildEvidence } from "@/lib/content/evidence";
import { BENCH_CASES, BENCH_PERSONA_MAP } from "@/lib/content/benchCases";
import {
  buildFinalValidationRecord,
  type FinalValidationRecord,
  type FinalVerdict,
} from "./provider-bench-lib";

const DIR = path.join(process.cwd(), "eval", "provider-bench");
const CHECK_ONLY = process.argv.includes("--check");

const RUN_FILES = ["gemini.json", "groq.json", "mistral.json", "mistral-14b.json", "ministral-14b-qual.json"];
const FALLBACK_FILES = [
  "fallback-gemini-to-groq.json",
  "fallback-gemini-to-mistral.json",
  "fallback-gemini-to-mistral-entitled.json",
  "fallback-groq-to-mistral.json",
  "fallback-mistral-to-gemini.json",
];

const byId = new Map(BENCH_CASES.map((c) => [c.id, c]));

interface Recomputed {
  record: FinalValidationRecord;
  gateRecheckPassed: boolean;
  gateRecheckCodes: string[];
  gateRecheckMatch: boolean | null;
  escalatedCodes: string[];
}

function userUrlsOf(title: string, idea: string): string[] {
  return [title || "", idea || ""].flatMap((s) => s.match(/https?:\/\/[^\s)>\]"']+/gi) || []);
}

function recompute(
  caseId: string,
  post: string,
  recorded: { gatePassed?: boolean; gateIssueCodes?: string[]; rewriteTriggered?: boolean; rewriteAdopted?: boolean },
): Recomputed | null {
  const c = byId.get(caseId);
  if (!c) return null;
  const persona = BENCH_PERSONA_MAP[c.personaId];
  const evidence = buildEvidence(
    { title: c.sourceTitle, url: c.sourceUrl, text: c.research },
    c.idea,
  );
  const evidenceFacts = [...evidence.keyFacts, ...evidence.importantClaims, ...evidence.usefulExamples];
  const stories = c.story
    ? [{ title: c.story.title, detail: c.story.detail, metrics: c.story.metrics, category: c.story.category }]
    : [];
  const ctx = {
    idea: c.idea,
    evidenceFacts,
    stories,
    sourceUrl: c.sourceUrl,
    userUrls: userUrlsOf(c.title, c.idea),
  };

  const gateRecheck = runQualityGate({
    text: post,
    platform: "linkedin",
    idea: c.idea,
    stories: stories as never,
    personaRules: persona.rules,
    recentTexts: [],
    evidenceFacts,
  });

  const fv = validateFinalPost({ ...ctx, text: post });
  const escalated = [...fv.issues];
  const escalatedCodes: string[] = [];
  for (const g of gateRecheck.issues) {
    if (g.severity === "high" || g.code === "unsupported-claim" || g.code === "possible-fabricated-experience") {
      if (!escalated.some((e) => e.code === g.code)) {
        escalated.push({
          code: g.code,
          severity: g.severity,
          blocking: true,
          repaired: false,
          message: `Quality-gate issue persists after rewrite: ${g.message}`,
        });
        escalatedCodes.push(g.code);
      }
    }
  }
  const blocked = escalated.some((i) => i.blocking);
  // Gate dimensions stay RECORDED (what the pipeline saw at run time);
  // final-validation dimensions are RECOMPUTED with current code. Where the
  // two disagree the row keeps both and reports gateRecheckMatch=false —
  // the recomputed verdict is canonical for final validation, the recorded
  // gate stands as the run-time quality-gate verdict. Category overlap is
  // impossible by construction: each case lands in exactly one verdict.
  const record = buildFinalValidationRecord({
    ok: true,
    post,
    gatePassed: recorded.gatePassed,
    gateIssueCodes: recorded.gateIssueCodes || [],
    rewriteTriggered: recorded.rewriteTriggered,
    rewriteAdopted: recorded.rewriteAdopted,
    finalAccepted: !blocked,
    finalRepaired: Boolean(fv.repaired || recorded.rewriteAdopted),
    finalBlocked: blocked,
    finalIssueCodes: escalated.map((i) => i.code),
    finalBlockingCodes: escalated.filter((i) => i.blocking).map((i) => i.code),
    finalInitialCodes: recorded.gateIssueCodes || [],
  });
  return {
    record,
    gateRecheckPassed: gateRecheck.passed,
    gateRecheckCodes: gateRecheck.issues.map((i) => i.code),
    gateRecheckMatch:
      recorded.gatePassed === undefined ? null : recorded.gatePassed === gateRecheck.passed,
    escalatedCodes,
  };
}

function tally(records: FinalValidationRecord[]): Record<FinalVerdict, number> {
  const out: Record<FinalVerdict, number> = { ACCEPT: 0, REPAIRED: 0, BLOCKED: 0, PROVIDER_FAILURE: 0 };
  for (const r of records) out[r.verdict]++;
  return out;
}

let filesTouched = 0;
let mismatches = 0;

function backfillRunFile(file: string): void {
  const p = path.join(DIR, file);
  if (!fs.existsSync(p)) {
    console.log(`  ${file}: absent, skipping`);
    return;
  }
  const data = JSON.parse(fs.readFileSync(p, "utf-8")) as {
    cases: Array<Record<string, unknown>>;
    totals?: Record<string, unknown>;
  };
  let changed = 0;
  for (const row of data.cases) {
    const id = String(row.id || "");
    if (row.finalValidation && !CHECK_ONLY) continue;
    const ok = Boolean(row.ok);
    if (!ok) {
      const record = buildFinalValidationRecord({ ok: false, post: "" });
      if (!CHECK_ONLY) {
        row.finalVerdict = record.verdict;
        row.finalValidation = { ...record, recomputed: true, recomputedAt: new Date().toISOString() };
        changed++;
      }
      continue;
    }
    const post = typeof row.post === "string" ? row.post : "";
    const rec = recompute(id, post, {
      gatePassed: row.gatePassed as boolean | undefined,
      gateIssueCodes: (row.gateIssueCodes as string[] | undefined) || [],
      rewriteTriggered: row.pipelineRewrote as boolean | undefined,
      // pipelineRewrote is set only when the rewrite was adopted.
      rewriteAdopted: Boolean(row.pipelineRewrote),
    });
    if (!rec) continue;
    if (rec.gateRecheckMatch === false) {
      mismatches++;
      console.log(
        `  MISMATCH ${file} ${id}: recorded gatePassed=${row.gatePassed} recomputed=${rec.gateRecheckPassed} ` +
          `recorded=[${((row.gateIssueCodes as string[]) || []).join(",")}] recheck=[${rec.gateRecheckCodes.join(",")}]`,
      );
    }
    if (!CHECK_ONLY) {
      row.finalVerdict = rec.record.verdict;
      row.finalValidation = {
        ...rec.record,
        recomputed: true,
        recomputedAt: new Date().toISOString(),
        gateRecheckPassed: rec.gateRecheckPassed,
        gateRecheckCodes: rec.gateRecheckCodes,
        gateRecheckMatch: rec.gateRecheckMatch,
        escalatedCodes: rec.escalatedCodes,
        note:
          post === ""
            ? "empty post: blocked pipeline result with no persisted draft text (pre-V2.1); blocking code is the empty-text artifact, true cause signal is in gateIssueCodes/rewriteReasons"
            : rec.gateRecheckMatch === false
              ? "gate recheck with current code disagrees with the recorded run-time gate; final-validation verdict is recomputed-canonical, gate verdict stays as recorded"
              : undefined,
      };
      changed++;
    }
  }
  const records = (data.cases as Array<Record<string, unknown>>).map((r) => {
    const fv = r.finalValidation as FinalValidationRecord | undefined;
    if (fv && fv.verdict) return fv;
    return buildFinalValidationRecord({
      ok: Boolean(r.ok),
      post: typeof r.post === "string" ? (r.post as string) : "",
    });
  });
  const counts = tally(records);
  const okCount = data.cases.filter((r) => r.ok).length;
  const failCount = data.cases.filter((r) => !r.ok).length;
  const okSum = counts.ACCEPT + counts.REPAIRED + counts.BLOCKED;
  const reconcileOk = okSum === okCount && okCount + failCount === data.cases.length && counts.PROVIDER_FAILURE === failCount;
  console.log(
    `  ${file}: cases=${data.cases.length} ok=${okCount} failed=${failCount} | ` +
      `ACCEPT=${counts.ACCEPT} REPAIRED=${counts.REPAIRED} BLOCKED=${counts.BLOCKED} PROVIDER_FAILURE=${counts.PROVIDER_FAILURE} | ` +
      `reconcile=${reconcileOk ? "OK" : "**BROKEN**"}${CHECK_ONLY ? " (check only)" : changed ? ` (${changed} enriched)` : ""}`,
  );
  if (!reconcileOk) {
    console.log(`  **RECONCILIATION FAILURE in ${file}**`);
    process.exitCode = 1;
  }
  if (!CHECK_ONLY && changed > 0) {
    data.totals = {
      ...data.totals,
      finalVerdicts: counts,
      publishable: counts.ACCEPT + counts.REPAIRED,
      reconciled: reconcileOk,
      finalValidationBackfilledAt: new Date().toISOString(),
    };
    fs.writeFileSync(p, JSON.stringify(data, null, 2), "utf-8");
    filesTouched++;
  }
}

function backfillFallbackFile(file: string): void {
  const p = path.join(DIR, file);
  if (!fs.existsSync(p)) {
    console.log(`  ${file}: absent, skipping`);
    return;
  }
  const data = JSON.parse(fs.readFileSync(p, "utf-8")) as {
    cases: Array<Record<string, unknown>>;
  };
  let changed = 0;
  for (const row of data.cases) {
    const id = String(row.id || "");
    if (row.finalValidation && !CHECK_ONLY) continue;
    const ok = Boolean(row.ok);
    if (!ok) {
      const record = buildFinalValidationRecord({ ok: false, post: "" });
      if (!CHECK_ONLY) {
        row.finalVerdict = record.verdict;
        row.finalValidation = { ...record, recomputed: true, recomputedAt: new Date().toISOString() };
        changed++;
      }
      continue;
    }
    const post = typeof row.post === "string" ? row.post : "";
    const rec = recompute(id, post, {
      gatePassed: row.gatePassed as boolean | undefined,
      gateIssueCodes: (row.gateIssueCodes as string[] | undefined) || [],
      rewriteTriggered: row.rewriteTriggered as boolean | undefined,
      rewriteAdopted: Boolean(row.rewriteTriggered),
    });
    if (!rec) continue;
    if (rec.gateRecheckMatch === false) {
      mismatches++;
      console.log(
        `  MISMATCH ${file} ${id}: recorded gatePassed=${row.gatePassed} recomputed=${rec.gateRecheckPassed} ` +
          `recorded=[${((row.gateIssueCodes as string[]) || []).join(",")}] recheck=[${rec.gateRecheckCodes.join(",")}]`,
      );
    }
    if (!CHECK_ONLY) {
      row.finalVerdict = rec.record.verdict;
      row.finalValidation = {
        ...rec.record,
        recomputed: true,
        recomputedAt: new Date().toISOString(),
        gateRecheckPassed: rec.gateRecheckPassed,
        gateRecheckCodes: rec.gateRecheckCodes,
        gateRecheckMatch: rec.gateRecheckMatch,
        escalatedCodes: rec.escalatedCodes,
      };
      changed++;
    }
  }
  const records = (data.cases as Array<Record<string, unknown>>).map((r) => {
    const fv = r.finalValidation as FinalValidationRecord | undefined;
    if (fv && fv.verdict) return fv;
    return buildFinalValidationRecord({
      ok: Boolean(r.ok),
      post: typeof r.post === "string" ? (r.post as string) : "",
    });
  });
  const counts = tally(records);
  const okCount = data.cases.filter((r) => r.ok).length;
  const failCount = data.cases.filter((r) => !r.ok).length;
  const reconcileOk = counts.ACCEPT + counts.REPAIRED + counts.BLOCKED === okCount && counts.PROVIDER_FAILURE === failCount;
  console.log(
    `  ${file}: cases=${data.cases.length} ok=${okCount} failed=${failCount} | ` +
      `ACCEPT=${counts.ACCEPT} REPAIRED=${counts.REPAIRED} BLOCKED=${counts.BLOCKED} PROVIDER_FAILURE=${counts.PROVIDER_FAILURE} | ` +
      `reconcile=${reconcileOk ? "OK" : "**BROKEN**"}${CHECK_ONLY ? " (check only)" : changed ? ` (${changed} enriched)` : ""}`,
  );
  if (!reconcileOk) process.exitCode = 1;
  if (!CHECK_ONLY && changed > 0) {
    (data as Record<string, unknown>).finalVerdicts = counts;
    (data as Record<string, unknown>).finalValidationBackfilledAt = new Date().toISOString();
    fs.writeFileSync(p, JSON.stringify(data, null, 2), "utf-8");
    filesTouched++;
  }
}

console.log("═".repeat(78));
console.log("  BACKFILL FINAL-VALIDATION VERDICTS (offline deterministic replay)");
console.log("═".repeat(78));
for (const f of RUN_FILES) backfillRunFile(f);
for (const f of FALLBACK_FILES) backfillFallbackFile(f);
console.log("─".repeat(78));
console.log(`  files enriched: ${filesTouched}; gate-recheck mismatches: ${mismatches}`);
if (CHECK_ONLY) console.log("  check-only: no files written");
console.log("═".repeat(78));
