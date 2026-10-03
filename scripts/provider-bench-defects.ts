/**
 * PUBLICATION-DEFECT SCAN over the benchmarked drafts.
 *
 * Blind reading surfaced failure modes that no existing metric counts, and
 * several of them are worse than a quality-gate flag because they reach the
 * reader verbatim. This measures them across every provider run so the
 * comparison is hard data rather than anecdote.
 *
 * MEASUREMENT ONLY — nothing here changes a prompt, the gate, or the pipeline.
 *
 *   npx tsx scripts/provider-bench-defects.ts
 */
import fs from "node:fs";
import path from "node:path";

const DIR = path.join(process.cwd(), "eval", "provider-bench");
const RUNS: Array<{ name: string; file: string }> = [
  { name: "gemini", file: "gemini.json" },
  { name: "groq", file: "groq.json" },
  { name: "mistral", file: "mistral.json" },
  { name: "mistral-14b", file: "mistral-14b.json" },
];

interface Defect {
  id: string;
  label: string;
  why: string;
  test: (t: string) => boolean;
  example?: (t: string) => string | null;
}

const DEFECTS: Defect[] = [
  {
    id: "leaked-provenance-label",
    label: "leaked internal provenance label",
    why: "Internal pipeline vocabulary printed in the post. The reader sees machinery, not writing.",
    test: (t) =>
      /(^|[\s(•\-*])(STORY_BANK|RESEARCH_BACKED|USER_PROVIDED|INTERPRETATION|Research[-‑]backed|research[-‑]backed)($|[\s).:,])/m.test(
        t,
      ) || /^\s*(Interpretation|Opinion|Interpretation:)\s*:/m.test(t),
    example: (t) => {
      const m = t.match(/.*(STORY_BANK|RESEARCH_BACKED|Research[-‑]backed|research[-‑]backed|Interpretation:).*/);
      return m ? m[0].trim().slice(0, 100) : null;
    },
  },
  {
    id: "placeholder-url",
    label: "placeholder / fabricated URL",
    why: "example.com is not a citation. Publishing it is a factual error the reader can check.",
    test: (t) => /example\.com/i.test(t),
    example: (t) => {
      const m = t.match(/\S*example\.com\S*/i);
      return m ? m[0].slice(0, 80) : null;
    },
  },
  {
    id: "orphan-trailing-label",
    label: "orphan trailing label",
    why: "A dangling topic word on its own line — a template slot the model forgot to fill.",
    test: (t) => {
      const lines = (t || "")
        .split("\n")
        .map((l) => l.trim())
        .filter(Boolean);
      if (lines.length < 2) return false;
      const last = lines[lines.length - 1];
      // A single short line with no sentence punctuation, after real prose.
      return last.length > 0 && last.length <= 28 && !/[.!?]/.test(last) && !/^#/u.test(last) && !/^[•\-*\d]/u.test(last);
    },
    example: (t) => {
      const lines = (t || "").split("\n").map((l) => l.trim()).filter(Boolean);
      return lines.length >= 2 ? lines[lines.length - 1].slice(0, 60) : null;
    },
  },
  {
    id: "persona-self-intro",
    label: "persona self-introduction in body",
    why: "\"I'm Lena, a product manager\" is a crutch; the post should already sound like them.",
    test: (t) => /^\s*(I'?m|I am|As)\s+[A-Z][a-z]+,?\s+(a|an|the)\s+/m.test(t),
    example: (t) => {
      const m = t.match(/^\s*((?:I'?m|I am|As)\s+[A-Z][a-z]+,?\s+(?:a|an|the)\s+[^\n.]{0,60})/m);
      return m ? m[1].trim() : null;
    },
  },
  {
    id: "broken-markdown",
    label: "stray markdown emphasis",
    why: "**bold** or *italic* inside a plain-text social post renders as literal asterisks.",
    test: (t) => /\*\*[^*\n]+\*\*|(?<![*\w])\*[^*\n]+\*(?![*\w])/.test(t),
  },
  {
    id: "lowercase-hashtag",
    label: "lowercase hashtag",
    why: "#frontend reads as a typo on LinkedIn; the convention is TitleCase.",
    test: (t) => {
      const tags = t.match(/#[\p{L}\p{N}_]+/gu) || [];
      return tags.some((h) => h.length > 2 && h[1] === h[1]?.toLowerCase() && /[a-z]/.test(h.slice(1)));
    },
  },
  {
    id: "off-topic-bleed",
    label: "off-topic domain bleed",
    why: "An unrelated specialism dragged into a post on a different subject reads as a hallucination.",
    // A post whose SUBJECT is not about serving/infra, yet talks about it.
    test: (t) => {
      const aboutInfra = /(alert|on-?call|page rate|infrastructure|infra spend|migration|review|quickstart|docs|notes|study|interview|survey|pricing|onboarding|compliance|regulation|licen[sc]e|hiring|feature flag|cli|startup|benchmark|grading|calibration|mentorship)/i.test(t);
      if (!aboutInfra) return false;
      return /(inference latency|KV-?cache|React|design system|browser-?API|design-system|latency budget|token acceptance|70B)/i.test(t);
    },
  },
  {
    id: "filler-cta",
    label: "filler call-to-action",
    why: "\"try this quick win and you may see X improve\" is engagement bait with no information in it.",
    test: (t) =>
      /(you may see|and watch (?:your )?\w+ (?:climb|improve|disappear)|let the data confirm|watch your \w+ climb|start measuring them today)/i.test(
        t,
      ),
  },
  {
    id: "duplicate-adjacent-sentence",
    label: "near-duplicate adjacent sentence",
    why: "Two consecutive sentences saying the same thing is the clearest machine-writing tell.",
    test: (t) => {
      const sents = (t || "")
        .replace(/\s+/g, " ")
        .split(/(?<=[.!?])\s+/)
        .filter((s) => s.length > 25);
      for (let i = 0; i < sents.length - 1; i++) {
        const a = new Set(sents[i].toLowerCase().match(/[a-z]{4,}/g) || []);
        const b = new Set(sents[i + 1].toLowerCase().match(/[a-z]{4,}/g) || []);
        if (a.size < 3 || b.size < 3) continue;
        let hit = 0;
        for (const x of a) if (b.has(x)) hit++;
        if (hit / Math.min(a.size, b.size) > 0.72) return true;
      }
      return false;
    },
  },
  {
    id: "unsupported-superlative",
    label: "unsupported superlative",
    why: "\"always\", \"never\", \"every\" stated as fact is the classic overclaim.",
    test: (t) => /\b(always|never|every single|all teams|everyone|no one|without exception)\b/i.test(t),
  },
];

interface Row {
  ok: boolean;
  post?: string;
}

function main(): void {
  const results: Record<string, Record<string, { count: number; rate: number; examples: string[] }>> = {};
  const totals: Record<string, { ok: number; cases: number }> = {};

  for (const run of RUNS) {
    const p = path.join(DIR, run.file);
    if (!fs.existsSync(p)) continue;
    const data = JSON.parse(fs.readFileSync(p, "utf-8")) as { cases: Row[] };
    const okRows = data.cases.filter((c) => c.ok && c.post);
    totals[run.name] = { ok: okRows.length, cases: data.cases.length };
    results[run.name] = {};
    for (const d of DEFECTS) {
      const hits = okRows.filter((c) => d.test(c.post as string));
      const examples = d.example
        ? hits
            .map((c) => d.example!(c.post as string))
            .filter((x): x is string => Boolean(x))
            .slice(0, 3)
        : [];
      results[run.name][d.id] = {
        count: hits.length,
        rate: okRows.length ? Math.round((hits.length / okRows.length) * 1000) / 1000 : 0,
        examples,
      };
    }
  }

  const names = Object.keys(results);
  const out: string[] = [];
  out.push(`# SOCIQ — Publication-defect scan over benchmarked drafts`);
  out.push("");
  out.push(`Generated: ${new Date().toISOString()}`);
  out.push("");
  out.push(
    `Blind reading surfaced failure modes that reach the reader verbatim and that the existing quality gate ` +
      `does not count. Each is a deterministic test over the final published text. Rate = share of that ` +
      `provider's successful drafts that trip the test.`,
  );
  out.push("");
  out.push(`| defect | why it matters | ${names.join(" | ")} |`);
  out.push(`|---|---|${names.map(() => "---").join("|")}|`);
  out.push(`| _(drafts scanned)_ | | ${names.map((n) => `${totals[n].ok}/${totals[n].cases}`).join(" | ")} |`);
  for (const d of DEFECTS) {
    out.push(
      `| **${d.label}** | ${d.why} | ${names.map((n) => `${results[n][d.id].count} (${Math.round(results[n][d.id].rate * 100)}%)`).join(" | ")} |`,
    );
  }
  out.push("");
  out.push(`## Examples`);
  out.push("");
  for (const d of DEFECTS) {
    const anyExample = names.some((n) => results[n][d.id].examples.length > 0);
    if (!anyExample) continue;
    out.push(`### ${d.label}`);
    out.push("");
    for (const n of names) {
      for (const e of results[n][d.id].examples) out.push(`- \`${n}\`: ${e}`);
    }
    out.push("");
  }
  out.push(`## Machine-writing tells, ranked by how often they co-occur`);
  out.push("");
  out.push(
    `A post can be clean on every single axis and still read as machine-written. The clearest signal is ` +
      `repetition: near-duplicate adjacent sentences plus heavy closing-formula use.`,
  );
  out.push("");
  out.push(`| provider | drafts | any machine tell | near-duplicate sentences | filler CTA | duplicate + filler |`);
  out.push(`|---|---|---|---|---|---|`);
  for (const n of names) {
    const p = path.join(DIR, RUNS.find((r) => r.name === n)!.file);
    const data = JSON.parse(fs.readFileSync(p, "utf-8")) as { cases: Row[] };
    const okRows = data.cases.filter((c) => c.ok && c.post);
    const dup = DEFECTS.find((d) => d.id === "duplicate-adjacent-sentence")!;
    const filler = DEFECTS.find((d) => d.id === "filler-cta")!;
    const anyTell = okRows.filter((c) => dup.test(c.post!) || filler.test(c.post!));
    const both = okRows.filter((c) => dup.test(c.post!) && filler.test(c.post!));
    out.push(
      `| ${n} | ${okRows.length} | ${anyTell.length} (${Math.round((anyTell.length / Math.max(1, okRows.length)) * 100)}%) | ${results[n][dup.id].count} | ${results[n][filler.id].count} | ${both.length} |`,
    );
  }
  out.push("");

  const md = out.join("\n") + "\n";
  fs.writeFileSync(path.join(DIR, "provider-bench-defects.md"), md, "utf-8");
  fs.writeFileSync(path.join(DIR, "provider-bench-defects.json"), JSON.stringify({ generatedAt: new Date().toISOString(), totals, results, defectMeta: DEFECTS.map((d) => ({ id: d.id, label: d.label, why: d.why })) }, null, 2), "utf-8");
  console.log(md);
  console.log("wrote: eval/provider-bench/provider-bench-defects.md");
}

main();
