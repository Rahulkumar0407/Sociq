"use client";

import { useState } from "react";
import { motion } from "motion/react";
import { Search, PenLine, UserCheck } from "lucide-react";
import { useStableReducedMotion } from "@/app/components/landing/product";

interface SetupSequenceProps {
  cardTitle: string;
  step1: string;
  step2: string;
  step3: string;
}

/**
 * SetupSequence — SOCIQ "how social works" rail.
 * Deliberately NOT a card: open hairline sequence with numbered steps
 * and a progress trace. Copy defaults are overridden at the call site
 * with SOCIQ truth (assisted publishing — human approves, then human
 * publishes via the platform composer).
 */
const ICONS = [Search, PenLine, UserCheck];

export default function SetupSequence({
  cardTitle,
  step1,
  step2,
  step3,
}: SetupSequenceProps) {
  const reduced = useStableReducedMotion();
  const [active, setActive] = useState(1);
  const steps = [step1, step2, step3];

  return (
    <div>
      <p className="font-mono-tech text-[11px] font-bold uppercase tracking-[0.18em] text-[#8A2E5E] dark:text-[#FFC24B]">
        {cardTitle}
      </p>
      <ol className="mt-6 grid gap-0 sm:grid-cols-3">
        {steps.map((label, i) => {
          const index = i + 1;
          const on = active === index;
          const done = active > index;
          const Icon = ICONS[i];
          return (
            <li key={label} className="relative">
              {i < steps.length - 1 && (
                <span
                  aria-hidden="true"
                  className="absolute left-[28px] top-[22px] hidden h-px w-[calc(100%-56px)] bg-[#8A2E5E]/15 dark:bg-white/10 sm:block"
                />
              )}
              <button
                type="button"
                onClick={() => setActive(index)}
                aria-current={on ? "step" : undefined}
                className="group relative flex w-full items-start gap-4 rounded-[12px] p-2 text-left focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#F4664D]/25"
              >
                <motion.span
                  animate={reduced ? undefined : { scale: on ? 1.06 : 1 }}
                  transition={{ duration: 0.3, ease: [0.16, 1, 0.3, 1] }}
                  className={`relative z-10 flex h-11 w-11 shrink-0 items-center justify-center rounded-full border transition-colors ${
                    on
                      ? "border-[#2B0F20] bg-[#2B0F20] text-[#FFC24B] dark:border-[#FFC24B] dark:bg-[#FFC24B] dark:text-[#2B0F20]"
                      : done
                        ? "border-[#10B981]/40 bg-[#10B981]/10 text-[#10B981]"
                        : "border-[#8A2E5E]/20 bg-[#FFFDF7] text-[#8A2E5E] dark:border-white/15 dark:bg-white/[0.04] dark:text-[#F4DDBB]"
                  }`}
                >
                  <Icon className="h-4 w-4" aria-hidden="true" />
                </motion.span>
                <span className="min-w-0 pt-0.5">
                  <span
                    className={`block font-mono-tech text-[10px] font-bold uppercase tracking-[0.14em] ${
                      on ? "text-[#F4664D]" : "text-[#966981] dark:text-[#8A91A4]"
                    }`}
                  >
                    Step {index}
                  </span>
                  <span
                    className={`mt-1 block text-[15px] font-bold leading-[1.35] ${
                      on
                        ? "text-[#2B0F20] dark:text-[#FFF6DE]"
                        : "text-[#6E3855] dark:text-[#F4DDBB]"
                    }`}
                  >
                    {label}
                  </span>
                </span>
              </button>
            </li>
          );
        })}
      </ol>
      <p className="mt-4 max-w-[52ch] text-sm leading-[1.6] text-[#6E3855] dark:text-[#F4DDBB]">
        {active === 1 &&
          "SOCIQ scans Hacker News, GitHub, arXiv and research feeds, then keeps what clears a threshold of 75."}
        {active === 2 &&
          "One draft, written to sound like you. Same idea, natively reshaped for LinkedIn, X and Instagram."}
        {active === 3 &&
          "Nothing posts itself. You get notified, you review, and you publish from the platform composer."}
      </p>
    </div>
  );
}

export function SetupSequenceExample() {
  return (
    <SetupSequence
      cardTitle="Preparing Your Dashboard"
      step1="Initializing"
      step2="Syncing Data"
      step3="Finalizing Setup"
    />
  );
}
