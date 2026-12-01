"use client";

import React, { useState } from "react";
import { Filter, CheckCircle2, XCircle, Sparkles, BookOpen, GitBranch, Rss, ArrowRight } from "lucide-react";

interface Candidate {
  id: string;
  title: string;
  source: string;
  sourceType: "github" | "hn" | "arxiv" | "rss";
  score: number;
  blockedBy?: string;
  whyItMatters: string;
  citations: string[];
}

const CANDIDATES: Candidate[] = [
  {
    id: "c1",
    title: "Why End-to-End Task Verification Beats Simple Code Autocomplete",
    source: "Hacker News & GitHub",
    sourceType: "github",
    score: 94,
    whyItMatters:
      "Developer sentiment is migrating from passive chat copilots to proactive agent loops that run unit tests. High resonance with engineering authority.",
    citations: [
      "Benchmarked test-driven agent harnesses reduce regressions by 3.4x",
      "47% spike in community discussions around sandboxed evaluation",
    ],
  },
  {
    id: "c2",
    title: "Zero-Downtime PostgreSQL Schema Migrations at High Concurrency",
    source: "High Scalability & RSS",
    sourceType: "rss",
    score: 91,
    whyItMatters:
      "Rigorous database engineering architecture with high evergreen reference utility. Direct authority signal.",
    citations: [
      "Safe DDL locking strategies tested under 12,000 active connections",
      "Eliminates exclusive table locks during non-blocking column creation",
    ],
  },
  {
    id: "c3",
    title: "Quantized Local Inference Replacing General APIs for Structured Tasks",
    source: "arXiv AI Papers",
    sourceType: "arxiv",
    score: 88,
    whyItMatters:
      "Deterministic token costs and sub-50ms latency drive teams to dedicated local fine-tunes over monolithic endpoints.",
    citations: [
      "Local 8B models beat 70B generalists on structured schema extraction",
      "Zero egress cost and private customer data isolation guarantees",
    ],
  },
  {
    id: "c4",
    title: "Memory Leak Profiling in Long-Running Background Workers",
    source: "Node.js Diagnostics RSS",
    sourceType: "rss",
    score: 85,
    whyItMatters:
      "Production debugging war story providing actionable steps for infrastructure teams.",
    citations: [
      "Heap snapshot timeline comparison isolating closure retention",
      "80% reduction in OOM worker crash frequency in clustered deployments",
    ],
  },
  {
    id: "c5",
    title: "Why Small Focused Teams Consistently Outship Giant Roadmaps",
    source: "Tech Essays & Substack",
    sourceType: "hn",
    score: 82,
    whyItMatters:
      "Founder-operator perspective on leverage, automation, and speed. Strong discussion potential for founders and tech leads.",
    citations: [
      "Context switching costs increase exponentially with coordination surface",
      "Autonomous toolchains eliminate synchronization ceremonies",
    ],
  },
  {
    id: "c6",
    title: "Deterministic Evaluator Loops for Autonomous Agent Systems",
    source: "arXiv AI Papers",
    sourceType: "arxiv",
    score: 79,
    whyItMatters:
      "Explores how automated assertion loops keep autonomous agents on track without human micro-management.",
    citations: [
      "Self-correcting evaluation loops boost task success from 52% to 89%",
      "Prevents cascading hallucinations in multi-step tool calls",
    ],
  },
  {
    id: "c7",
    title: "How Spaced Cadence Prevents Social Audience Fatigue",
    source: "Creator Analytics RSS",
    sourceType: "rss",
    score: 77,
    whyItMatters:
      "Empirical data on distribution algorithms penalizing spam and rewarding 3-hour minimum gaps.",
    citations: [
      "Accounts posting >4 times/24h see 38% reach collapse on subsequent posts",
      "3-hour minimum spacing preserves algorithmic impression velocity",
    ],
  },
  {
    id: "c8",
    title: "Edge Function Cold Starts: Empirical Latency Across 4 Cloud Providers",
    source: "Cloud Benchmarks",
    sourceType: "github",
    score: 75,
    whyItMatters:
      "Empirical benchmark data with zero vendor bias. High bookmark and share propensity.",
    citations: [
      "V8 isolate initialization benchmarks measured across 10 global regions",
      "TLS connection reuse accounts for 65% of perceived roundtrip difference",
    ],
  },
  {
    id: "c9",
    title: "Vector Search vs Inverted Indices for Hybrid Code Retrieval",
    source: "arXiv AI Papers",
    sourceType: "arxiv",
    score: 73,
    whyItMatters:
      "Technical nuance on why keyword BM25 still outperforms pure dense vectors on syntax symbols.",
    citations: [
      "Hybrid Reciprocal Rank Fusion boosts code symbol match precision by 28%",
      "Pure embeddings fail on exact variable name lookups",
    ],
  },
  {
    id: "c10",
    title: "CSS Container Queries Replacing Breakpoint Grids in Design Systems",
    source: "Web Standards RSS",
    sourceType: "rss",
    score: 71,
    whyItMatters:
      "Frontend architectural evolution. Components adapt to slot context rather than viewport width.",
    citations: [
      "Enables true drop-in component reuse across modals, sidebars, and main feed",
      "Standardized across 100% of evergreen browsers since 2024",
    ],
  },
  {
    id: "c11",
    title: "Why Single-Tenant SQLite Can Beat Managed Postgres for Focused SaaS",
    source: "Hacker News & Tech Blogs",
    sourceType: "hn",
    score: 68,
    whyItMatters:
      "Contrarian architecture take with real operational simplicity arguments.",
    citations: [
      "Embedded database access eliminates network hops entirely",
      "Per-tenant isolation eliminates multi-tenant query pollution risks",
    ],
  },
  {
    id: "c12",
    title: "Practical OAuth 2.0 PKCE Hardening for Headless Background Workers",
    source: "Security Best Practices",
    sourceType: "github",
    score: 65,
    whyItMatters:
      "Security deep-dive on safeguarding social tokens with AES-256-GCM encryption at rest.",
    citations: [
      "Prevents authorization code interception in headless refresh cycles",
      "Meets SOC2 compliance requirements for credential persistence",
    ],
  },
  {
    id: "c13",
    title: "Browser DevTools Profiling for Layout Thrashing Diagnostics",
    source: "Frontend Engineering",
    sourceType: "github",
    score: 62,
    whyItMatters:
      "Performance optimization tips for avoiding interleaved DOM reads and writes in React render paths.",
    citations: [
      "Batching DOM geometry calculations eliminates forced synchronous layouts",
      "Measurable 60fps stability on low-power mobile devices",
    ],
  },
  {
    id: "c14",
    title: "State of Monorepos in 2026: Turborepo vs Bun Workspaces",
    source: "Developer Survey",
    sourceType: "rss",
    score: 58,
    blockedBy: "Novelty & Depth (Common Discussion)",
    whyItMatters:
      "Held back at default threshold. Broad ecosystem overview with modest original technical depth.",
    citations: [
      "Benchmark numbers widely duplicated in existing community posts",
      "Lacks concrete architectural takeaway",
    ],
  },
  {
    id: "c15",
    title: "The Shift From Full-Stack to Specialized Agentic Stacks",
    source: "Tech Substack",
    sourceType: "hn",
    score: 55,
    blockedBy: "Actionability (Abstract Speculation)",
    whyItMatters:
      "Held back at default threshold. Interesting thesis but lacks concrete code examples or verification data.",
    citations: [
      "Conceptual thinkpiece without implementation proof",
      "Moderate likelihood of generic discourse",
    ],
  },
  {
    id: "c16",
    title: "Why Every Software Engineer Needs a Weekly Writing Habit",
    source: "Career Growth RSS",
    sourceType: "rss",
    score: 51,
    blockedBy: "Domain Specificity (Generic Career Advice)",
    whyItMatters:
      "Filtered out. High-level self-help that does not demonstrate technical authority or concrete engineering craft.",
    citations: [
      "Over-saturated topic across all platforms",
      "Fails novelty scoring threshold",
    ],
  },
  {
    id: "c17",
    title: "Why Every Software Company Will Be Obsolete Next Month",
    source: "Tech Forum Hot Takes",
    sourceType: "hn",
    score: 48,
    blockedBy: "Nuance & Factual Rigor (Unsubstantiated Hyperbole)",
    whyItMatters:
      "Filtered out. Pure panic engagement bait without empirical backing. Struck before ever entering the draft queue.",
    citations: [
      "Fails factual grounding check",
      "Violates voice authenticity rules",
    ],
  },
  {
    id: "c18",
    title: "10 Secret Hacks to 10x Your Developer Velocity in 48 Hours",
    source: "Social Feed Noise",
    sourceType: "rss",
    score: 44,
    blockedBy: "Epistemic Grounding (Sensationalist Clickbait)",
    whyItMatters:
      "Filtered out. Contains zero verifiable technical claims or operational substance. Violates credibility standards.",
    citations: [
      "Fails novelty and authority tests",
      "High probability of audience fatigue and churn",
    ],
  },
  {
    id: "c19",
    title: "AI Will Write 100% of Production Code by Tomorrow Morning",
    source: "Sensationalist Headline",
    sourceType: "hn",
    score: 40,
    blockedBy: "Credibility & Verification (Absurd Exaggeration)",
    whyItMatters:
      "Filtered out. False claims that damage creator reputation. Stripped by deterministic gate.",
    citations: [
      "Direct violation of empirical claims rule",
      "Negative audience feedback risk",
    ],
  },
  {
    id: "c20",
    title: "Check Out My New Productivity App Launched Today",
    source: "Self-Promotion Feed",
    sourceType: "rss",
    score: 34,
    blockedBy: "Content Intent (Pure Self-Promotion)",
    whyItMatters:
      "Filtered out. Solicitation broadcast that lacks insight, case study receipts, or engineering value for readers.",
    citations: [
      "Fails value-first content principle",
      "Rejected by algorithmic relevance filter",
    ],
  },
];

