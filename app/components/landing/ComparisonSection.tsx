"use client";

import React from "react";
import { X, Check } from "lucide-react";

/**
 * ComparisonSection — concise versus block (Re UI compare pattern,
 * custom-built with SOCIQ tokens; no new dependency).
 *
 * Source: design-intelligence/components/re-ui/compare.md
 * ("versus sections… as a feature matrix, a card beside a plain list";
 * 4 variants; MIT). Runner-up: shadcn-studio/shadcn-compare-block.md.
 * Left = plain checklist (the manual grind), right = framed card (SOCIQ).
 * Copy is product truth, not invented proof.
 */
const MANUAL = [
  "Mornings lost scouring feeds, repos and newsletters",
  "Good ideas stall in drafts, never structured",
  "Same thesis rewritten by hand for every channel",
  "Manual paste-and-tab publishing, weeks of silence",
];

const SOCIQ = [
  "20 signals scored per cycle, 75/100 gate holds back noise",
  "Drafts arrive in your calibrated voice, grounded receipts",
  "One idea, sized for LinkedIn: a 3,000-character budget. X and Instagram Coming Soon.",
  "Review-first queue, 1-click copy, cadence guardrails",
  "Memory dedupes angles across a 7-day window",
];

export default function ComparisonSection() {
  return (
    <section
      id="comparison"
      className="relative border-t border-white/8 bg-[#0E070D] px-4 py-24 sm:px-6 sm:py-28 lg:px-8"
    >
      <div className="mx-auto max-w-[1120px]">
        <div className="mx-auto max-w-[640px] text-center">
          <span className="inline-flex items-center rounded-full border border-white/10 bg-white/5 px-3.5 py-1 font-mono text-[11px] font-semibold tracking-wider text-[#D4B8C7] uppercase">
            Why SOCIQ
          </span>
          <h2 className="mt-4 font-sans text-3xl font-extrabold tracking-[-0.035em] text-white sm:text-4xl lg:text-5xl">
            The grind,{" "}
            <span className="font-serif font-normal italic text-[#FFBD59]">
              versus the engine.
            </span>
          </h2>
        </div>

        <div className="mx-auto mt-12 grid max-w-[960px] gap-5 md:grid-cols-2">
          <div className="rounded-2xl border border-white/8 p-6 sm:p-7">
            <h3 className="font-mono text-xs font-bold tracking-wider text-[#D4B8C7] uppercase">
              The manual reality
            </h3>
            <ul className="mt-5 space-y-3.5">
              {MANUAL.map((t) => (
                <li key={t} className="flex items-start gap-3 text-sm leading-relaxed text-[#D4B8C7]">
                  <X className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" aria-hidden="true" />
                  <span>{t}</span>
                </li>
              ))}
            </ul>
          </div>

          <div className="rounded-2xl border border-[#FFBD59]/25 bg-[#1A0D18]/90 p-6 shadow-[0_20px_60px_-20px_rgba(255,189,89,0.25)] sm:p-7">
            <h3 className="font-mono text-xs font-bold tracking-wider text-[#FFBD59] uppercase">
              The SOCIQ paradigm
            </h3>
            <ul className="mt-5 space-y-3.5">
              {SOCIQ.map((t) => (
                <li key={t} className="flex items-start gap-3 text-sm leading-relaxed text-white">
                  <Check className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" aria-hidden="true" />
                  <span>{t}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </div>
    </section>
  );
}
