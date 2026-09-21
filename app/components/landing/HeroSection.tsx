"use client";

import { motion } from "motion/react";
import { ArrowDown, ArrowRight } from "lucide-react";
import Link from "next/link";
import { MOTION_TIERS } from "@/app/components/ui/sociq-primitives";

export default function HeroSection() {
  return (
    <section
      id="overview"
      className="relative min-h-[92vh] flex flex-col justify-center pt-32 sm:pt-40 pb-20 sm:pb-28 px-4 sm:px-6 lg:px-12 max-w-[1360px] mx-auto w-full overflow-visible"
    >
      {/* ─── Asymmetrical Editorial Grid (Left: Composed Typography, Right: Living Persona) ─── */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 lg:gap-8 items-center w-full z-10">
        {/* Left Column: Composed Editorial Headline & Invitation (7 cols) */}
        <div className="lg:col-span-7 flex flex-col items-start text-left max-w-2xl">
          {/* Subtle Brand Tag */}
          <motion.div
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ ...MOTION_TIERS.fast, delay: 0.05 }}
            className="inline-flex items-center gap-2.5 px-3 py-1 rounded-full bg-[#8A2E5E]/10 dark:bg-[#FFC24B]/15 border border-[#8A2E5E]/20 dark:border-[#FFC24B]/30 mb-6"
          >
            <span className="w-2 h-2 rounded-full bg-[#F4664D] animate-ping" />
            <span className="text-[11px] font-body font-bold tracking-[0.2em] uppercase text-[#8A2E5E] dark:text-[#FFC24B]">
              Autonomous Digital Presence
            </span>
          </motion.div>

          {/* Asymmetrical Composed Headline (Clash Display) */}
          <motion.h1
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ ...MOTION_TIERS.medium, delay: 0.15 }}
            className="font-display text-4xl sm:text-6xl lg:text-7xl font-semibold tracking-[-0.03em] text-[#2B0F20] dark:text-white leading-[1.08] mb-6"
          >
            Create an AI persona{" "}
            <span className="block text-[#8A2E5E] dark:text-[#FFC24B] font-light italic sm:not-italic">
              that keeps creating.
            </span>
          </motion.h1>

          {/* Unhurried Supporting Narrative (Satoshi) */}
          <motion.p
            initial={{ opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ ...MOTION_TIERS.medium, delay: 0.28 }}
            className="font-body text-base sm:text-lg lg:text-xl text-[#522541] dark:text-slate-300 font-normal leading-relaxed max-w-xl mb-10"
          >
            SOCIQ observes technical discourse, distills ideas in your distinct voice,
            and autonomously publishes across your channels. No blank prompts. No creative fatigue.
          </motion.p>

          {/* Action CTAs */}
          <motion.div
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ ...MOTION_TIERS.medium, delay: 0.38 }}
            className="flex flex-col sm:flex-row items-stretch sm:items-center gap-4 w-full sm:w-auto"
          >
            <Link
              href="/auth/login"
              className="inline-flex items-center justify-center gap-3 px-8 py-4 rounded-full font-body text-sm font-semibold tracking-wide text-[#2B0F20] bg-gradient-to-r from-[#FFC24B] to-[#F4664D] hover:opacity-95 shadow-lg shadow-[#FFC24B]/20 transition-transform duration-200 active:scale-[0.98] cursor-pointer"
            >
              <span>Create your persona</span>
              <ArrowRight className="w-4 h-4" />
            </Link>

            <a
              href="#scene-persona"
              className="inline-flex items-center justify-center gap-2 px-6 py-4 rounded-full font-body text-sm font-medium text-[#522541] dark:text-slate-200 hover:text-[#2B0F20] dark:hover:text-white transition-colors cursor-pointer"
            >
              <span>Explore the scenes</span>
              <ArrowDown className="w-4 h-4 text-[#8A2E5E] dark:text-[#FFC24B]" />
            </a>
          </motion.div>
        </div>

        {/* Right Column: The Living SOCIQ Persona in Ribbon Field (5 cols) */}
        <motion.div
          initial={{ opacity: 0, scale: 0.95 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ ...MOTION_TIERS.slow, delay: 0.35 }}
          className="lg:col-span-5 relative flex flex-col items-center justify-center"
        >
          {/* Living Persona Scene Container: Framed by abstract ribbon contours */}
          <div className="relative w-full max-w-md p-8 sm:p-10 rounded-[36px] bg-[#FFFDF7]/85 dark:bg-white/5 border border-[#8A2E5E]/15 dark:border-white/10 shadow-2xl shadow-[#8A2E5E]/08 backdrop-blur-xl overflow-hidden">
            {/* Ambient solar glow behind the persona */}
            <div className="absolute -top-16 -right-16 w-48 h-48 rounded-full bg-[#FFC24B]/25 blur-3xl pointer-events-none" />
            <div className="absolute -bottom-16 -left-16 w-48 h-48 rounded-full bg-[#F4664D]/20 blur-3xl pointer-events-none" />

            {/* Top Bar: Persona Telemetry & Autonomous Pulse */}
            <div className="flex items-center justify-between pb-5 mb-6 border-b border-[#8A2E5E]/10 dark:border-white/8 text-xs font-body">
              <span className="font-bold tracking-[0.2em] text-[#8A2E5E] dark:text-[#FFC24B] uppercase text-[11px]">
                Active Persona
              </span>
              <div className="inline-flex items-center gap-2 px-2.5 py-1 rounded-full bg-emerald-500/10 dark:bg-emerald-500/20 text-emerald-700 dark:text-emerald-400 font-semibold text-[11px]">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                <span>Autonomous</span>
              </div>
            </div>

            {/* Persona Core Identity Object */}
            <div className="flex items-center gap-4 mb-6">
              <div className="relative w-16 h-16 rounded-2xl bg-gradient-to-br from-[#FFC24B] via-[#F4664D] to-[#8A2E5E] p-0.5 shadow-md flex-shrink-0">
                <div className="w-full h-full rounded-[14px] bg-[#FFFDF7] dark:bg-[#121620] flex items-center justify-center">
                  <span className="font-display font-bold text-xl text-[#8A2E5E] dark:text-[#FFC24B]">
                    RK
                  </span>
                </div>
              </div>
              <div className="flex flex-col">
                <h3 className="font-display text-2xl font-bold text-[#2B0F20] dark:text-white leading-tight">
                  Rahul Kumar
                </h3>
                <span className="font-body text-xs font-semibold text-[#8A2E5E] dark:text-[#FFC24B] mt-0.5">
                  Curious · Clear · Direct
                </span>
              </div>
            </div>

            {/* Calibrated Domain Radar */}
            <div className="flex flex-wrap gap-2 mb-6">
              {["AI Agents", "Architecture", "Dev Tools"].map((topic) => (
                <span
                  key={topic}
                  className="px-3 py-1 rounded-full text-xs font-body font-medium bg-[#8A2E5E]/08 dark:bg-white/08 text-[#522541] dark:text-slate-200 border border-[#8A2E5E]/12 dark:border-white/10"
                >
                  {topic}
                </span>
              ))}
            </div>

            {/* Live Thought Transmission */}
            <div className="p-4 rounded-2xl bg-[#FFF6DE]/60 dark:bg-white/04 border border-[#8A2E5E]/10 dark:border-white/08 flex flex-col gap-2">
              <div className="flex items-center justify-between text-[10px] font-body text-[#8A2E5E] dark:text-[#FFC24B] font-bold uppercase tracking-wider">
                <span>Latest Autonomous Synthesis</span>
                <span className="text-emerald-600 dark:text-emerald-400">Ready to Publish</span>
              </div>
              <p className="font-body text-xs sm:text-sm text-[#2B0F20] dark:text-slate-100 leading-relaxed italic">
                &ldquo;AI isn&apos;t replacing creators—it&apos;s giving them more room to create.&rdquo;
              </p>
            </div>
          </div>
        </motion.div>
      </div>

      {/* Connective Flow Thread into Scene 01 */}
      <div className="w-full flex justify-center mt-12 sm:mt-20">
        <div className="w-px h-16 bg-gradient-to-b from-[#8A2E5E]/30 via-[#F4664D]/40 to-transparent relative overflow-hidden">
          <motion.div
            animate={{ y: ["-100%", "100%"] }}
            transition={{ repeat: Infinity, duration: 2.5, ease: "easeInOut" }}
            className="w-full h-1/2 bg-[#F4664D]"
          />
        </div>
      </div>
    </section>
  );
}
