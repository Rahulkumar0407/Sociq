"use client";

import { motion, useReducedMotion } from "motion/react";
import BlurFade from "@/app/components/ui/BlurFade";

export interface ChannelBranchData {
  id: string;
  platform: "LinkedIn" | "X" | "Instagram";
  headline: string;
  body: string;
  slides?: readonly string[];
  meta: string;
  fillPct: number;
}

interface ChannelBranchProps {
  centralThought: string;
  branches: readonly ChannelBranchData[];
}

const DOT: Record<string, string> = {
  LinkedIn: "bg-[#0A66C2]",
  Instagram: "bg-[#E1306C]",
  X: "bg-[#2B0F20] dark:bg-white",
};

const EASE = [0.16, 1, 0.3, 1] as const;

/**
 * ChannelBranch — one thought, three native destinations.
 *
 * The central thought stays visually connected (stem + branching SVG
 * threads) while each channel behaves differently: LinkedIn expands with
 * context, X compresses to a dense hook, Instagram reorganizes into
 * structured visual beats. Open rules and dots — never cards.
 */
export default function ChannelBranch({ centralThought, branches }: ChannelBranchProps) {
  const reduce = useReducedMotion();

  return (
    <div>
      <BlurFade yOffset={12}>
        <p className="sociq-thought font-display font-bold text-2xl sm:text-4xl text-[var(--land-ink)] leading-snug max-w-4xl">
          “{centralThought}”
        </p>
      </BlurFade>

      {/* Trunk + branching threads keep every destination connected */}
      <div aria-hidden="true" className="mt-6 hidden sm:block">
        <svg viewBox="0 0 600 64" preserveAspectRatio="none" className="w-full h-14">
          {[
            "M300 0 V16",
            "M300 16 C 300 34, 100 30, 100 62",
            "M300 16 C 300 34, 300 44, 300 62",
            "M300 16 C 300 34, 500 30, 500 62",
          ].map((d, i) => (
            <motion.path
              key={d}
              d={d}
              fill="none"
              stroke="currentColor"
              strokeWidth="1.5"
              className="text-[#8A2E5E]/30 dark:text-white/20"
              initial={reduce ? false : { pathLength: 0, opacity: 0 }}
              whileInView={reduce ? undefined : { pathLength: 1, opacity: 1 }}
              viewport={{ once: true, margin: "-60px" }}
              transition={{ duration: 0.7, delay: i * 0.12, ease: EASE }}
            />
          ))}
        </svg>
      </div>
      <div aria-hidden="true" className="mt-6 sm:hidden">
        <span className="block w-px h-8 bg-[#8A2E5E]/30 dark:bg-white/20 mx-auto" />
      </div>

      <div className="mt-2 grid grid-cols-1 md:grid-cols-3 gap-8 md:gap-6">
        {branches.map((b, idx) => (
          <motion.div
            key={b.id}
            initial={reduce ? false : { opacity: 0, y: 20 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, margin: "-60px" }}
            transition={{ duration: 0.5, delay: idx * 0.1, ease: EASE }}
            className="border-t-2 border-[#8A2E5E]/25 dark:border-[#FFC24B]/40 pt-4"
          >
            <div className="flex items-center gap-1.5">
              <span className={`w-2 h-2 rounded-full ${DOT[b.platform]}`} />
              <p className="font-mono-tech text-[11px] uppercase tracking-[0.2em] text-[var(--land-ink)] font-bold">
                {b.platform}
              </p>
            </div>

            {b.platform === "LinkedIn" && (
              <div className="mt-3">
                <p className="font-display font-bold text-base text-[var(--land-ink)] leading-snug">
                  {b.headline}
                </p>
                <p className="mt-2 font-body text-sm text-[var(--land-ink)] leading-relaxed whitespace-pre-line">
                  {b.body}
                </p>
                <p className="mt-3 font-mono-tech text-[11px] text-[var(--land-soft)]">{b.meta}</p>
              </div>
            )}

            {b.platform === "X" && (
              <div className="mt-3">
                <p className="font-display font-bold text-xl text-[var(--land-ink)] leading-tight whitespace-pre-line">
                  {b.body}
                </p>
                <div
                  className="mt-3 h-1 rounded-full bg-[#8A2E5E]/10 dark:bg-white/10 overflow-hidden"
                  role="img"
                  aria-label={`${b.meta} characters used`}
                >
                  <motion.span
                    initial={false}
                    whileInView={{ scaleX: b.fillPct / 100 }}
                    viewport={{ once: true, margin: "-60px" }}
                    transition={{ duration: reduce ? 0 : 0.7, delay: 0.2, ease: EASE }}
                    className="block h-full w-full rounded-full bg-[#2B0F20] dark:bg-white origin-left"
                    style={{ transform: "scaleX(0)" }}
                  />
                </div>
                <p className="mt-2 font-mono-tech text-[11px] text-[var(--land-soft)]">{b.meta}</p>
              </div>
            )}

            {b.platform === "Instagram" && b.slides && (
              <div className="mt-3">
                <div className="flex flex-col">
                  {b.slides.map((s, i) => (
                    <motion.p
                      key={s}
                      initial={reduce ? false : { opacity: 0, x: -8 }}
                      whileInView={{ opacity: 1, x: 0 }}
                      viewport={{ once: true, margin: "-60px" }}
                      transition={{ duration: 0.4, delay: 0.15 + i * 0.08, ease: EASE }}
                      className={`font-display font-bold text-sm text-[var(--land-ink)] py-1.5 ${
                        i > 0 ? "border-t border-[#8A2E5E]/10 dark:border-white/10" : ""
                      }`}
                    >
                      <span className="font-mono-tech text-[10px] text-[#E1306C] font-bold mr-2">
                        {String(i + 1).padStart(2, "0")}
                      </span>
                      {s.replace(/^\d+\s*\/\s*/, "")}
                    </motion.p>
                  ))}
                </div>
                <p className="mt-2 font-body text-xs text-[var(--land-soft)] leading-relaxed">
                  {b.body}
                </p>
                <p className="mt-2 font-mono-tech text-[11px] text-[var(--land-soft)]">{b.meta}</p>
              </div>
            )}
          </motion.div>
        ))}
      </div>
    </div>
  );
}