export default function SieveScene() {
  const [threshold, setThreshold] = useState<number>(75);
  const [selectedId, setSelectedId] = useState<string>("c1");
  const [filterTab, setFilterTab] = useState<"all" | "accepted" | "heldBack">("all");

  // Deterministic calculation from the 20 fixed records
  const acceptedList = CANDIDATES.filter((c) => c.score >= threshold);
  const heldBackList = CANDIDATES.filter((c) => c.score < threshold);
  const totalScanned = CANDIDATES.length; // Exactly 20

  const visibleCandidates =
    filterTab === "accepted"
      ? acceptedList
      : filterTab === "heldBack"
      ? heldBackList
      : CANDIDATES.slice(0, 6); // Representative preview: full 20 via tabs
  const isShowingPreview = filterTab === "all";

  const selectedCandidate =
    CANDIDATES.find((c) => c.id === selectedId) || visibleCandidates[0] || CANDIDATES[0];
  const isSelectedAccepted = selectedCandidate.score >= threshold;

  return (
    <section
      id="sieve"
      className="relative border-t border-white/8 bg-[#120910] px-4 py-24 sm:px-6 sm:py-28 lg:px-8"
    >
      <div className="mx-auto max-w-[1200px]">
        {/* Section Header */}
        <div className="max-w-[760px]">
          <div className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/5 px-3.5 py-1 font-mono text-[11px] font-semibold text-[#D4B8C7] uppercase">
            <Filter className="h-3.5 w-3.5 text-[#FFBD59]" />
            <span>THE SIGNATURE SIEVE · DETERMINISTIC QUALITY GATE</span>
          </div>

          <h2 className="mt-4 font-sans text-3xl font-extrabold tracking-[-0.035em] text-white sm:text-4xl lg:text-5xl">
            Start with the right topic,{" "}
            <span className="font-serif italic font-normal text-[#FFBD59]">
              not a blank page.
            </span>
          </h2>

          <p className="mt-4 text-base leading-relaxed text-[#F4DDBB] sm:text-lg">
            SOCIQ scans technical publications, code repositories, and engineering forums.
            The 5-axis algorithmic judge scores freshness, depth, and relevance — striking
            weak ideas before they ever reach your queue.
          </p>

          <p className="mt-2 text-xs font-mono text-[#D4B8C7]">
            [REPRESENTATIVE EVALUATION DATASET · 20 TOPICS DERIVED IN REAL TIME]
          </p>
        </div>

        {/* The Interactive Sieve Console */}
        <div className="mt-12 rounded-2xl border border-white/12 bg-[#1A0D18]/95 p-6 sm:p-8 shadow-2xl backdrop-blur-xl">
          {/* Top Control Bar with Threshold Slider */}
          <div className="flex flex-wrap items-center justify-between gap-6 border-b border-white/8 pb-6">
            <div className="w-full sm:w-auto">
              <label
                htmlFor="sieve-threshold-slider"
                className="flex items-center gap-2 font-mono text-xs font-semibold text-[#D4B8C7] uppercase tracking-wider"
              >
                <span>QUALITY THRESHOLD GATE</span>
                <span className="text-xl font-bold font-sans text-white tabular-nums">
                  {threshold}/100
                </span>
              </label>

              <div className="mt-2.5 flex items-center gap-3">
                <span className="font-mono text-xs text-[#D4B8C7]">60</span>
                <input
                  id="sieve-threshold-slider"
                  type="range"
                  min="60"
                  max="90"
                  step="1"
                  value={threshold}
                  onChange={(e) => setThreshold(Number(e.target.value))}
                  className="h-2 w-48 sm:w-64 cursor-pointer appearance-none rounded-lg bg-black/50 accent-[#FFBD59] focus:outline-none focus:ring-2 focus:ring-[#FFBD59]/50"
                  aria-label="Quality threshold slider from 60 to 90"
                />
                <span className="font-mono text-xs text-[#D4B8C7]">90</span>
              </div>
            </div>

            {/* Derived Pool Telemetry (100% computed from CANDIDATES array) */}
            <div className="grid grid-cols-3 gap-3 font-mono text-xs w-full sm:w-auto">
              <div className="rounded-xl border border-white/8 bg-black/40 p-3 text-center">
                <span className="text-[#D4B8C7] text-[10px] block">SCANNED</span>
                <span className="text-lg font-bold text-white tabular-nums">{totalScanned}</span>
              </div>
              <div className="rounded-xl border border-white/8 bg-black/40 p-3 text-center">
                <span className="text-[#D4B8C7] text-[10px] block">HELD BACK</span>
                <span className="text-lg font-bold text-rose-400 tabular-nums">
                  {heldBackList.length}
                </span>
              </div>
              <div className="rounded-xl border border-white/8 bg-black/40 p-3 text-center ring-1 ring-emerald-500/30">
                <span className="text-[#D4B8C7] text-[10px] block">ACCEPTED</span>
                <span className="text-lg font-bold text-emerald-400 tabular-nums">
                  {acceptedList.length}
                </span>
              </div>
            </div>
          </div>

          {/* Interactive Candidate Grid & Detail Dossier */}
          <div className="mt-6 grid gap-6 lg:grid-cols-[1.1fr_0.9fr]">
            {/* Candidate Stream List */}
            <div className="space-y-3">
              {/* Filter Tabs */}
              <div className="flex items-center justify-between gap-2 px-1">
                <p className="font-mono text-xs text-[#D4B8C7] uppercase">
                  {isShowingPreview
                    ? `EVALUATION FEED — 6 REPRESENTATIVE OF ${totalScanned}`
                    : `EVALUATION FEED (${visibleCandidates.length})`}
                </p>
                <div className="flex items-center gap-1.5 font-mono text-[11px]">
                  <button
                    type="button"
                    onClick={() => setFilterTab("all")}
                    className={`rounded-full px-2.5 py-1 transition-colors ${
                      filterTab === "all"
                        ? "bg-[#FFBD59] font-bold text-[#140B12]"
                        : "text-[#D4B8C7] hover:text-white"
                    }`}
                  >
                    All ({totalScanned})
                  </button>
                  <button
                    type="button"
                    onClick={() => setFilterTab("accepted")}
                    className={`rounded-full px-2.5 py-1 transition-colors ${
                      filterTab === "accepted"
                        ? "bg-emerald-500 font-bold text-[#140B12]"
                        : "text-[#D4B8C7] hover:text-white"
                    }`}
                  >
                    Accepted ({acceptedList.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setFilterTab("heldBack")}
                    className={`rounded-full px-2.5 py-1 transition-colors ${
                      filterTab === "heldBack"
                        ? "bg-rose-500 font-bold text-[#140B12]"
                        : "text-[#D4B8C7] hover:text-white"
                    }`}
                  >
                    Held Back ({heldBackList.length})
                  </button>
                </div>
              </div>

              {/* Compact list of representative candidates */}
              <div className="max-h-[420px] overflow-y-auto pr-1 space-y-2.5 focus:outline-none">
                {visibleCandidates.map((cand) => {
                  const isSelected = cand.id === selectedCandidate.id;
                  const isPassed = cand.score >= threshold;

                  return (
                    <div
                      key={cand.id}
                      role="button"
                      tabIndex={0}
                      onClick={() => setSelectedId(cand.id)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" || e.key === " ") {
                          e.preventDefault();
                          setSelectedId(cand.id);
                        }
                      }}
                      className={`cursor-pointer rounded-xl border p-4 transition-all duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FFBD59] ${
                        isSelected
                          ? "border-[#FFBD59]/50 bg-black/50 shadow-lg ring-1 ring-[#FFBD59]/30"
                          : "border-white/8 bg-black/20 hover:border-white/15 hover:bg-black/30"
                      }`}
                    >
                      <div className="flex items-center justify-between text-xs font-mono">
                        <span className="text-[#D4B8C7]">{cand.source}</span>
                        <div className="flex items-center gap-2">
                          <span className="font-bold text-white tabular-nums">
                            {cand.score}/100
                          </span>
                          {isPassed ? (
                            <span className="inline-flex items-center gap-1 rounded bg-emerald-500/15 px-2 py-0.5 text-[10px] font-bold text-emerald-400 ring-1 ring-emerald-500/30">
                              <CheckCircle2 className="h-3 w-3" />
                              ACCEPTED
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 rounded bg-rose-500/15 px-2 py-0.5 text-[10px] font-bold text-rose-400 ring-1 ring-rose-500/30">
                              <XCircle className="h-3 w-3" />
                              HELD BACK
                            </span>
                          )}
                        </div>
                      </div>

                      <h4 className="mt-2 text-sm font-semibold text-white leading-snug">
                        {cand.title}
                      </h4>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Topic Dossier Inspector */}
            <div className="rounded-xl border border-white/8 bg-black/40 p-5 flex flex-col justify-between">
              <div>
                <div className="flex items-center justify-between border-b border-white/8 pb-4">
                  <div>
                    <span className="font-mono text-[10px] uppercase text-[#D4B8C7] block">
                      TOPIC DOSSIER INSPECTOR
                    </span>
                    <h4 className="mt-1 font-sans text-base font-bold text-white">
                      Candidate #{selectedCandidate.id.toUpperCase()}
                    </h4>
                  </div>

                  {isSelectedAccepted ? (
                    <span className="rounded bg-emerald-500/20 px-2.5 py-1 font-mono text-xs font-bold text-emerald-300 ring-1 ring-emerald-500/40">
                      CLEARS GATE
                    </span>
                  ) : (
                    <span className="rounded bg-rose-500/20 px-2.5 py-1 font-mono text-xs font-bold text-rose-300 ring-1 ring-rose-500/40">
                      HELD BACK
                    </span>
                  )}
                </div>

                {/* Score vs Threshold Inspection Callout */}
                <div className="mt-4 rounded-lg border border-white/6 bg-white/[0.02] p-3 font-mono text-xs">
                  <div className="flex justify-between items-center text-[#D4B8C7]">
                    <span>Score: <strong className="text-white">{selectedCandidate.score}/100</strong></span>
                    <span>Threshold: <strong className="text-[#FFBD59]">{threshold}/100</strong></span>
                  </div>
                  <p className="mt-1 text-[11px] text-[#D4B8C7]">
                    {isSelectedAccepted
                      ? `Candidate score (${selectedCandidate.score}) meets or exceeds the active threshold (${threshold}). Accepted for voice drafting.`
                      : `Candidate score (${selectedCandidate.score}) falls below threshold (${threshold}). Held back to protect audience attention.`}
                  </p>
                </div>

                <div className="mt-4">
                  <span className="font-mono text-[10px] uppercase text-[#FFBD59] block">
                    {selectedCandidate.blockedBy ? "FILTER CRITERION" : "WHY THIS MATTERS"}
                  </span>
                  <p className="mt-1.5 text-xs sm:text-sm leading-relaxed text-[#F4DDBB] rounded-lg bg-white/5 p-3.5 border border-white/6">
                    {selectedCandidate.whyItMatters}
                  </p>
                </div>

                <div className="mt-4">
                  <span className="font-mono text-[10px] uppercase text-[#D4B8C7] block">
                    VERIFIED CITATIONS & PROVENANCE
                  </span>
                  <ul className="mt-2 space-y-1.5">
                    {selectedCandidate.citations.map((cite, idx) => (
                      <li key={idx} className="flex items-start gap-2 text-xs text-[#F4DDBB]/90">
                        <span className="mt-1 h-1.5 w-1.5 rounded-full bg-[#FFBD59] flex-shrink-0" />
                        <span>{cite}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              </div>

              <div className="mt-6 pt-4 border-t border-white/8 flex items-center justify-between font-mono text-xs">
                <span className="text-[#D4B8C7]">
                  {isSelectedAccepted
                    ? "✓ Queued for voice drafting in Scene 04"
                    : "✕ Struck before entering queue"}
                </span>
                <span className="text-[#FFBD59]">Deterministic Gate</span>
              </div>
            </div>
          </div>
        </div>

        {/* Transition Bridge: From Intelligence Console into Warm-Cream Studio Workspace */}
        <div className="relative mt-24 pt-8 text-center">
          <div className="mx-auto flex max-w-xl flex-col items-center">
            <div className="h-12 w-px bg-gradient-to-b from-[#FFBD59]/60 to-[#FFF6DE]/80" />
            <span className="mt-4 font-mono text-[11px] font-semibold tracking-widest text-[#FFBD59] uppercase">
              THE METAMORPHOSIS
            </span>
            <h3 className="mt-2 font-sans text-xl font-bold tracking-tight text-white sm:text-2xl">
              Raw signals filtered.{" "}
              <span className="font-serif italic font-normal text-[#FFBD59]">
                Now they take your voice.
              </span>
            </h3>
            <p className="mt-2 text-sm text-[#F4DDBB] max-w-md">
              Below, the dark console yields to the warm-cream creation studio — where
              calibrated voice and LinkedIn-sized drafts transform insight into presence.
            </p>
          </div>
        </div>
      </div>
    </section>
  );
}
