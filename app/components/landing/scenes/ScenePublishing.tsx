"use client";

import { motion } from "motion/react";
import { MOTION_TIERS } from "@/app/components/ui/sociq-primitives";

export default function ScenePublishing() {
  const outputs = [
    {
      platform: "LinkedIn",
      format: "Longer Thought Leadership",
      color: "#0A66C2",
      badge: "in",
      content:
        "AI isn't replacing creators—it's giving them more room to create.\n\nWhen routine syntax generation is delegated to background agents, engineering shifts from boilerplate to architectural judgment.\n\n3 shifts we are observing in high-velocity teams:\n• Continuous background verification loops\n• Autonomous research & signal discovery\n• A vastly higher bar for design taste & system integrity\n\nWhat is your team delegating first?",
    },
    {
      platform: "Instagram",
      format: "Visual Carousel Narrative",
      color: "#E1306C",
      badge: "ig",
      content:
        "Slide 1 · AI gives you more room to think.\nSlide 2 · Synthesizing discourse > typing boilerplate.\nSlide 3 · Delegate the routine. Elevate your judgment.\nSlide 4 · The future belongs to orchestrators.",
    },
    {
      platform: "X",
      format: "280-Char Velocity Hook",
      color: "#0F1115",
      badge: "×",
      content:
        "AI isn't replacing creators. It's giving them more room to create.\n\nThe shift isn't about writing less code—it's about spending 90% of your energy on architectural judgment instead of syntax boilerplate.",
    },
  ];

  return (
    <section
      id="scene-publishing"
      className="py-24 sm:py-36 px-4 sm:px-6 lg:px-12 max-w-[1360px] mx-auto w-full relative overflow-visible"
    >
      {/* ─── Mode C: Flowing Ribbon Conduit with 3 Channel Expressions ─── */}
      <div className="flex flex-col items-center text-center max-w-3xl mx-auto mb-16 sm:mb-20">
        <motion.span
          initial={{ opacity: 0, y: 10 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true }}
          transition={MOTION_TIERS.fast}
          className="text-[11px] font-body font-bold tracking-[0.2em] uppercase text-[#8A2E5E] dark:text-[#FFC24B] mb-3"
        >
          Scene 04 · Publishing
        </motion.span>

        <motion.h2
          initial={{ opacity: 0, y: 16 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true }}
          transition={MOTION_TIERS.medium}
          className="font-display text-3xl sm:text-5xl lg:text-6xl font-semibold tracking-[-0.03em] text-[#2B0F20] dark:text-white leading-[1.12] mb-4"
        >
          One thought.{" "}
          <span className="text-[#8A2E5E] dark:text-[#FFC24B] font-light">
            Native everywhere.
          </span>
        </motion.h2>

        <motion.p
          initial={{ opacity: 0, y: 14 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true }}
          transition={{ ...MOTION_TIERS.medium, delay: 0.1 }}
          className="font-body text-base sm:text-lg text-[#522541] dark:text-slate-300 font-normal leading-relaxed max-w-xl"
        >
          SOCIQ never blasts generic cross-posts. It intelligently adapts formatting,
          character budgets, and audience tone for each destination.
        </motion.p>
      </div>

      {/* ─── Origin Thought Conduit & Branching Paths ─── */}
      <div className="max-w-5xl mx-auto flex flex-col items-center w-full">
        {/* Origin Thought Pill */}
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true }}
          transition={MOTION_TIERS.medium}
          className="px-6 py-3 rounded-full bg-[#FFFDF7] dark:bg-white/06 border border-[#8A2E5E]/15 dark:border-white/12 shadow-sm text-center mb-6"
        >
          <span className="text-[10px] font-body uppercase font-bold tracking-widest text-[#8A2E5E] dark:text-[#FFC24B] mr-2">
            Canonical Origin
          </span>
          <span className="font-display font-medium text-sm text-[#2B0F20] dark:text-white">
            &ldquo;AI isn&apos;t replacing creators. It&apos;s giving them more room to create.&rdquo;
          </span>
        </motion.div>

        {/* Branching SVG Conduit Lines */}
        <div className="w-full max-w-2xl h-12 flex justify-center items-center pointer-events-none mb-4">
          <svg className="w-full h-full" viewBox="0 0 600 48" fill="none">
            {/* Center stem */}
            <line x1="300" y1="0" x2="300" y2="16" stroke="rgba(138, 46, 94, 0.25)" strokeWidth="1.5" />
            {/* Left branch to LinkedIn */}
            <path d="M300,16 C300,36 100,20 100,48" stroke="rgba(138, 46, 94, 0.2)" strokeWidth="1.5" />
            {/* Center branch to Instagram */}
            <line x1="300" y1="16" x2="300" y2="48" stroke="rgba(244, 102, 77, 0.35)" strokeWidth="1.5" />
            {/* Right branch to X */}
            <path d="M300,16 C300,36 500,20 500,48" stroke="rgba(138, 46, 94, 0.2)" strokeWidth="1.5" />
          </svg>
        </div>

        {/* 3 Native Output Columns Emerging from the Path */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6 w-full items-stretch">
          {outputs.map((out, idx) => (
            <motion.div
              key={out.platform}
              initial={{ opacity: 0, y: 20 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, margin: "-40px" }}
              transition={{ ...MOTION_TIERS.medium, delay: idx * 0.12 }}
              className="flex flex-col justify-between p-6 sm:p-7 rounded-[28px] bg-[#FFFDF7]/85 dark:bg-white/04 border border-[#8A2E5E]/12 dark:border-white/08 shadow-md shadow-[#8A2E5E]/03 backdrop-blur-sm"
            >
              <div>
                {/* Platform Badge & Native Format */}
                <div className="flex items-center justify-between pb-4 mb-4 border-b border-[#8A2E5E]/08 dark:border-white/06">
                  <div className="flex items-center gap-2.5">
                    <span
                      className="w-5 h-5 rounded-md text-white font-display font-bold text-[11px] flex items-center justify-center flex-shrink-0"
                      style={{ backgroundColor: out.color }}
                    >
                      {out.badge}
                    </span>
                    <span className="font-body font-bold text-xs text-[#2B0F20] dark:text-white">
                      {out.platform}
                    </span>
                  </div>
                  <span className="text-[10px] font-body text-[#8A2E5E] dark:text-[#FFC24B] font-semibold">
                    {out.format}
                  </span>
                </div>

                {/* Adapted Native Content */}
                <p className="font-body text-xs sm:text-sm text-[#2B0F20] dark:text-slate-100 leading-relaxed whitespace-pre-line font-normal">
                  {out.content}
                </p>
              </div>

              {/* Native Post Attribution */}
              <div className="pt-4 mt-6 border-t border-[#8A2E5E]/08 dark:border-white/06 flex items-center justify-between text-[11px] font-body text-[#522541]/70 dark:text-slate-400">
                <span>Tailored structure</span>
                <span className="text-emerald-600 dark:text-emerald-400 font-semibold">Ready</span>
              </div>
            </motion.div>
          ))}
        </div>
      </div>

      {/* Connective Flow Thread into Scene 05 */}
      <div className="w-full flex justify-center mt-16 sm:mt-24">
        <div className="w-px h-16 bg-gradient-to-b from-[#8A2E5E]/40 via-[#FFC24B]/60 to-transparent relative overflow-hidden">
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
