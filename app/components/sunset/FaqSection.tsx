"use client";

import { ChevronDown } from "lucide-react";
import { useState } from "react";
import { sunsetFaq } from "@/content/sunset";
import Reveal from "./Reveal";

/** Single-open FAQ accordion built on native buttons + aria-controls. */
export default function FaqSection() {
  const [openIndex, setOpenIndex] = useState<number | null>(0);

  return (
    <section
      id="faq"
      className="relative border-t border-ink/8 bg-surface py-20 lg:py-28"
    >
      <div className="mx-auto w-full max-w-[1440px] px-6 lg:px-12">
        <div className="grid gap-10 lg:grid-cols-12">
          <Reveal className="lg:col-span-4">
            <h2 className="sunset-serif text-[34px] leading-[1.1] tracking-[-0.02em] text-ink sm:text-[44px]">
              {sunsetFaq.heading}
            </h2>
          </Reveal>

          <Reveal className="lg:col-span-8" delay={90}>
            <div className="divide-y divide-ink/12 border-t border-b border-ink/12">
              {sunsetFaq.items.map((item, index) => {
                const open = openIndex === index;
                return (
                  <div key={item.question}>
                    <h3>
                      <button
                        type="button"
                        id={`faq-question-${index}`}
                        aria-expanded={open}
                        aria-controls={`faq-answer-${index}`}
                        onClick={() => setOpenIndex(open ? null : index)}
                        className="flex w-full items-center justify-between gap-6 py-5 text-left transition-colors hover:text-vermilion-ink"
                      >
                        <span className="text-base font-semibold text-ink sm:text-lg">
                          {item.question}
                        </span>
                        <ChevronDown
                          aria-hidden="true"
                          className={`h-5 w-5 shrink-0 text-ink-muted transition-transform duration-300 ${open ? "rotate-180" : ""}`}
                        />
                      </button>
                    </h3>
                    <div
                      id={`faq-answer-${index}`}
                      role="region"
                      aria-labelledby={`faq-question-${index}`}
                      hidden={!open}
                      className="pb-6"
                    >
                      <p className="max-w-[68ch] text-[15px] leading-relaxed text-ink-muted">
                        {item.answer}
                      </p>
                    </div>
                  </div>
                );
              })}
            </div>
          </Reveal>
        </div>
      </div>
    </section>
  );
}
