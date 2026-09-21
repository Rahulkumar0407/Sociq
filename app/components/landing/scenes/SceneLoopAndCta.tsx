"use client";

import { motion, useReducedMotion } from "motion/react";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { MOTION_TIERS } from "@/app/components/ui/sociq-primitives";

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

const NODES = [
  { x: 80, y: 170, label: "Persona", above: false },
  { x: 277, y: 95, label: "Notice", above: true },
  { x: 522, y: 245, label: "Create", above: false },
  { x: 720, y: 170, label: "Publish", above: true },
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
          initial={{ opacity: 0, y: 10 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true }}
          transition={MOTION_TIERS.fast}
          className="flex items-center gap-3 text-[11px] font-body font-bold tracking-[0.22em] uppercase text-[#8A2E5E] dark:text-[#FFC24B] mb-5"
        >
          <span className="h-[2px] w-7 bg-gradient-to-r from-[#FFC24B] to-[#F4664D]" aria-hidden="true" />
          05 — The Loop
        </motion.span>

        <motion.h2
          initial={{ opacity: 0, y: 16, filter: "blur(10px)" }}
          whileInView={{ opacity: 1, y: 0, filter: "blur(0px)" }}
          viewport={{ once: true }}
          transition={MOTION_TIERS.medium}
          className="font-display text-4xl sm:text-6xl lg:text-7xl font-bold tracking-[-0.04em] text-[#2B0F20] dark:text-white leading-[0.98]"
        >
          Every cycle
          <span className="block bg-gradient-to-r from-[#8A2E5E] to-[#F4664D] dark:from-[#FFC24B] dark:to-[#F4664D] bg-clip-text text-transparent">
            sharpens the next.
          </span>
        </motion.h2>

        <motion.p
          initial={{ opacity: 0, y: 14 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true }}
          transition={{ ...MOTION_TIERS.medium, delay: 0.1 }}
          className="font-body text-base sm:text-lg text-[#522541] dark:text-slate-300 font-normal leading-relaxed max-w-xl mt-5"
        >
          What lands — and what doesn&apos;t — tunes your persona&apos;s
          judgment,{" "}
          <strong className="font-bold text-[#2B0F20] dark:text-white">
            so relevance compounds.
          </strong>
        </motion.p>
      </div>

      {/* Loop figure */}
      <motion.div
        initial={{ opacity: 0 }}
        whileInView={{ opacity: 1 }}
        viewport={{ once: true, margin: "-80px" }}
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
            initial={{ pathLength: 0 }}
            whileInView={{ pathLength: 1 }}
            viewport={{ once: true }}
            transition={{ duration: 2, ease: [0.16, 1, 0.3, 1] }}
          />
          <motion.path
            d={FOLD_DOWN}
            stroke="#8A2E5E"
            strokeOpacity="0.18"
            strokeWidth="10"
            strokeLinecap="round"
            initial={{ pathLength: 0 }}
            whileInView={{ pathLength: 1 }}
            viewport={{ once: true }}
            transition={{ duration: 2, ease: [0.16, 1, 0.3, 1], delay: 0.15 }}
          />
          {/* Main fold */}
          <motion.path
            d={FOLD_MAIN}
            stroke="url(#sociq-loop-grad)"
            strokeWidth="3"
            strokeLinecap="round"
            initial={{ pathLength: 0 }}
            whileInView={{ pathLength: 1 }}
            viewport={{ once: true }}
            transition={{ duration: 2.2, ease: [0.16, 1, 0.3, 1] }}
          />
          {!reduce && (
            <circle r="7" fill="#F4664D">
              <animateMotion dur="9s" repeatCount="indefinite" path={FOLD_MAIN} />
            </circle>
          )}

          {/* Nodes */}
          {NODES.map((node, i) => (
            <g key={node.label}>
              <circle
                cx={node.x}
                cy={node.y}
                r="9"
                className="fill-[#FFFDF7] dark:fill-[#121620] stroke-[#8A2E5E] dark:stroke-[#FFC24B]"
                strokeWidth="3"
              />
              <text
                x={node.x}
                y={node.y + (node.above ? -22 : 30)}
                textAnchor="middle"
                className="fill-[#2B0F20] dark:fill-white font-display"
                fontSize="19"
                fontWeight="700"
              >
                {node.label}
              </text>
              <text
                x={node.x}
                y={node.y + (node.above ? -38 : 46)}
                textAnchor="middle"
                className="fill-[#8A2E5E]/60 dark:fill-slate-500"
                fontSize="11"
                fontWeight="700"
                letterSpacing="2"
              >
                0{i + 1}
              </text>
            </g>
          ))}
        </svg>
      </motion.div>

      {/* ─── Part 2: closing invitation ─── */}
      <motion.div
        initial={{ opacity: 0, y: 24 }}
        whileInView={{ opacity: 1, y: 0 }}
        viewport={{ once: true }}
        transition={MOTION_TIERS.medium}
        className="text-center max-w-3xl mx-auto flex flex-col items-center pt-14 sm:pt-20"
      >
        <h3 className="font-display text-4xl sm:text-6xl font-bold text-[#2B0F20] dark:text-white tracking-[-0.04em] leading-[0.98] mb-5">
          Give your ideas
          <span className="block bg-gradient-to-r from-[#2B0F20] to-[#8A2E5E] dark:from-[#FFC24B] dark:to-[#F4664D] bg-clip-text text-transparent">
            a voice that never tires.
          </span>
        </h3>

        <p className="font-body text-base sm:text-lg text-[#522541] dark:text-slate-300 font-normal leading-relaxed mb-8 max-w-lg">
          Describe yourself in minutes. SOCIQ starts finding ideas and
          drafting posts{" "}
          <strong className="font-bold text-[#2B0F20] dark:text-white">
            in your voice
          </strong>{" "}
          the same day.
        </p>

        <div className="flex flex-col sm:flex-row items-center justify-center gap-4 w-full sm:w-auto">
          <Link
            href="/auth/login"
            className="w-full sm:w-auto inline-flex items-center justify-center gap-3 px-10 py-4 rounded-full font-body text-sm font-bold tracking-wide text-[#2B0F20] bg-gradient-to-r from-[#FFC24B] to-[#F4664D] shadow-[inset_0_1px_1px_rgba(255,255,255,0.55),0_12px_28px_rgba(244,102,77,0.24)] transition-transform duration-200 hover:scale-[1.03] active:scale-[0.98] cursor-pointer focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#F4664D]/50"
          >
            <span>Create your persona</span>
            <ArrowRight className="w-4 h-4" />
          </Link>

          <Link
            href="/auth/login"
            className="w-full sm:w-auto inline-flex items-center justify-center px-6 py-4 rounded-full font-body text-sm font-semibold text-[#522541] dark:text-slate-300 hover:text-[#2B0F20] dark:hover:text-white transition-colors cursor-pointer"
          >
            <span>Sign in to existing account &rarr;</span>
          </Link>
        </div>

        <p className="mt-6 text-[11px] font-body text-[#8A2E5E]/60 dark:text-slate-500">
          Set up in minutes · You approve everything
        </p>
      </motion.div>
    </section>
  );
}
