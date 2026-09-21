"use client";

import { motion } from "motion/react";
import {
  MOTION_TIERS,
  SociqEyebrow,
  SociqDisplayHeading,
  SociqFlowLine,
  SociqPostPreview,
} from "@/app/components/ui/sociq-primitives";

export default function ContentTransformationSection() {
  return (
    <section
      id="create"
      className="py-24 sm:py-36 px-4 sm:px-6 lg:px-8 bg-transparent text-[#2B0F20] dark:text-white relative overflow-hidden"
    >
      <div className="max-w-[1120px] mx-auto flex flex-col items-center">
        {/* Section Header */}
        <div className="text-center max-w-2xl mb-16 flex flex-col items-center">
          <SociqEyebrow>Transformation</SociqEyebrow>
          <SociqDisplayHeading
            primary="From raw idea"
            secondary="to native post."
            className="mt-2 mb-4"
          />
          <p className="font-body text-base sm:text-lg text-[#522541] dark:text-slate-300 font-normal leading-relaxed">
            No prompts. No empty text editors. SOCIQ transforms raw discourse into a finished, publication-ready thought.
          </p>
        </div>

        {/* ─── Editorial Transformation Flow: Idea → Flow → Finished Post ─── */}
        <div className="w-full max-w-2xl flex flex-col items-center">
          {/* 1. Ingested Idea Signal (Open, no heavy box) */}
          <motion.div
            initial={{ opacity: 0, y: 16 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true }}
            transition={MOTION_TIERS.medium}
            className="w-full text-center py-6 px-4 flex flex-col items-center border-t border-[#8A2E5E]/10 dark:border-white/8"
          >
            <span className="text-[11px] font-body uppercase font-bold tracking-widest text-[#8A2E5E] dark:text-[#FFC24B] mb-2">
              Ingested Signal
            </span>
            <blockquote className="font-display text-lg sm:text-xl font-medium text-[#2B0F20] dark:text-white leading-snug max-w-lg">
              &ldquo;AI agents are changing software development.&rdquo;
            </blockquote>
          </motion.div>

          {/* Transformation Conduit */}
          <div className="flex flex-col items-center my-2">
            <span className="text-[10px] font-body uppercase tracking-wider text-[#8A2E5E] dark:text-[#FFC24B] font-semibold mb-1">
              Calibrated by Voice
            </span>
            <SociqFlowLine height={48} pulse={true} />
          </div>

          {/* 2. Finished Post Preview in Persona Voice */}
          <motion.div
            initial={{ opacity: 0, y: 16 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true }}
            transition={{ ...MOTION_TIERS.medium, delay: 0.15 }}
            className="w-full"
          >
            <SociqPostPreview
              authorVoice="Rahul's Voice &bull; Finished Thought"
              text={`AI isn't replacing creators—it's giving them more room to create.\n\nHere are 3 reasons engineering teams are adopting autonomous agent workflows:\n1. Autonomous code verification loops\n2. Real-time background dependency checks\n3. Consistent content velocity without creative fatigue\n\nStart with the repetitive tasks. Keep the judgment human.`}
            />
          </motion.div>
        </div>
      </div>
    </section>
  );
}
