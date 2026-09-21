"use client";

import { motion } from "motion/react";
import {
  MOTION_TIERS,
  SociqEyebrow,
  SociqDisplayHeading,
  SociqFlowLine,
  SociqPlatformMark,
} from "@/app/components/ui/sociq-primitives";

export default function HowItWorksSection() {
  const steps = [
    {
      number: "01",
      title: "Discover",
      tagline: "Find ideas worth talking about.",
      description:
        "SOCIQ tracks technical discourse, papers, and industry signals 24/7, filtering noise to surface topics with compounding resonance.",
      detail: (
        <div className="pt-2 text-xs font-body font-medium text-[#8A2E5E] dark:text-[#FFC24B] flex items-center gap-2">
          <span className="w-2 h-2 rounded-full bg-[#F4664D]" />
          <span>Signal detected: &ldquo;Autonomous agents in core infrastructure&rdquo;</span>
        </div>
      ),
    },
    {
      number: "02",
      title: "Create",
      tagline: "Turn them into content in your voice.",
      description:
        "No blank prompts. SOCIQ synthesizes the topic using your calibrated tone, perspective, and domain expertise into publication-ready thoughts.",
      detail: (
        <div className="pt-2 text-xs font-body font-medium text-[#8A2E5E] dark:text-[#FFC24B] flex items-center gap-2">
          <span className="w-2 h-2 rounded-full bg-emerald-500" />
          <span>Calibrated: Curious &bull; Clear &bull; Direct</span>
        </div>
      ),
    },
    {
      number: "03",
      title: "Publish",
      tagline: "Help get them onto your channels.",
      description:
        "One thought automatically adapts to platform formatting—concise hooks for X, carousel narratives for Instagram, and deep thought leadership on LinkedIn.",
      detail: (
        <div className="pt-2 flex items-center gap-2">
          <SociqPlatformMark platform="linkedin" active={true} size="sm" />
          <SociqPlatformMark platform="instagram" active={true} size="sm" />
          <SociqPlatformMark platform="x" active={true} size="sm" />
        </div>
      ),
    },
  ];

  return (
    <section
      id="how-it-works"
      className="py-24 sm:py-36 px-4 sm:px-6 lg:px-8 bg-transparent text-[#2B0F20] dark:text-white relative overflow-hidden"
    >
      <div className="max-w-[1120px] mx-auto flex flex-col items-center">
        {/* Section Editorial Header */}
        <div className="text-center max-w-2xl mb-16 sm:mb-24 flex flex-col items-center">
          <SociqEyebrow>The Creative Loop</SociqEyebrow>
          <SociqDisplayHeading
            primary="How your persona"
            secondary="does the work."
            className="mt-2 mb-4"
          />
          <p className="font-body text-base sm:text-lg text-[#522541] dark:text-slate-300 font-normal leading-relaxed">
            One continuous autonomous cycle. Zero creative fatigue.
          </p>
        </div>

        {/* ─── Continuous Visual Path (No generic 3-card grid!) ─── */}
        <div className="w-full max-w-3xl flex flex-col items-center">
          {steps.map((step, idx) => (
            <div key={step.number} className="w-full flex flex-col items-center">
              {/* Step Row */}
              <motion.div
                initial={{ opacity: 0, y: 16 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true, margin: "-40px" }}
                transition={{ ...MOTION_TIERS.medium, delay: idx * 0.12 }}
                className="w-full grid grid-cols-1 md:grid-cols-12 gap-6 items-start py-6 border-t border-[#8A2E5E]/10 dark:border-white/8"
              >
                {/* Stage Index & Step Name */}
                <div className="md:col-span-4 flex items-baseline gap-3">
                  <span className="font-display text-sm sm:text-base font-bold text-[#F4664D]">
                    {step.number}
                  </span>
                  <div className="flex flex-col">
                    <h3 className="font-display text-2xl sm:text-3xl font-bold text-[#2B0F20] dark:text-white leading-tight">
                      {step.title}
                    </h3>
                    <span className="font-body text-sm font-semibold text-[#8A2E5E] dark:text-[#FFC24B] mt-1">
                      {step.tagline}
                    </span>
                  </div>
                </div>

                {/* Explanation & Live Detail */}
                <div className="md:col-span-8 flex flex-col gap-3">
                  <p className="font-body text-sm sm:text-base text-[#522541] dark:text-slate-300 font-normal leading-relaxed">
                    {step.description}
                  </p>
                  {step.detail}
                </div>
              </motion.div>

              {/* Connecting Flow Line between steps (except after last) */}
              {idx < steps.length - 1 && (
                <div className="py-2">
                  <SociqFlowLine height={48} pulse={true} />
                </div>
              )}
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
