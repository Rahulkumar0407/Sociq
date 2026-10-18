"use client";

import { Quote, Radar, SendHorizontal } from "lucide-react";
import { sunsetFeatures } from "@/content/sunset";
import Reveal from "./Reveal";

const ICONS = {
  radar: Radar,
  quote: Quote,
  send: SendHorizontal,
} as const;

const ACCENTS = {
  gold: "border-gold/50 bg-gold/15 text-ink",
  vermilion: "border-vermilion/30 bg-vermilion/10 text-vermilion-dark",
  aubergine: "border-aubergine/30 bg-aubergine/10 text-aubergine-dark",
} as const;

/**
 * Capabilities as a versus: on the left, the work done by hand — three
 * scattered fragments, each slightly off its neighbours; on the right, the
 * same capabilities threaded together in one connected workflow.
 */
export default function FeaturesSection() {
  return (
    <section
      id="features"
      className="relative border-t border-ink/8 bg-surface-warm py-20 lg:py-28"
    >
      <div className="mx-auto w-full max-w-[1440px] px-6 lg:px-12">
        <Reveal className="max-w-3xl">
          <h2 className="sunset-serif text-[34px] leading-[1.1] tracking-[-0.02em] text-ink sm:text-[44px] lg:text-[52px]">
            {sunsetFeatures.heading}
          </h2>
          <p className="mt-5 max-w-[52ch] text-lg leading-relaxed text-ink-muted">
            {sunsetFeatures.sub}
          </p>
        </Reveal>

        <div className="mt-12 grid gap-12 lg:grid-cols-2 lg:gap-16">
          {/* By hand — the fragments */}
          <Reveal>
            <p className="sunset-mono text-[11px] font-semibold tracking-[0.14em] text-ink-subtle uppercase">
              {sunsetFeatures.manualLabel}
            </p>
            <div className="sx-manual mt-6">
              {sunsetFeatures.items.map((item) => (
                <p key={item.key} className="sx-manual-chip">
                  {item.manual}
                </p>
              ))}
            </div>
          </Reveal>

          {/* With SOCIQ — the thread */}
          <Reveal delay={110}>
            <p className="sunset-mono text-[11px] font-semibold tracking-[0.14em] text-vermilion-ink uppercase">
              {sunsetFeatures.sociqLabel}
            </p>
            <div className="sx-thread mt-6">
              <span aria-hidden="true" className="sx-thread-line" />
              {sunsetFeatures.items.map((item) => {
                const Icon = ICONS[item.icon];
                return (
                  <div key={item.key} className="sx-thread-step">
                    <span
                      aria-hidden="true"
                      className={`sx-thread-node ${ACCENTS[item.accent]}`}
                    >
                      <Icon className="h-4 w-4" />
                    </span>
                    <div className="min-w-0">
                      <h3 className="text-[15px] font-bold text-ink">
                        {item.title}
                      </h3>
                      <p className="mt-1 text-[14px] leading-relaxed text-ink-muted">
                        {item.sociq}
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
