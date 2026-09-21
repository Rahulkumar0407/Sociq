"use client";

import { motion } from "motion/react";
import {
  MOTION_TIERS,
  SociqButton,
  SociqEyebrow,
  SociqDisplayHeading,
} from "@/app/components/ui/sociq-primitives";

export default function FinalCtaSection() {
  return (
    <section
      id="start"
      className="py-28 sm:py-40 px-4 sm:px-6 lg:px-8 bg-[#2A0D1F] dark:bg-[#080A0E] text-white relative overflow-hidden border-t border-[#8A2E5E]/30 dark:border-white/10 transition-colors duration-200"
    >
      {/* Solar Flare Radial Ambient Glow */}
      <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[650px] h-[320px] bg-[#FFC24B]/15 dark:bg-[#FFC24B]/10 blur-[160px] pointer-events-none rounded-full" />

      <div className="max-w-[1120px] mx-auto text-center flex flex-col items-center gap-8 relative z-10">
        {/* Eyebrow */}
        <motion.div
          initial={{ opacity: 0, y: 10 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true }}
          transition={MOTION_TIERS.fast}
        >
          <SociqEyebrow className="bg-[#FFC24B]/20 border-[#FFC24B]/40 text-[#FFC24B]">
            Start Your Presence
          </SociqEyebrow>
        </motion.div>

        {/* Headline: Clash Display */}
        <motion.div
          initial={{ opacity: 0, y: 14 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true }}
          transition={MOTION_TIERS.medium}
        >
          <SociqDisplayHeading
            primary="Give your ideas"
            secondary="a voice."
            className="text-white max-w-2xl mx-auto"
            size="hero"
          />
        </motion.div>

        {/* Supporting Copy */}
        <motion.p
          initial={{ opacity: 0, y: 12 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true }}
          transition={MOTION_TIERS.medium}
          className="font-body text-base sm:text-lg text-[#FFF6DE]/90 font-normal leading-relaxed max-w-xl mx-auto"
        >
          Build a compounding presence with an autonomous AI persona that discovers topics, writes in your authentic tone, and helps publish across your channels.
        </motion.p>

        {/* Action CTAs */}
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true }}
          transition={MOTION_TIERS.medium}
          className="flex flex-col sm:flex-row items-center justify-center gap-4 pt-2 w-full sm:w-auto"
        >
          <SociqButton href="/auth/login" variant="primary" size="lg">
            Create your persona
          </SociqButton>

          <a
            href="#how-it-works"
            className="px-6 py-4 rounded-full font-body text-sm font-medium text-[#FFF6DE]/80 hover:text-white transition-colors cursor-pointer"
          >
            Watch how it works
          </a>
        </motion.div>

        {/* Clean Editorial Guarantees */}
        <motion.div
          initial={{ opacity: 0 }}
          whileInView={{ opacity: 1 }}
          viewport={{ once: true }}
          transition={{ ...MOTION_TIERS.medium, delay: 0.2 }}
          className="pt-12 border-t border-white/10 flex flex-wrap items-center justify-center gap-6 sm:gap-12 text-xs font-body text-[#FFF6DE]/70"
        >
          <span>2-minute setup</span>
          <span>&bull;</span>
          <span>Full editorial control</span>
          <span>&bull;</span>
          <span>Zero unapproved posts</span>
        </motion.div>
      </div>
    </section>
  );
}
