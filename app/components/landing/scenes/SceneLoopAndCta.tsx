"use client";

import { useState } from "react";
import { ArrowRight } from "lucide-react";
import ShimmerButton from "../primitives/ShimmerButton";
import { landingMemoryLoop, landingNav } from "@/content/landing";
import { useLandingFlow } from "../LandingFlowContext";
import MemoryFlow from "../visuals/MemoryFlow";

export default function SceneLoopAndCta() {
  const { signal, refinedThought, approved } = useLandingFlow();
  const pool = landingMemoryLoop.upcoming;
  const [freshIdx, setFreshIdx] = useState(0);
  const [cycledRetired, setCycledRetired] = useState<{ topic: string; text: string } | null>(null);
  const fresh = pool[freshIdx % pool.length];
  const retired = cycledRetired ?? (approved ? { topic: signal.topic, text: refinedThought } : landingMemoryLoop.usedIdea);

  const runNextCycle = () => {
    setCycledRetired({ topic: fresh.topic, text: fresh.text });
    setFreshIdx((index) => (index + 1) % pool.length);
  };

  return (
    <section id="memory" className="relative mx-auto w-full max-w-[1280px] scroll-mt-28 px-4 py-16 sm:px-6 sm:py-20 lg:px-8">
      <div className="mb-10 sm:mb-14">
        <p className="font-mono-tech text-[11px] uppercase tracking-[0.2em] text-[#8A2E5E] dark:text-[#FFC24B]">07 / Remember</p>
        <h2 className="sociq-display-lg mt-3 font-display text-3xl font-medium leading-tight text-[var(--land-ink)] sm:text-4xl">{landingMemoryLoop.statement}</h2>
        <p className="mt-3 font-body text-sm text-[var(--land-soft)]">{landingMemoryLoop.sub}</p>
      </div>

      <MemoryFlow retired={retired} fresh={fresh} onNext={runNextCycle} />

      <div data-gsap-scene="cta" className="mt-20 flex flex-col items-center text-center sm:mt-28">
        <p className="font-mono-tech text-[11px] uppercase tracking-[0.2em] text-[#8A2E5E] dark:text-[#FFC24B]">SOCIQ</p>
        <h3 className="sociq-display-lg sociq-editorial mt-3 max-w-3xl text-4xl leading-[1.02] text-[var(--land-ink)] sm:text-5xl">{landingMemoryLoop.cta.headline}</h3>
        <p className="mt-4 max-w-md font-body text-sm leading-relaxed text-[var(--land-soft)] sm:text-base">{landingMemoryLoop.cta.sub}</p>
        <div className="mt-7">
          <ShimmerButton href={landingNav.loginHref} ariaLabel="Build your SOCIQ" className="rounded-xl">
            <span>{landingMemoryLoop.cta.buttonText}</span>
            <ArrowRight className="h-4 w-4" />
          </ShimmerButton>
        </div>
      </div>
    </section>
  );
}
