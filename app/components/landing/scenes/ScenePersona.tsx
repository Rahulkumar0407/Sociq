"use client";

import { motion } from "motion/react";
import { MOTION_TIERS } from "@/app/components/ui/sociq-primitives";
import { landingPersona } from "@/content/landing";

export default function ScenePersona() {
  return (
    <section
      id="scene-persona"
      className="py-16 sm:py-24 lg:py-36 px-4 sm:px-6 lg:px-12 max-w-[1360px] mx-auto w-full relative overflow-visible"
    >
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 lg:gap-8 w-full">
        {/* Left: the idea */}
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, margin: "-60px" }}
          transition={MOTION_TIERS.medium}
          className="lg:col-span-5 flex flex-col items-start justify-center max-w-xl"
        >
          <span className="flex items-center gap-3 text-xs font-body font-bold tracking-[0.22em] uppercase text-[#8A2E5E] dark:text-[#FFC24B] mb-5">
            <span className="h-[2px] w-7 bg-gradient-to-r from-[#FFC24B] to-[#F4664D]" aria-hidden="true" />
            {landingPersona.eyebrow}
          </span>

          <h2 className="font-display font-bold sociq-display-lg text-4xl sm:text-6xl text-[#2B0F20] dark:text-white mb-6">
            {landingPersona.titleA}
            <span className="block">
              {landingPersona.titleBeforeAccent}
              <span className="bg-gradient-to-r from-[#2B0F20] to-[#8A2E5E] dark:from-[#FFC24B] dark:to-[#F4664D] bg-clip-text text-transparent">
                {landingPersona.titleAccent}
              </span>
            </span>
          </h2>

          <p className="font-body text-base sm:text-lg text-[#522541] dark:text-slate-300 font-normal leading-relaxed text-pretty mb-6">
            {landingPersona.sub}
          </p>

          <p className="inline-flex items-center gap-2 text-xs font-body font-bold text-[#065F46] dark:text-emerald-400">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
            {landingPersona.status}
          </p>
        </motion.div>

        {/* Right: the identity itself — voice as monumental type */}
        <div className="lg:col-span-7 relative flex flex-col justify-center lg:pl-8 overflow-visible">
          <div className="relative">
            {landingPersona.voice.map((word, i) => (
              <motion.p
                key={word}
                initial={{ opacity: 0, y: 30, filter: "blur(10px)" }}
                whileInView={{ opacity: 1, y: 0, filter: "blur(0px)" }}
                viewport={{ once: true, margin: "-60px" }}
                transition={{ ...MOTION_TIERS.medium, delay: 0.12 + i * 0.12 }}
                className={`font-display font-bold sociq-display-md text-[clamp(2.8rem,7vw,6rem)] ${
                  i === 1
                    ? "bg-gradient-to-r from-[#2B0F20] to-[#8A2E5E] dark:from-[#FFC24B] dark:to-[#F4664D] bg-clip-text text-transparent sm:pl-10"
                    : "text-[#2B0F20] dark:text-white"
                }`}
              >
                {word}
                {i < landingPersona.voice.length - 1 && (
                  <span className="text-[#F4664D] mx-1" aria-hidden="true">·</span>
                )}
              </motion.p>
            ))}

            <motion.div
              initial={{ opacity: 0 }}
              whileInView={{ opacity: 1 }}
              viewport={{ once: true }}
              transition={{ ...MOTION_TIERS.medium, delay: 0.5 }}
              className="mt-8 pt-6 border-t border-[#8A2E5E]/15 dark:border-white/10"
            >
              <p className="text-xs font-body font-bold tracking-[0.22em] uppercase text-[#8A2E5E]/80 dark:text-slate-400 mb-3">
                {landingPersona.listeningLabel}
              </p>
              <p className="font-display font-bold sociq-display-md text-lg sm:text-2xl text-[#2B0F20] dark:text-white">
                {landingPersona.listening.map((t, i) => (
                  <span key={t}>
                    {t}
                    {i < landingPersona.listening.length - 1 && (
                      <span className="text-[#F4664D] mx-2" aria-hidden="true">/</span>
                    )}
                  </span>
                ))}
              </p>
              <p className="mt-3 text-sm font-body font-normal text-[#522541] dark:text-slate-300">
                {landingPersona.style}
              </p>
              <div className="mt-4 flex flex-wrap gap-2" aria-label="Persona rules">
                {landingPersona.rules.map((rule) => (
                  <span
                    key={rule}
                    className="rounded-full border border-[#8A2E5E]/20 bg-[#FFFDF7] px-3 py-1 text-xs font-body font-bold text-[#8A2E5E] dark:border-white/10 dark:bg-white/5 dark:text-slate-200"
                  >
                    {rule}
                  </span>
                ))}
              </div>
              <p className="mt-4 text-xs font-body font-normal text-[#8A2E5E]/70 dark:text-slate-500">
                {landingPersona.sampleNote}
              </p>
            </motion.div>
          </div>
        </div>
      </div>

      {/* Flow into Scene 02 follows the page rhythm — no trailing ornament. */}
    </section>
  );
}
