"use client";

import React, { useState } from "react";
import { ChevronDown } from "lucide-react";

interface FaqItem {
  question: string;
  answer: string;
}

const FAQ_ITEMS: FaqItem[] = [
  {
    question: "Who is SOCIQ for?",
    answer:
      "SOCIQ is for anyone who wants to share their knowledge, ideas, or work online—creators, engineers, designers, professionals, and builders who want to write good posts without spending hours from scratch.",
  },
  {
    question: "What does SOCIQ do?",
    answer:
      "SOCIQ helps you find interesting topics, write drafts in your own voice, format one post for LinkedIn, X, and Instagram, keep track of past ideas, and review everything before sharing.",
  },
  {
    question: "How does SOCIQ match my writing style?",
    answer:
      "You can share examples of how you like to write or set simple preferences. SOCIQ learns your preferred tone and avoids generic AI buzzwords so every post sounds natural.",
  },
  {
    question: "Which platforms are supported?",
    answer:
      "SOCIQ formats posts specifically for LinkedIn, X (Twitter), and Instagram. Each platform gets the layout that fits best, including longform posts, short threads, and carousel slide briefs.",
  },
  {
    question: "How does SOCIQ help prevent repeating topics?",
    answer:
      "SOCIQ keeps a history of the topics and ideas you have already covered. When you create new posts, it helps you explore fresh angles instead of repeating the same points.",
  },
  {
    question: "Can I edit posts before they are published?",
    answer:
      "Yes, always. You can review, edit, or rewrite any draft inside the studio before scheduling or sharing it.",
  },
  {
    question: "Does anything ever publish without my approval?",
    answer:
      "Never. You are in complete control. Nothing is published or scheduled until you review and approve it.",
  },
];

export default function GraphicalFaq() {
  const [openIdx, setOpenIdx] = useState<number | null>(0);

  const toggleItem = (idx: number) => {
    setOpenIdx((prev) => (prev === idx ? null : idx));
  };

  return (
    <section className="relative px-4 sm:px-8 py-20 sm:py-28 overflow-hidden">
      <div className="max-w-[800px] mx-auto text-left">
        {/* Section Heading */}
        <h2 className="graphical-heading text-left text-[#171717] font-medium mb-12 sm:mb-16">
          FAQ
        </h2>

        {/* Accordion List — exact Graphical UI reference layout */}
        <div className="border-t border-black/10 divide-y divide-black/10">
          {FAQ_ITEMS.map((item, idx) => {
            const isOpen = openIdx === idx;
            return (
              <div key={idx} className="py-6 sm:py-7">
                <button
                  type="button"
                  onClick={() => toggleItem(idx)}
                  aria-expanded={isOpen}
                  className="w-full flex items-center justify-between gap-4 text-left group focus:outline-none focus-visible:ring-2 focus-visible:ring-[#FFC24B] rounded-lg"
                >
                  <h3 className="text-lg sm:text-xl font-normal text-[#171717] group-hover:text-black">
                    {item.question}
                  </h3>
                  <span
                    className={`w-6 h-6 rounded-full flex items-center justify-center text-[#737373] transition-transform duration-200 ${
                      isOpen ? "rotate-180" : "rotate-0"
                    }`}
                  >
                    <ChevronDown className="w-4 h-4" />
                  </span>
                </button>

                {isOpen && (
                  <div className="mt-4 pr-8 text-[15px] sm:text-base leading-relaxed text-[#737373] animate-in fade-in duration-200">
                    <p>{item.answer}</p>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
