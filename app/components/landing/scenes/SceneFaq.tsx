"use client";

import { useState } from "react";
import { motion, AnimatePresence, useReducedMotion } from "motion/react";
import { Plus } from "lucide-react";
import { MOTION_TIERS, SociqFlowPath } from "@/app/components/ui/sociq-primitives";
import { landingFaq } from "@/content/landing";

export default function SceneFaq() {
  const reduce = useReducedMotion();
  const [open, setOpen] = useState<number | null>(0);

  return (
    <section
      id="faq"
      className="py-16 sm:py-24 lg:py-36 px-4 sm:px-6 lg:px-12 max-w-[1360px] mx-auto w-full relative overflow-visible"
    >
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-8 w-full">
        {/* Left: sticky header */}
        <div className="lg:col-span-5">
          <div className="lg:sticky lg:top-32">
            <motion.span
              initial={reduce ? false : { opacity: 0, y: 10 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, amount: 0.15 }}
              transition={MOTION_TIERS.fast}
              className="flex items-center gap-3 text-xs font-body font-bold tracking-[0.22em] uppercase text-[var(--land-soft)] dark:text-[var(--land-accent)] mb-5"
            >
              <span className="h-[2px] w-7 bg-gradient-to-r from-[#FFC24B] to-[#F4664D]" aria-hidden="true" />
              {landingFaq.eyebrow}
            </motion.span>

            <motion.h2
              initial={reduce ? false : { opacity: 0, y: 16, filter: "blur(10px)" }}
              whileInView={{ opacity: 1, y: 0, filter: "blur(0px)" }}
              viewport={{ once: true, amount: 0.15 }}
              transition={MOTION_TIERS.medium}
              className="font-display font-bold sociq-display-lg text-4xl sm:text-6xl text-[var(--land-ink)] dark:text-[var(--land-ink)]"
            >
              {landingFaq.titleA}
              <span className="block">
                {landingFaq.titleBeforeAccent}
                <span className="bg-gradient-to-r from-[var(--land-ink)] to-[var(--land-accent)] dark:from-[var(--land-accent)] dark:to-[var(--land-ember)] bg-clip-text text-transparent">
                  {landingFaq.titleAccent}
                </span>
              </span>
            </motion.h2>
          </div>
        </div>

        {/* Right: editorial accordion — rows, no boxes */}
        <div className="lg:col-span-7">
          {landingFaq.items.map((item, idx) => {
            const isOpen = open === idx;
            return (
              <motion.div
                key={item.q}
                initial={reduce ? false : { opacity: 0, y: 16 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true, amount: 0.15 }}
                transition={{ ...MOTION_TIERS.medium, delay: idx * 0.05 }}
                className="border-t border-[#8A2E5E]/12 dark:border-white/10 last:border-b"
              >
                <button
                  type="button"
                  onClick={() => setOpen(isOpen ? null : idx)}
                  aria-expanded={isOpen}
                  className="w-full flex items-center justify-between gap-6 py-6 text-left cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F4664D]/60 rounded-sm group"
                >
                  <span
                    className={`font-body font-bold text-xl sm:text-2xl tracking-tight transition-colors duration-300 ${
                      isOpen
                        ? "text-[var(--land-ink)] dark:text-[var(--land-ink)]"
                        : "text-[var(--land-ink)] dark:text-[var(--land-ink)] group-hover:text-[var(--land-ink)] dark:group-hover:text-[var(--land-ink)]"
                    }`}
                  >
                    {item.q}
                  </span>
                  <span
                    className={`w-9 h-9 rounded-full border flex items-center justify-center flex-shrink-0 transition-all duration-300 ${
                      isOpen
                        ? "bg-[var(--land-ink)] dark:bg-[var(--land-ink)] border-[var(--land-ink)] dark:border-[var(--land-ink)] text-[var(--land-ondeep)] dark:text-[var(--land-deep)] rotate-45"
                        : "border-[#8A2E5E]/20 dark:border-white/15 text-[var(--land-soft)] dark:text-[var(--land-soft)]"
                    }`}
                  >
                    <Plus className="w-4 h-4" />
                  </span>
                </button>
                <AnimatePresence initial={false}>
                  {isOpen && (
                    <motion.div
                      initial={{ height: 0, opacity: 0 }}
                      animate={{ height: "auto", opacity: 1 }}
                      exit={{ height: 0, opacity: 0 }}
                      transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
                      className="overflow-hidden"
                    >
                      <p className="font-body text-base sm:text-lg font-normal text-[var(--land-soft)] dark:text-[var(--land-soft)] leading-relaxed text-pretty pb-7 pr-4 sm:pr-16 max-w-[60ch]">
                        {item.a}
                      </p>
                    </motion.div>
                  )}
                </AnimatePresence>
              </motion.div>
            );
          })}
        </div>
      </div>

      {/* Flow thread into footer */}
      <div className="w-full mt-10 sm:mt-16 lg:mt-24">
        <SociqFlowPath height={120} flip />
      </div>
    </section>
  );
}
