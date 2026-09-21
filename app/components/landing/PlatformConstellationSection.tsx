"use client";

import { motion } from "motion/react";
import {
  MOTION_TIERS,
  SociqEyebrow,
  SociqDisplayHeading,
  SociqFlowLine,
  SociqPlatformMark,
} from "@/app/components/ui/sociq-primitives";

export default function PlatformConstellationSection() {
  const channels = [
    {
      platform: "linkedin" as const,
      format: "Long-form Thought Leadership",
      detail: "Structured for professional discussion & algorithmic reach.",
    },
    {
      platform: "instagram" as const,
      format: "Visual Carousels & Captions",
      detail: "Clean slide narratives tailored to visual discovery feeds.",
    },
    {
      platform: "x" as const,
      format: "Concise Insights & Hooks",
      detail: "Calibrated for 280-character hook velocity and replies.",
    },
  ];

  return (
    <section
      id="platforms"
      className="py-24 sm:py-36 px-4 sm:px-6 lg:px-8 bg-transparent text-[#2B0F20] dark:text-white relative overflow-hidden"
    >
      <div className="max-w-[1120px] mx-auto flex flex-col items-center">
        {/* Section Header */}
        <div className="text-center max-w-2xl mb-16 flex flex-col items-center">
          <SociqEyebrow>Publishing</SociqEyebrow>
          <SociqDisplayHeading
            primary="One thought."
            secondary="Native everywhere."
            className="mt-2 mb-4"
          />
          <p className="font-body text-base sm:text-lg text-[#522541] dark:text-slate-300 font-normal leading-relaxed">
            Create once. SOCIQ formats native variants tailored to each platform&apos;s audience expectations and character rules.
          </p>
        </div>

        {/* ─── Open Publishing Flow: Origin Thought → 3 Channel Paths ─── */}
        <div className="w-full max-w-3xl flex flex-col items-center">
          {/* Origin Post Indicator */}
          <motion.div
            initial={{ opacity: 0, y: 12 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true }}
            transition={MOTION_TIERS.medium}
            className="text-center py-4 px-6 rounded-2xl bg-[#FFFDF7]/90 dark:bg-white/5 border border-[#8A2E5E]/15 dark:border-white/10 backdrop-blur-md"
          >
            <span className="text-[11px] font-body uppercase font-bold tracking-widest text-[#8A2E5E] dark:text-[#FFC24B] block mb-1">
              Canonical Thought
            </span>
            <p className="font-body text-sm text-[#2B0F20] dark:text-slate-100 font-medium">
              &ldquo;AI isn&apos;t replacing creators&mdash;it&apos;s giving them more room to create.&rdquo;
            </p>
          </motion.div>

          <SociqFlowLine height={44} pulse={true} className="my-2" />

          {/* Dividing Paths to 3 Native Destinations (Open editorial alignment, no giant cards) */}
          <div className="w-full grid grid-cols-1 sm:grid-cols-3 gap-6 pt-4 border-t border-[#8A2E5E]/10 dark:border-white/8">
            {channels.map((ch, idx) => (
              <motion.div
                key={ch.platform}
                initial={{ opacity: 0, y: 16 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true }}
                transition={{ ...MOTION_TIERS.medium, delay: idx * 0.1 }}
                className="flex flex-col items-center text-center gap-2 p-4"
              >
                <SociqPlatformMark platform={ch.platform} active={true} size="md" />
                <h4 className="font-body text-xs sm:text-sm font-bold text-[#2B0F20] dark:text-white mt-2">
                  {ch.format}
                </h4>
                <p className="font-body text-xs text-[#522541] dark:text-slate-400 leading-relaxed">
                  {ch.detail}
                </p>
              </motion.div>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
