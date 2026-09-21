"use client";

import { motion } from "motion/react";
import { MOTION_TIERS } from "@/app/components/ui/sociq-primitives";

export default function ScenePersona() {
  return (
    <section
      id="scene-persona"
      className="py-24 sm:py-36 px-4 sm:px-6 lg:px-12 max-w-[1360px] mx-auto w-full relative overflow-visible"
    >
      {/* ─── Mode D: Split Editorial Layout (Left: Perspective Philosophy, Right: Sculptural Identity Object) ─── */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 lg:gap-16 items-center w-full">
        {/* Left Column: Editorial Statement on Perspective & Voice (6 cols) */}
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, margin: "-60px" }}
          transition={MOTION_TIERS.medium}
          className="lg:col-span-6 flex flex-col items-start max-w-xl"
        >
          <span className="text-[11px] font-body font-bold tracking-[0.2em] uppercase text-[#8A2E5E] dark:text-[#FFC24B] mb-4">
            Scene 01 · The Identity
          </span>

          <h2 className="font-display text-3xl sm:text-5xl font-semibold tracking-[-0.03em] text-[#2B0F20] dark:text-white leading-[1.12] mb-6">
            Your perspective,{" "}
            <span className="text-[#8A2E5E] dark:text-[#FFC24B] font-light block sm:inline">
              calibrated once.
            </span>
          </h2>

          <p className="font-body text-base sm:text-lg text-[#522541] dark:text-slate-300 font-normal leading-relaxed mb-6">
            Generic AI produces generic noise. SOCIQ encodes your specific worldview,
            calibrated vocabulary, and editorial guardrails into a dedicated persona.
          </p>

          <p className="font-body text-sm sm:text-base text-[#522541]/80 dark:text-slate-400 font-normal leading-relaxed">
            Every thought generated reflects your personal taste. No unapproved hallucinations.
            Full human-in-the-loop governance whenever you choose.
          </p>
        </motion.div>

        {/* Right Column: Sculptural Identity Object (6 cols) */}
        <motion.div
          initial={{ opacity: 0, scale: 0.96 }}
          whileInView={{ opacity: 1, scale: 1 }}
          viewport={{ once: true, margin: "-60px" }}
          transition={MOTION_TIERS.slow}
          className="lg:col-span-6 flex justify-center lg:justify-end"
        >
          {/* Identity Object */}
          <div className="relative w-full max-w-lg p-8 sm:p-10 rounded-[32px] bg-gradient-to-b from-[#FFFDF7]/90 to-[#FFF6DE]/50 dark:from-white/08 dark:to-white/02 border border-[#8A2E5E]/15 dark:border-white/10 shadow-xl shadow-[#8A2E5E]/05 backdrop-blur-md">
            {/* Header: SOCIQ Brand Ribbon Knot */}
            <div className="flex items-center justify-between pb-6 mb-6 border-b border-[#8A2E5E]/10 dark:border-white/08">
              <span className="font-display font-bold tracking-tight text-xl text-[#2B0F20] dark:text-white">
                SOCIQ
              </span>
              <span className="text-[10px] font-body font-bold tracking-[0.25em] uppercase text-[#8A2E5E] dark:text-[#FFC24B]">
                Your AI Persona
              </span>
            </div>

            {/* Core Voice Signatures */}
            <div className="flex flex-col gap-5">
              <div>
                <span className="text-[10px] font-body uppercase font-bold tracking-wider text-[#8A2E5E]/70 dark:text-slate-400 block mb-1">
                  Calibrated Voice
                </span>
                <span className="font-display text-2xl font-bold text-[#2B0F20] dark:text-white">
                  Curious · Clear · Direct
                </span>
              </div>

              <div>
                <span className="text-[10px] font-body uppercase font-bold tracking-wider text-[#8A2E5E]/70 dark:text-slate-400 block mb-2">
                  Domain Frequency Spectrum
                </span>
                <div className="flex flex-wrap gap-2">
                  {["AI & Autonomous Systems", "Software Architecture", "Creator Economy", "Venture & Tech"].map((topic) => (
                    <span
                      key={topic}
                      className="px-3.5 py-1 rounded-full text-xs font-body font-medium bg-[#8A2E5E]/08 dark:bg-white/08 text-[#2B0F20] dark:text-white border border-[#8A2E5E]/12 dark:border-white/10"
                    >
                      {topic}
                    </span>
                  ))}
                </div>
              </div>

              <div className="pt-4 border-t border-[#8A2E5E]/10 dark:border-white/08 flex items-center justify-between text-xs font-body">
                <span className="text-[#522541] dark:text-slate-300">
                  Continuous Calibration
                </span>
                <span className="text-emerald-600 dark:text-emerald-400 font-bold flex items-center gap-1.5">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                  Active 24/7
                </span>
              </div>
            </div>
          </div>
        </motion.div>
      </div>

      {/* Connective Flow Thread into Scene 02 */}
      <div className="w-full flex justify-center mt-16 sm:mt-24">
        <div className="w-px h-16 bg-gradient-to-b from-[#8A2E5E]/30 via-[#FFC24B]/50 to-transparent relative overflow-hidden">
          <motion.div
            animate={{ y: ["-100%", "100%"] }}
            transition={{ repeat: Infinity, duration: 2.5, ease: "easeInOut" }}
            className="w-full h-1/2 bg-[#FFC24B]"
          />
        </div>
      </div>
    </section>
  );
}
