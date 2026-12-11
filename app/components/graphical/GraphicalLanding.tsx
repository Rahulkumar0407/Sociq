"use client";

import React, { useState, useMemo, useCallback } from "react";
import dynamic from "next/dynamic";
import GraphicalNav from "./GraphicalNav";
import GraphicalHero from "./GraphicalHero";

// Below-the-fold sections: code-split via next/dynamic but SERVER-RENDERED
// (ssr default true) so essential text, headings, links and CTAs are present
// in the initial HTML without JavaScript. Only their client JS is split out
// and hydrates after the initial HTML/CSS paint.
const GraphicalPathShowcase = dynamic(() => import("./GraphicalPathShowcase"));
const GraphicalDreamSection = dynamic(() => import("./GraphicalDreamSection"));
const GraphicalAgentWorkspace = dynamic(() => import("./GraphicalAgentWorkspace"));
const GraphicalFeaturesGrid = dynamic(() => import("./GraphicalFeaturesGrid"));
const GraphicalDeliverables = dynamic(() => import("./GraphicalDeliverables"));
const GraphicalPricing = dynamic(() => import("./GraphicalPricing"));
const GraphicalFaq = dynamic(() => import("./GraphicalFaq"));
const GraphicalFooterMobbin = dynamic(() => import("./GraphicalFooterMobbin"));
import { StudioContext, type LoadedTake } from "@/app/components/sunset/studio-context";
import { ToastProvider } from "@/app/components/sunset/Toast";
import ReactionDrop from "@/app/components/sunset/social/ReactionDrop";
import "./graphical.css";

export default function GraphicalLanding() {
  const [loadedTake, setLoadedTake] = useState<LoadedTake | null>(null);

  const loadTake = useCallback((take: LoadedTake) => setLoadedTake(take), []);
  const clearTake = useCallback(() => setLoadedTake(null), []);

  const studioValue = useMemo(
    () => ({ loadedTake, loadTake, clearTake }),
    [loadedTake, loadTake, clearTake],
  );

  return (
    <StudioContext.Provider value={studioValue}>
      <ToastProvider>
        <div className="graphical-page min-h-screen relative bg-white text-[#171717] selection:bg-[#FFC24B] selection:text-[#140B12]">
          {/* Accessible Skip to content */}
          <a
            href="#main-content"
            className="sr-only focus:not-sr-only focus:fixed focus:top-4 focus:left-4 focus:z-[60] focus:rounded-full focus:bg-[#171717] focus:px-5 focus:py-2.5 focus:text-sm focus:font-semibold focus:text-white"
          >
            Skip to content
          </a>

          {/* Minimal Floating Nav */}
          <GraphicalNav />

          {/* Existing SOCIQ post-load reaction burst effect (strictly preserved) */}
          <ReactionDrop />

          {/* Mobbin-Style Sticky Reveal Architecture: Parent isolate bg-[#180614] */}
          <div className="relative isolate bg-[#180614]">
            {/* Main flow with rounded bottom edge that lifts up as you scroll */}
            <main
              id="main-content"
              className="relative z-[2] -mb-8 sm:-mb-12 overflow-clip rounded-b-[32px] sm:rounded-b-[48px] bg-white shadow-[0_24px_56px_rgba(0,0,0,0.22)]"
            >
              {/* Section 1: Hero with Pill Logo & Interactive Token Sentence */}
              <GraphicalHero />

              {/* Section 2: Path.cv 3 Social Screens (Instagram, X, LinkedIn Cards) */}
              <GraphicalPathShowcase />

              {/* Section 3: The Dream Section (HeyClicky roller-coaster arches with hearts/likes & Rahul Kumar founder manifesto) */}
              <GraphicalDreamSection />

              {/* Section 4: Agent Workspace with Chat & Topic Radar Station UI */}
              <GraphicalAgentWorkspace />

              {/* Section 5: Design Language 2-Column Features Grid */}
              <GraphicalFeaturesGrid />

              {/* Section 6: Deliverables 3-Column Card Container */}
              <GraphicalDeliverables />

              {/* Section 7: Rounded Dark Pricing Card */}
              <GraphicalPricing />

              {/* Section 8: Hairline Accordion FAQ */}
              <GraphicalFaq />
            </main>

            {/* Sticky Anchor: Static at bottom of viewport, revealed as main moves up */}
            <div className="sticky bottom-0 z-[1] w-full">
              <GraphicalFooterMobbin />
            </div>
          </div>
        </div>
      </ToastProvider>
    </StudioContext.Provider>
  );
}
