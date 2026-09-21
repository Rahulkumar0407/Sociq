"use client";

import { useEffect, useState } from "react";
import { motion, useReducedMotion } from "motion/react";
import { MOTION_TIERS } from "@/app/components/ui/sociq-primitives";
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
      id="scene-ideas"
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
          <span className="flex items-center gap-3 text-xs font-body font-bold tracking-[0.22em] uppercase text-[var(--land-soft)] dark:text-[var(--land-accent)] mb-5">
            <span className="h-[2px] w-7 bg-gradient-to-r from-[#FFC24B] to-[#F4664D]" aria-hidden="true" />
            {landingDiscovery.eyebrow}
          </span>

          <h2 className="font-display font-bold sociq-display-lg text-4xl sm:text-6xl lg:text-7xl text-[var(--land-ink)] dark:text-[var(--land-ink)]">
            {landingDiscovery.titleLine1a}
            <span className="bg-gradient-to-r from-[var(--land-ink)] to-[var(--land-accent)] dark:from-[var(--land-accent)] dark:to-[var(--land-ember)] bg-clip-text text-transparent">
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
          <p className="font-body text-base sm:text-lg text-[var(--land-soft)] dark:text-[var(--land-soft)] font-normal leading-relaxed text-pretty">
            {landingDiscovery.sub}
          </p>
        </motion.div>
      </div>

      {/* Living signal field — one matters, the rest recede */}
      <p className="text-xs font-body font-normal uppercase tracking-[0.18em] text-[var(--land-soft)] dark:text-[var(--land-soft)] mb-2 max-w-5xl">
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
              <span className="font-body font-bold text-xs text-[var(--land-soft)] dark:text-[var(--land-soft)] flex-shrink-0">
                0{idx + 1}
              </span>
              <span className="flex-1">
                <span className="mb-1 flex flex-wrap items-center gap-2 text-xs font-body uppercase font-bold tracking-[0.2em]">
                  <span className="text-[var(--land-soft)] dark:text-[var(--land-soft)]">
                    {signal.source}
                  </span>
                  <span
                    className={`rounded-full border px-2 py-0.5 text-[10px] tracking-[0.14em] ${
                      signal.status === "Kept"
                        ? "border-emerald-500/30 bg-emerald-500/10 text-[var(--land-ok)] dark:text-emerald-400"
                        : "border-[#8A2E5E]/20 bg-black/[0.03] text-[var(--land-soft)] dark:border-white/10 dark:bg-white/5 dark:text-[var(--land-soft)]"
                    }`}
                  >
                    {signal.status} · {signal.score}/100
                  </span>
                </span>
                <span
                  className={`block font-body font-bold tracking-tight text-xl sm:text-3xl transition-colors duration-300 ${
                    isActive
                      ? "text-[var(--land-ink)] dark:text-[var(--land-ink)]"
                        : "text-[var(--land-ink)] dark:text-[var(--land-ink)]"
                  }`}
                >
                  {signal.text}
                </span>
                <span className="block min-h-[1.25rem] mt-2 text-xs font-body font-normal text-[var(--land-soft)] dark:text-[var(--land-soft)]">
                  {isActive ? signal.reason : ""}
                </span>
              </span>
              <span
                className={`font-display text-2xl flex-shrink-0 transition-all duration-300 ${
                  isActive ? "text-[var(--land-ember)] opacity-100" : "opacity-0"
                }`}
                aria-hidden="true"
              >
                &rarr;
              </span>
            </motion.button>
          );
        })}
      </div>
    </section>
  );
}
