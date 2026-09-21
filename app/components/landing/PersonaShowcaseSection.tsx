"use client";

import { motion } from "motion/react";
import {
  MOTION_TIERS,
  SociqEyebrow,
  SociqDisplayHeading,
  SociqPersona,
  SociqFlowLine,
} from "@/app/components/ui/sociq-primitives";

export default function PersonaShowcaseSection() {
  return (
    <section
      id="persona"
      className="py-24 sm:py-36 px-4 sm:px-6 lg:px-8 bg-transparent text-[#2B0F20] dark:text-white relative overflow-hidden"
    >
      <div className="max-w-[1120px] mx-auto flex flex-col items-center">
        {/* Section Header */}
        <div className="text-center max-w-2xl mb-16 flex flex-col items-center">
          <SociqEyebrow>Digital Identity</SociqEyebrow>
          <SociqDisplayHeading
            primary="Your perspective,"
            secondary="calibrated forever."
            className="mt-2 mb-4"
          />
          <p className="font-body text-base sm:text-lg text-[#522541] dark:text-slate-300 font-normal leading-relaxed">
            Algorithms don&apos;t build reputations. Distinct perspectives do.
            SOCIQ encodes your taste, cadence, and domain guardrails so every thought sounds unmistakably like you.
          </p>
        </div>

        {/* ─── Open Composition: Floating Identity Object & Voice Demonstration ─── */}
        <div className="w-full max-w-3xl flex flex-col items-center">
          {/* 1. Digital Identity Object Floating in Space */}
          <motion.div
            initial={{ opacity: 0, y: 16 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true }}
            transition={MOTION_TIERS.medium}
            className="w-full max-w-md"
          >
            <SociqPersona
              name="Rahul Kumar"
              voice="Curious · Clear · Direct"
              topics="AI · Technology · Startups"
              variant="floating"
            />
          </motion.div>

          <SociqFlowLine height={44} pulse={true} className="my-2" />

          {/* 2. Authentic Thought Expression (Open Typography, not a heavy card) */}
          <motion.div
            initial={{ opacity: 0, y: 14 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true }}
            transition={{ ...MOTION_TIERS.medium, delay: 0.15 }}
            className="w-full max-w-xl text-center flex flex-col items-center py-6 px-4 border-t border-b border-[#8A2E5E]/10 dark:border-white/8"
          >
            <span className="text-[11px] font-body uppercase font-bold tracking-widest text-[#8A2E5E] dark:text-[#FFC24B] mb-2">
              Authentic Voice Sample
            </span>
            <blockquote className="font-display text-xl sm:text-2xl font-semibold text-[#2B0F20] dark:text-white leading-snug">
              &ldquo;AI should give creators more room to think.&rdquo;
            </blockquote>
            <p className="font-body text-xs sm:text-sm text-[#522541] dark:text-slate-300 mt-2 font-normal">
              Full editorial review before anything publishes. Zero unapproved hallucinations.
            </p>
          </motion.div>
        </div>
      </div>
    </section>
  );
}
