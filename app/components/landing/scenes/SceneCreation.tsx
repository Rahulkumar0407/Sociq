"use client";

import { landingCreation } from "@/content/landing";
import { useLandingFlow } from "../LandingFlowContext";
import ThoughtTransformer from "../visuals/ThoughtTransformer";
import BlurFade from "@/app/components/ui/BlurFade";

/**
 * Creation scene — kinetic text is the interface.
 * Short message + one transformation object. The words do the explaining.
 */
export default function SceneCreation() {
  const { signal, hasChosen } = useLandingFlow();

  // An actively chosen, matched discovery signal feeds this transformation
  // directly — THIS IDEA becomes THIS POST. Filtered noise never reaches
  // creation; the canonical demo plays otherwise.
  const chained = hasChosen && signal.isMatched;
  const rawIdea = chained ? signal.headline : landingCreation.transformation.rawIdea;
  const refinedThought = chained
    ? signal.headline
    : landingCreation.transformation.refinedThought;

  return (
    <section
      id="scene-create"
      className="relative mx-auto w-full max-w-[1360px] px-4 sm:px-6 lg:px-12 py-12 sm:py-20 scroll-mt-28"
    >
      <BlurFade yOffset={12}>
        <div className="max-w-3xl mx-auto text-center">
          <h2 className="font-display font-bold text-3xl sm:text-5xl text-[var(--land-ink)] leading-tight">
            {landingCreation.statement}
          </h2>
        </div>
      </BlurFade>

      <div className="mt-10 sm:mt-12 flex justify-center">
        <ThoughtTransformer
          raw={rawIdea}
          filterLine={landingCreation.transformation.personaFilter}
          final={refinedThought}
          chainLabel={chained ? signal.topic : null}
        />
      </div>
    </section>
  );
}
