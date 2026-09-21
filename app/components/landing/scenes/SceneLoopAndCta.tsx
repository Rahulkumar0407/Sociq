"use client";

import { motion } from "motion/react";
import Link from "next/link";
import { ArrowRight, RefreshCw } from "lucide-react";
import { MOTION_TIERS } from "@/app/components/ui/sociq-primitives";

export default function SceneLoopAndCta() {
  return (
    <section
      id="scene-loop"
      className="py-24 sm:py-36 px-4 sm:px-6 lg:px-12 max-w-[1360px] mx-auto w-full relative overflow-visible"
    >
      {/* ─── Part 1: The Continuous Product Loop ─── */}
      <div className="flex flex-col items-center text-center max-w-3xl mx-auto mb-20 sm:mb-28">
        <motion.span
          initial={{ opacity: 0, y: 10 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true }}
          transition={MOTION_TIERS.fast}
          className="text-[11px] font-body font-bold tracking-[0.2em] uppercase text-[#8A2E5E] dark:text-[#FFC24B] mb-3"
        >
          Continuous Loop
        </motion.span>

        <motion.h2
          initial={{ opacity: 0, y: 16 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true }}
          transition={MOTION_TIERS.medium}
          className="font-display text-3xl sm:text-5xl lg:text-6xl font-semibold tracking-[-0.03em] text-[#2B0F20] dark:text-white leading-[1.12] mb-4"
        >
          Every post feeds back{" "}
          <span className="text-[#8A2E5E] dark:text-[#FFC24B] font-light">
            into your voice.
          </span>
        </motion.h2>

        <motion.p
          initial={{ opacity: 0, y: 14 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true }}
          transition={{ ...MOTION_TIERS.medium, delay: 0.1 }}
          className="font-body text-base sm:text-lg text-[#522541] dark:text-slate-300 font-normal leading-relaxed max-w-xl mb-10"
        >
          SOCIQ isn&apos;t a one-way generator. Every audience signal and publication outcome
          refines your persona&apos;s judgment, creating compounding relevance over time.
        </motion.p>

        {/* Circular Loop Graphic: 4 Beats Flowing Smoothly */}
        <div className="flex flex-wrap items-center justify-center gap-3 sm:gap-6 text-xs sm:text-sm font-body font-semibold">
          <div className="flex items-center gap-2 text-[#2B0F20] dark:text-white">
            <span className="w-6 h-6 rounded-full bg-[#8A2E5E]/10 dark:bg-white/10 flex items-center justify-center text-[11px] font-bold text-[#8A2E5E] dark:text-[#FFC24B]">
              1
            </span>
            <span>Persona</span>
          </div>
          <span className="text-[#8A2E5E]/40">&rarr;</span>
          <div className="flex items-center gap-2 text-[#2B0F20] dark:text-white">
            <span className="w-6 h-6 rounded-full bg-[#8A2E5E]/10 dark:bg-white/10 flex items-center justify-center text-[11px] font-bold text-[#8A2E5E] dark:text-[#FFC24B]">
              2
            </span>
            <span>Discovers</span>
          </div>
          <span className="text-[#8A2E5E]/40">&rarr;</span>
          <div className="flex items-center gap-2 text-[#2B0F20] dark:text-white">
            <span className="w-6 h-6 rounded-full bg-[#8A2E5E]/10 dark:bg-white/10 flex items-center justify-center text-[11px] font-bold text-[#8A2E5E] dark:text-[#FFC24B]">
              3
            </span>
            <span>Creates</span>
          </div>
          <span className="text-[#8A2E5E]/40">&rarr;</span>
          <div className="flex items-center gap-2 text-[#2B0F20] dark:text-white">
            <span className="w-6 h-6 rounded-full bg-[#8A2E5E]/10 dark:bg-white/10 flex items-center justify-center text-[11px] font-bold text-[#8A2E5E] dark:text-[#FFC24B]">
              4
            </span>
            <span>Publishes</span>
          </div>
          <span className="text-[#8A2E5E]/40">&rarr;</span>
          <div className="flex items-center gap-1.5 text-[#8A2E5E] dark:text-[#FFC24B]">
            <RefreshCw className="w-3.5 h-3.5 animate-spin" style={{ animationDuration: "8s" }} />
            <span>Refines Persona</span>
          </div>
        </div>
      </div>

      {/* ─── Part 2: Mode F: Minimal High-Contrast Closing Invitation ─── */}
      <motion.div
        initial={{ opacity: 0, y: 24 }}
        whileInView={{ opacity: 1, y: 0 }}
        viewport={{ once: true }}
        transition={MOTION_TIERS.medium}
        className="text-center max-w-2xl mx-auto flex flex-col items-center pt-8 border-t border-[#8A2E5E]/15 dark:border-white/10"
      >
        <h3 className="font-display text-3xl sm:text-5xl font-semibold text-[#2B0F20] dark:text-white tracking-[-0.03em] leading-tight mb-4">
          Ready to give your ideas a voice that never tires?
        </h3>

        <p className="font-body text-base sm:text-lg text-[#522541] dark:text-slate-300 font-normal leading-relaxed mb-8 max-w-lg">
          Calibrate your persona in two minutes. Start turning technical discourse into consistent multi-platform presence.
        </p>

        <div className="flex flex-col sm:flex-row items-center justify-center gap-4 w-full sm:w-auto">
          <Link
            href="/auth/login"
            className="w-full sm:w-auto inline-flex items-center justify-center gap-3 px-8 py-4 rounded-full font-body text-sm font-semibold tracking-wide text-[#2B0F20] bg-gradient-to-r from-[#FFC24B] to-[#F4664D] hover:opacity-95 shadow-xl shadow-[#FFC24B]/25 transition-transform duration-200 active:scale-[0.98] cursor-pointer"
          >
            <span>Create your persona</span>
            <ArrowRight className="w-4 h-4" />
          </Link>

          <Link
            href="/auth/login"
            className="w-full sm:w-auto inline-flex items-center justify-center px-6 py-4 rounded-full font-body text-sm font-medium text-[#522541] dark:text-slate-300 hover:text-[#2B0F20] dark:hover:text-white transition-colors cursor-pointer"
          >
            <span>Sign in to existing account &rarr;</span>
          </Link>
        </div>
      </motion.div>
    </section>
  );
}
