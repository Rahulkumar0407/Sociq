"use client";

import { useState } from "react";
import { motion, AnimatePresence, useReducedMotion } from "motion/react";
import { Plus, HelpCircle } from "lucide-react";
import { landingFaq } from "@/content/landing";

export default function SceneFaq() {
  const reduce = useReducedMotion();
  const [openIndex, setOpenIndex] = useState<number | null>(0);

  return (
    <section
      id="faq"
      className="py-12 sm:py-16 px-4 sm:px-6 lg:px-12 max-w-[1360px] mx-auto w-full relative"
    >
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-16 w-full items-start">
        {/* Left Column: Title & Subtitle */}
        <div className="lg:col-span-5">
          <div className="lg:sticky lg:top-36">
            <span className="inline-flex items-center gap-2 text-xs font-mono-tech uppercase tracking-[0.2em] text-[#8A2E5E] dark:text-[#FFC24B] font-bold mb-3">
              <HelpCircle className="w-3.5 h-3.5" />
              <span>{landingFaq.eyebrow}</span>
            </span>

            <h2 className="font-display font-bold text-2xl sm:text-3xl text-[var(--land-ink)] leading-tight">
              {landingFaq.title}
            </h2>

            {landingFaq.sub && (
              <p className="mt-3 text-sm font-body text-[var(--land-soft)] leading-relaxed">
                {landingFaq.sub}
              </p>
            )}
          </div>
        </div>

        {/* Right Column: Clean Accordion */}
        <div className="lg:col-span-7 flex flex-col">
          {landingFaq.items.map((item, idx) => {
            const isOpen = openIndex === idx;

            return (
              <div
                key={item.q}
                className="border-b border-[#8A2E5E]/12 dark:border-white/10 first:border-t"
              >
                <button
                  type="button"
                  onClick={() => setOpenIndex(isOpen ? null : idx)}
                  aria-expanded={isOpen}
                  className="w-full py-4 flex items-center justify-between text-left gap-4 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F4664D]"
                >
                  <span className="font-display font-bold text-base sm:text-lg text-[var(--land-ink)]">
                    {item.q}
                  </span>
                  <span
                    className={`w-7 h-7 rounded-full border border-[#8A2E5E]/20 dark:border-white/20 flex items-center justify-center flex-shrink-0 transition-transform duration-300 ${
                      isOpen ? "rotate-45 bg-[#8A2E5E] text-white" : "text-[var(--land-soft)]"
                    }`}
                  >
                    <Plus className="w-3.5 h-3.5" />
                  </span>
                </button>

                <AnimatePresence initial={false}>
                  {isOpen && (
                    <motion.div
                      initial={reduce ? false : { height: 0, opacity: 0 }}
                      animate={{ height: "auto", opacity: 1 }}
                      exit={{ height: 0, opacity: 0 }}
                      transition={{ duration: 0.3, ease: [0.16, 1, 0.3, 1] }}
                      className="overflow-hidden"
                    >
                      <p className="font-body text-sm text-[var(--land-soft)] leading-relaxed pb-5 max-w-2xl">
                        {item.a}
                      </p>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
