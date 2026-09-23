"use client";

import { useState } from "react";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { landingMemoryLoop, landingNav } from "@/content/landing";
import MemoryFlow from "../visuals/MemoryFlow";
import BlurFade from "@/app/components/ui/BlurFade";

/**
 * Memory + CTA — the loop demonstrates itself, then one minimal line
 * resolves the story. No explanatory prose anywhere in this section.
 */
export default function SceneLoopAndCta() {
  const pool = landingMemoryLoop.upcoming;
  const [freshIdx, setFreshIdx] = useState(0);
  const [retired, setRetired] = useState<{ topic: string; text: string }>({
    topic: landingMemoryLoop.usedIdea.topic,
    text: landingMemoryLoop.usedIdea.text,
  });
  const fresh = pool[freshIdx % pool.length];

  const runNextCycle = () => {
    setRetired({ topic: fresh.topic, text: fresh.text });
    setFreshIdx((i) => (i + 1) % pool.length);
  };

  return (
    <section
      id="scene-loop"
      className="relative mx-auto w-full max-w-[1360px] px-4 sm:px-6 lg:px-12 py-12 sm:py-16 scroll-mt-28"
    >
      <MemoryFlow retired={retired} fresh={fresh} onNext={runNextCycle} />

      {/* CTA — minimal typography in the open field */}
      <BlurFade yOffset={12}>
        <div className="mt-20 sm:mt-28 text-center flex flex-col items-center max-w-3xl mx-auto">
          <h3 className="sociq-display-lg font-display font-bold text-3xl sm:text-5xl text-[var(--land-ink)] leading-[1.08]">
            {landingMemoryLoop.cta.headline}
          </h3>
          <p className="mt-4 font-body text-sm sm:text-base text-[var(--land-soft)] leading-relaxed">
            {landingMemoryLoop.cta.sub}
          </p>
          <div className="mt-7">
            <Link
              href={landingNav.loginHref}
              className="px-9 py-4 rounded-full font-body text-sm font-bold text-white bg-[#8A2E5E] hover:bg-[#72234c] dark:bg-[#FFC24B] dark:text-[#2B0F20] dark:hover:bg-[#ffcd6b] shadow-2xl shadow-[#8A2E5E]/30 transition-all duration-200 hover:scale-[1.03] active:scale-[0.98] cursor-pointer focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#FFC24B] inline-flex items-center gap-2.5"
            >
              <span>{landingMemoryLoop.cta.buttonText}</span>
              <ArrowRight className="w-4 h-4" />
            </Link>
          </div>
        </div>
      </BlurFade>
    </section>
  );
}
