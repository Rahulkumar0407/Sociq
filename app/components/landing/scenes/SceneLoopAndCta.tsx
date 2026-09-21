"use client";

import { motion, useReducedMotion } from "motion/react";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { MOTION_TIERS } from "@/app/components/ui/sociq-primitives";
import { landingLoop, landingNav } from "@/content/landing";

/**
 * The loop, drawn from the logo's DNA: three parallel fold-curves like the
 * S-mark's interlocking ribbons, with a pulse endlessly traveling the main
 * fold through Persona → Notice → Create → Publish.
 */
const FOLD_MAIN =
  "M80,170 C220,70 360,70 400,170 C440,270 580,270 720,170";
const FOLD_UP =
  "M80,148 C220,48 360,48 400,148 C440,248 580,248 720,148";
const FOLD_DOWN =
  "M80,192 C220,92 360,92 400,192 C440,292 580,292 720,192";

const NODE_COORDS = [
  { x: 80, y: 170, above: false },
  { x: 277, y: 95, above: true },
  { x: 522, y: 245, above: false },
  { x: 720, y: 170, above: true },
];

export default function SceneLoopAndCta() {
  const reduce = useReducedMotion();
  return (
    <section
      id="scene-loop"
      className="py-16 sm:py-24 lg:py-36 px-4 sm:px-6 lg:px-12 max-w-[1360px] mx-auto w-full relative overflow-visible"
    >
      {/* ─── Part 1: The continuing loop ─── */}
      <div className="max-w-3xl mb-10 sm:mb-14">
        <motion.span
          initial={reduce ? false : { opacity: 0, y: 10 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, amount: 0.15 }}
          transition={MOTION_TIERS.fast}
          className="flex items-center gap-3 text-xs font-body font-bold tracking-[0.22em] uppercase text-[var(--land-soft)] dark:text-[var(--land-accent)] mb-5"
        >
          <span className="h-[2px] w-7 bg-gradient-to-r from-[#FFC24B] to-[#F4664D]" aria-hidden="true" />
          {landingLoop.eyebrow}
        </motion.span>

        <motion.h2
          initial={reduce ? false : { opacity: 0, y: 16, filter: "blur(10px)" }}
          whileInView={{ opacity: 1, y: 0, filter: "blur(0px)" }}
          viewport={{ once: true, amount: 0.15 }}
          transition={MOTION_TIERS.medium}
          className="font-display font-bold sociq-display-lg text-4xl sm:text-6xl lg:text-7xl text-[var(--land-ink)] dark:text-[var(--land-ink)]"
        >
          {landingLoop.titleA}
          <span className="block">
            {landingLoop.titleLine2a}
            <span className="bg-gradient-to-r from-[var(--land-ink)] to-[var(--land-accent)] dark:from-[var(--land-accent)] dark:to-[var(--land-ember)] bg-clip-text text-transparent">
              {landingLoop.titleAccent}
            </span>
          </span>
        </motion.h2>

        <motion.p
          initial={reduce ? false : { opacity: 0, y: 14 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, amount: 0.15 }}
          transition={{ ...MOTION_TIERS.medium, delay: 0.1 }}
          className="font-body text-base sm:text-lg text-[var(--land-soft)] dark:text-[var(--land-soft)] font-normal leading-relaxed text-pretty max-w-xl mt-5"
        >
          {landingLoop.sub}
        </motion.p>
      </div>

      {/* Loop figure */}
      <motion.div
        initial={reduce ? false : { opacity: 0 }}
        whileInView={{ opacity: 1 }}
        viewport={{ once: true, amount: 0.15 }}
        transition={{ duration: 0.8 }}
        className="w-full max-w-4xl mx-auto"
      >
        <svg
          viewBox="0 0 800 340"
          fill="none"
          className="w-full h-auto overflow-visible"
          role="img"
          aria-label="The SOCIQ loop: persona, notice, create, publish, repeating"
        >
          <defs>
            <linearGradient id="sociq-loop-grad" x1="80" y1="0" x2="720" y2="0" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#FFC24B" />
              <stop offset="50%" stopColor="#F4664D" />
              <stop offset="100%" stopColor="#8A2E5E" />
            </linearGradient>
          </defs>

          {/* Fold layers — the logo's interlocking ribbons, abstracted */}
          <motion.path
            d={FOLD_UP}
            stroke="#F4664D"
            strokeOpacity="0.25"
            strokeWidth="10"
            strokeLinecap="round"
            initial={reduce ? false : { pathLength: 0 }}
            whileInView={{ pathLength: 1 }}
            viewport={{ once: true, amount: 0.15 }}
            transition={{ duration: 2, ease: [0.16, 1, 0.3, 1] }}
          />
          <motion.path
            d={FOLD_DOWN}
            stroke="#8A2E5E"
            strokeOpacity="0.18"
            strokeWidth="10"
            strokeLinecap="round"
            initial={reduce ? false : { pathLength: 0 }}
            whileInView={{ pathLength: 1 }}
            viewport={{ once: true, amount: 0.15 }}
            transition={{ duration: 2, ease: [0.16, 1, 0.3, 1], delay: 0.15 }}
          />
          {/* Main fold */}
          <motion.path
            d={FOLD_MAIN}
            stroke="url(#sociq-loop-grad)"
            strokeWidth="3"
            strokeLinecap="round"
            initial={reduce ? false : { pathLength: 0 }}
            whileInView={{ pathLength: 1 }}
            viewport={{ once: true, amount: 0.15 }}
            transition={{ duration: 2.2, ease: [0.16, 1, 0.3, 1] }}
          />
          {/* Traveling pulse — always rendered so SSR and client match;
              hidden (not unmounted) under prefers-reduced-motion. */}
          <circle r="7" fill="#F4664D" className="motion-reduce:hidden">
            <animateMotion dur="9s" repeatCount="indefinite" path={FOLD_MAIN} />
          </circle>

          {/* Nodes */}
          {landingLoop.nodes.map((label, i) => {
            const node = NODE_COORDS[i];
            return (
              <g key={label}>
                <circle
                  cx={node.x}
                  cy={node.y}
                  r="9"
                   className="fill-[var(--land-ondeep)] dark:fill-[var(--land-deep)] stroke-[var(--land-accent)] dark:stroke-[var(--land-accent)]"
                  strokeWidth="3"
                />
                <text
                  x={node.x}
                  y={node.y + (node.above ? -22 : 30)}
                  textAnchor="middle"
                  className="fill-[var(--land-ink)] dark:fill-[var(--land-ink)] font-display"
                  fontSize="19"
                  fontWeight="700"
                >
                  {label}
                </text>
                <text
                  x={node.x}
                  y={node.y + (node.above ? -38 : 46)}
                  textAnchor="middle"
                   className="fill-[var(--land-soft)] dark:fill-[var(--land-soft)]"
                  fontSize="11"
                  fontWeight="700"
                  letterSpacing="2"
                >
                  0{i + 1}
                </text>
              </g>
            );
          })}
        </svg>
      </motion.div>

      {/* ─── What happens next ─── */}
      <motion.ol
        initial={reduce ? false : { opacity: 0, y: 16 }}
        whileInView={{ opacity: 1, y: 0 }}
        viewport={{ once: true, amount: 0.15 }}
        transition={MOTION_TIERS.medium}
        className="w-full max-w-4xl mx-auto grid grid-cols-1 sm:grid-cols-3 gap-4 mt-12 sm:mt-16"
        aria-label="What happens next"
      >
        {landingLoop.nextSteps.map((step, i) => (
          <li
            key={step}
            className="rounded-2xl border border-[#8A2E5E]/15 bg-[#FFFDF7]/70 px-5 py-4 dark:border-white/10 dark:bg-white/[0.03]"
          >
            <span className="block text-xs font-body font-bold tracking-[0.18em] text-[var(--land-soft)] dark:text-[var(--land-accent)] mb-1">
              0{i + 1}
            </span>
            <span className="block font-body text-sm font-normal text-[var(--land-ink)] dark:text-[var(--land-soft)] leading-relaxed">
              {step}
            </span>
          </li>
        ))}
      </motion.ol>
      <p className="text-center text-sm font-body font-normal text-[var(--land-soft)] dark:text-[var(--land-soft)] mt-5">
        {landingLoop.modeLine}
      </p>

      {/* ─── Part 2: closing invitation ─── */}
      <motion.div
        initial={reduce ? false : { opacity: 0, y: 24 }}
        whileInView={{ opacity: 1, y: 0 }}
        viewport={{ once: true, amount: 0.15 }}
        transition={MOTION_TIERS.medium}
        className="text-center max-w-3xl mx-auto flex flex-col items-center pt-14 sm:pt-20"
      >
        <h3 className="font-body font-bold tracking-tight text-4xl sm:text-6xl text-[var(--land-ink)] dark:text-[var(--land-ink)] mb-5">
          {landingLoop.closingTitleA}
          <span className="block">
            {landingLoop.closingLine2a}
            <span className="bg-gradient-to-r from-[var(--land-ink)] to-[var(--land-accent)] dark:from-[var(--land-accent)] dark:to-[var(--land-ember)] bg-clip-text text-transparent">
              {landingLoop.closingAccent}
            </span>
            {landingLoop.closingLine2b}
          </span>
        </h3>

        <p className="font-body text-base sm:text-lg text-[var(--land-soft)] dark:text-[var(--land-soft)] font-normal leading-relaxed text-pretty mb-8 max-w-lg">
          {landingLoop.closingSub}
        </p>

        <div className="flex flex-col sm:flex-row items-center justify-center gap-4 w-full sm:w-auto">
          <Link
            href={landingNav.loginHref}
            className="w-full sm:w-auto inline-flex items-center justify-center gap-3 px-10 py-4 rounded-full font-body text-sm font-bold tracking-wide text-[var(--land-onaccent)] bg-[var(--land-accent)] dark:bg-white dark:text-[var(--land-deep)] shadow-lg shadow-[#8A2E5E]/25 dark:shadow-black/30 transition-all duration-200 hover:bg-[var(--land-ink)] dark:hover:bg-[var(--land-accent)] hover:scale-[1.03] active:scale-[0.98] cursor-pointer focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[var(--land-accent)] dark:focus-visible:ring-[var(--land-accent)]"
          >
            <span>{landingLoop.closingCta}</span>
            <ArrowRight className="w-4 h-4" />
          </Link>

          <Link
            href={landingNav.loginHref}
            className="w-full sm:w-auto inline-flex items-center justify-center px-6 py-4 rounded-full font-body text-sm font-bold text-[var(--land-soft)] dark:text-[var(--land-soft)] hover:text-[var(--land-ink)] dark:hover:text-[var(--land-ink)] transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--land-accent)]/50"
          >
            <span>{landingLoop.closingSecondary}</span>
          </Link>
        </div>

        <p className="mt-6 text-xs font-body font-normal text-[var(--land-soft)] dark:text-[var(--land-soft)]">
          {landingLoop.closingMicro}
        </p>
      </motion.div>
    </section>
  );
}
