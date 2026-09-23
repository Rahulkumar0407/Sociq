"use client";

import { useState } from "react";
import { motion, useReducedMotion } from "motion/react";
import { landingPersona } from "@/content/landing";
import PersonaObject from "../visuals/PersonaObject";
import BlurFade from "@/app/components/ui/BlurFade";

const TAB_LABEL: Record<string, string> = {
  creator: "Creator",
  expert: "Researcher",
  builder: "Founder",
};

/**
 * Persona scene — the identity object is the hero.
 * Short message + one strong visual object + interaction.
 */
export default function ScenePersona() {
  const reduce = useReducedMotion();
  const [activeArchetype, setActiveArchetype] = useState(0);
  const current = landingPersona.archetypes[activeArchetype];

  return (
    <section
      id="scene-persona"
      className="relative mx-auto w-full max-w-[1360px] px-4 sm:px-6 lg:px-12 py-12 sm:py-16 scroll-mt-28"
    >
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
        <div className="lg:col-span-4 flex flex-col justify-center">
          <BlurFade yOffset={12}>
            <h2 className="font-display font-bold text-3xl sm:text-4xl text-[var(--land-ink)] leading-tight">
              {landingPersona.statement}
            </h2>
          </BlurFade>

          <div
            role="tablist"
            aria-label="Persona archetypes"
            className="mt-6 flex items-center gap-5 border-b border-[#8A2E5E]/15 dark:border-white/15 self-start"
          >
            {landingPersona.archetypes.map((arch, idx) => {
              const isActive = activeArchetype === idx;
              return (
                <button
                  key={arch.id}
                  role="tab"
                  aria-selected={isActive}
                  type="button"
                  onClick={() => setActiveArchetype(idx)}
                  className={`relative pb-2.5 font-mono-tech text-xs uppercase tracking-[0.14em] transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F4664D] rounded-sm ${
                    isActive
                      ? "text-[var(--land-ink)] font-bold"
                      : "text-[var(--land-soft)] hover:text-[var(--land-ink)]"
                  }`}
                >
                  {TAB_LABEL[arch.id] ?? arch.id}
                  {isActive && (
                    <motion.span
                      layoutId="persona-tab-underline"
                      transition={{ duration: reduce ? 0 : 0.35, ease: [0.16, 1, 0.3, 1] }}
                      className="absolute left-0 right-0 -bottom-px h-[2px] bg-[#8A2E5E] dark:bg-[#FFC24B]"
                      aria-hidden="true"
                    />
                  )}
                </button>
              );
            })}
          </div>
          <p className="mt-3 font-mono-tech text-[11px] text-[var(--land-soft)]">
            {current.role} · {current.voice}
          </p>
        </div>

        <div className="lg:col-span-8">
          <PersonaObject
            archetype={current}
            name={landingPersona.activeProfile.name}
            initials="AR"
          />
        </div>
      </div>
    </section>
  );
}
