"use client";

import { motion } from "motion/react";
import { ArrowDown } from "lucide-react";
import { MOTION_TIERS } from "@/app/components/ui/sociq-primitives";

export default function SceneCreation() {
  return (
    <section
      id="scene-creation"
      className="py-24 sm:py-36 px-4 sm:px-6 lg:px-12 max-w-[1360px] mx-auto w-full relative overflow-visible"
    >
      {/* ─── Mode E: Full-Width Transformation Stage ─── */}
      <div className="flex flex-col items-center text-center max-w-3xl mx-auto mb-16 sm:mb-20">
        <motion.span
          initial={{ opacity: 0, y: 10 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true }}
          transition={MOTION_TIERS.fast}
          className="text-[11px] font-body font-bold tracking-[0.2em] uppercase text-[#8A2E5E] dark:text-[#FFC24B] mb-3"
        >
          Scene 03 · Creation
        </motion.span>

        <motion.h2
          initial={{ opacity: 0, y: 16 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true }}
          transition={MOTION_TIERS.medium}
          className="font-display text-3xl sm:text-5xl lg:text-6xl font-semibold tracking-[-0.03em] text-[#2B0F20] dark:text-white leading-[1.12] mb-4"
        >
          From raw signal to{" "}
          <span className="text-[#8A2E5E] dark:text-[#FFC24B] font-light">
            authentic voice.
          </span>
        </motion.h2>

        <motion.p
          initial={{ opacity: 0, y: 14 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true }}
          transition={{ ...MOTION_TIERS.medium, delay: 0.1 }}
          className="font-body text-base sm:text-lg text-[#522541] dark:text-slate-300 font-normal leading-relaxed max-w-xl"
        >
          No blank prompts. No ChatGPT clichés. SOCIQ translates incoming facts through
          your personal lens into an insightful, finished thought.
        </motion.p>
      </div>

      {/* ─── The Transformation Stage (Pure Intelligence, Zero Software Chrome) ─── */}
      <div className="max-w-3xl mx-auto flex flex-col items-center w-full">
        {/* Step 1: Raw Input Signal */}
        <motion.div
          initial={{ opacity: 0, y: 16 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true }}
          transition={MOTION_TIERS.medium}
          className="w-full p-6 sm:p-8 rounded-3xl bg-[#FFFDF7]/70 dark:bg-white/03 border border-[#8A2E5E]/15 dark:border-white/08 text-center"
        >
          <span className="text-[10px] font-mono-tech uppercase tracking-widest text-[#8A2E5E]/70 dark:text-slate-400 block mb-2">
            Input Signal · Raw Industry Discourse
          </span>
          <p className="font-display text-lg sm:text-xl font-medium text-[#522541] dark:text-slate-200">
            &ldquo;AI agents are changing software development.&rdquo;
          </p>
        </motion.div>

        {/* Step 2: The Voice Prism Conduit */}
        <div className="flex flex-col items-center my-6 sm:my-8 relative">
          <div className="w-px h-16 sm:h-20 bg-gradient-to-b from-[#8A2E5E]/30 via-[#F4664D] to-[#8A2E5E] relative overflow-hidden">
            <motion.div
              animate={{ y: ["-100%", "100%"] }}
              transition={{ repeat: Infinity, duration: 2, ease: "easeInOut" }}
              className="w-full h-1/2 bg-[#FFC24B]"
            />
          </div>

          <motion.div
            initial={{ scale: 0.9, opacity: 0 }}
            whileInView={{ scale: 1, opacity: 1 }}
            viewport={{ once: true }}
            transition={MOTION_TIERS.fast}
            className="my-3 px-5 py-2 rounded-full bg-gradient-to-r from-[#FFC24B]/20 via-[#F4664D]/20 to-[#8A2E5E]/20 border border-[#F4664D]/30 backdrop-blur-md flex items-center gap-2.5 text-xs font-body font-semibold text-[#8A2E5E] dark:text-[#FFC24B]"
          >
            <span>Shaped by Persona Voice: Curious · Clear · Direct</span>
            <ArrowDown className="w-3.5 h-3.5" />
          </motion.div>

          <div className="w-px h-16 sm:h-20 bg-gradient-to-b from-[#8A2E5E] via-[#F4664D] to-[#8A2E5E]/30 relative overflow-hidden">
            <motion.div
              animate={{ y: ["-100%", "100%"] }}
              transition={{ repeat: Infinity, duration: 2, ease: "easeInOut", delay: 1 }}
              className="w-full h-1/2 bg-[#FFC24B]"
            />
          </div>
        </div>

        {/* Step 3: Finished Calibrated Thought (The Climax of Scene 03) */}
        <motion.div
          initial={{ opacity: 0, scale: 0.96, y: 20 }}
          whileInView={{ opacity: 1, scale: 1, y: 0 }}
          viewport={{ once: true, margin: "-40px" }}
          transition={MOTION_TIERS.slow}
          className="w-full p-8 sm:p-12 rounded-[36px] bg-gradient-to-br from-[#FFFDF7] via-[#FFFDF7] to-[#FFF6DE] dark:from-white/10 dark:via-white/06 dark:to-white/03 border-2 border-[#8A2E5E]/20 dark:border-[#FFC24B]/30 shadow-2xl shadow-[#8A2E5E]/08 backdrop-blur-2xl text-left relative overflow-hidden"
        >
          {/* Subtle atmospheric glow inside the card */}
          <div className="absolute top-0 right-0 w-64 h-64 bg-[#FFC24B]/15 rounded-full blur-3xl pointer-events-none" />

          {/* Top metadata */}
          <div className="flex items-center justify-between pb-4 mb-6 border-b border-[#8A2E5E]/10 dark:border-white/08 text-xs font-body">
            <span className="font-bold tracking-[0.2em] text-[#8A2E5E] dark:text-[#FFC24B] uppercase text-[11px]">
              SOCIQ&apos;s Voice · Finished Thought
            </span>
            <span className="text-emerald-600 dark:text-emerald-400 font-semibold flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full bg-emerald-500" />
              Publication Ready
            </span>
          </div>

          {/* Large headline thought */}
          <h3 className="font-display text-2xl sm:text-3xl lg:text-4xl font-bold text-[#2B0F20] dark:text-white leading-tight mb-6">
            &ldquo;AI isn&apos;t replacing creators. It&apos;s giving them more room to create.&rdquo;
          </h3>

          {/* Supporting paragraph expressing real intellectual depth */}
          <p className="font-body text-base sm:text-lg text-[#522541] dark:text-slate-200 leading-relaxed font-normal">
            When routine syntax generation and repetitive scaffolding are delegated to autonomous agents,
            engineering returns to architectural judgment, taste, and conceptual clarity.
            The future belongs to creators who orchestrate systems rather than write boilerplate.
          </p>
        </motion.div>
      </div>

      {/* Connective Flow Thread into Scene 04 */}
      <div className="w-full flex justify-center mt-16 sm:mt-24">
        <div className="w-px h-16 bg-gradient-to-b from-[#8A2E5E]/40 via-[#F4664D]/50 to-transparent relative overflow-hidden">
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
