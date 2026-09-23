"use client";

import { landingDiscovery } from "@/content/landing";
import { useLandingFlow } from "../LandingFlowContext";
import SignalField from "../visuals/SignalField";
import BlurFade from "@/app/components/ui/BlurFade";

/**
 * Discovery scene — the signal field is the interface.
 * Short message + one atmospheric object + selection interaction.
 */
export default function SceneDiscovery() {
  const { signal, selectSignal } = useLandingFlow();

  return (
    <section
      id="scene-ideas"
      className="relative mx-auto w-full max-w-[1360px] px-4 sm:px-6 lg:px-12 py-12 sm:py-16 scroll-mt-28"
    >
      <BlurFade yOffset={12}>
        <h2 className="font-display font-bold text-3xl sm:text-4xl text-[var(--land-ink)]">
          {landingDiscovery.statement}
        </h2>
      </BlurFade>

      <div className="mt-6">
        <SignalField
          topics={landingDiscovery.floatingTopics}
          signals={landingDiscovery.signals}
          selectedId={signal.id === "sig-default" ? landingDiscovery.signals[0].id : signal.id}
          onSelect={selectSignal}
        />
      </div>
    </section>
  );
}
