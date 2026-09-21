"use client";

import { useEffect, useState } from "react";
import { motion, useReducedMotion } from "motion/react";
import { MOTION_TIERS, SociqFlowPath } from "@/app/components/ui/sociq-primitives";
import { landingDiscovery } from "@/content/landing";

const selectedIndex = landingDiscovery.signals.findIndex(
  (s) => "selected" in s && s.selected === true
);

export default function SceneDiscovery() {
  const reduce = useReducedMotion();
  const [selected, setSelected] = useState(
    selectedIndex >= 0 ? selectedIndex : 0
  );

  useEffect(() => {
    if (reduce) return;
    const id = setInterval(() => {
      if (!document.hidden)
        setSelected((i) => (i + 1) % landingDiscovery.signals.length);
    }, 3000);
    return () => clearInterval(id);
  }, [reduce]);

  return (
    <section
      id="scene-discovery"
      className="py-16 sm:py-24 lg:py-36 px-4 sm:px-6 lg:px-12 max-w-[1360px] mx-auto w-full relative overflow-visible"
    >
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-8 w-full mb-10 sm:mb-14">
        {/* Left: statement */}
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, margin: "-60px" }}
          transition={MOTION_TIERS.medium}
          className="lg:col-span-7"
        >
          <span className="flex items-center gap-3 text-xs font-body font-bold tracking-[0.22em] uppercase text-[#8A2E5E] dark:text-[#FFC24B] mb-5">
            <span className="h-[2px] w-7 bg-gradient-to-r from-[#FFC24B] to-[#F4664D]" aria-hidden="true" />
            {landingDiscovery.eyebrow}
          </span>

          <h2 className="font-display font-bold sociq-display-lg text-4xl sm:text-6xl lg:text-7xl text-[#2B0F20] dark:text-white">
            {landingDiscovery.titleLine1a}
            <span className="bg-gradient-to-r from-[#2B0F20] to-[#8A2E5E] dark:from-[#FFC24B] dark:to-[#F4664D] bg-clip-text text-transparent">
              {landingDiscovery.titleAccent}
            </span>
            <span className="block">{landingDiscovery.titleLine2}</span>
          </h2>
        </motion.div>

        {/* Right: plain explanation, bottom-aligned */}
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, margin: "-60px" }}
          transition={{ ...MOTION_TIERS.medium, delay: 0.1 }}
          className="lg:col-span-5 flex items-end"
        >
          <p className="font-body text-base sm:text-lg text-[#522541] dark:text-slate-300 font-normal leading-relaxed text-pretty">
            {landingDiscovery.sub}
          </p>
        </motion.div>
      </div>

      {/* Living signal field — one matters, the rest recede */}
      <p className="text-xs font-body font-normal uppercase tracking-[0.18em] text-[#8A2E5E]/70 dark:text-slate-500 mb-2 max-w-5xl">
        {landingDiscovery.listCaption}
      </p>
      <div className="max-w-5xl" role="list" aria-label="Example ideas SOCIQ is reading">
        {landingDiscovery.signals.map((signal, idx) => {
          const isActive = idx === selected;
          return (
            <motion.button
              key={signal.id}
              type="button"
              aria-pressed={isActive}
              onMouseEnter={() => setSelected(idx)}
              onFocus={() => setSelected(idx)}
              onClick={() => setSelected(idx)}
              initial={{ opacity: 0, y: 16 }}
              animate={{ opacity: isActive ? 1 : 0.62, y: 0 }}
              transition={{ ...MOTION_TIERS.medium, delay: idx * 0.06 }}
              className="w-full flex items-baseline gap-5 sm:gap-8 py-5 sm:py-6 border-t border-[#8A2E5E]/12 dark:border-white/10 last:border-b text-left cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F4664D]/60 rounded-sm"
            >
              <span className="font-body font-bold text-xs text-[#8A2E5E]/60 dark:text-slate-500 flex-shrink-0">
                0{idx + 1}
              </span>
              <span className="flex-1">
                <span className="block text-xs font-body uppercase font-bold tracking-[0.2em] text-[#8A2E5E]/70 dark:text-slate-400 mb-1">
                  {signal.category}
                </span>
                <span
                  className={`block font-display font-bold sociq-display-md text-xl sm:text-3xl transition-colors duration-300 ${
                    isActive
                      ? "text-[#2B0F20] dark:text-white"
                      : "text-[#2B0F20]/70 dark:text-white/70"
                  }`}
                >
                  {signal.text}
                </span>
                <span className="block min-h-[1.25rem] mt-2 text-xs font-body font-normal text-emerald-700 dark:text-emerald-400">
                  {isActive && "selected" in signal && signal.selected
                    ? landingDiscovery.scoreCaption
                    : ""}
                </span>
              </span>
              <span
                className={`font-display text-2xl flex-shrink-0 transition-all duration-300 ${
                  isActive ? "text-[#F4664D] opacity-100" : "opacity-0"
                }`}
                aria-hidden="true"
              >
                &rarr;
              </span>
            </motion.button>
          );
        })}
      </div>

      {/* Flow thread into Scene 03 */}
      <div className="w-full mt-10 sm:mt-16 lg:mt-24">
        <SociqFlowPath height={140} />
      </div>
    </section>
  );
}
