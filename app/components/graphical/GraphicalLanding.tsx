import GraphicalNav from "./GraphicalNav";
import GraphicalHero from "./GraphicalHero";
import GraphicalPathShowcase from "./GraphicalPathShowcase";
import GraphicalDreamSection from "./GraphicalDreamSection";
import GraphicalAgentWorkspace from "./GraphicalAgentWorkspace";
import GraphicalFeaturesGrid from "./GraphicalFeaturesGrid";
import GraphicalDeliverables from "./GraphicalDeliverables";
import GraphicalPricing from "./GraphicalPricing";
import GraphicalFaq from "./GraphicalFaq";
import GraphicalFooterMobbin from "./GraphicalFooterMobbin";
import DeferredReactionDrop from "./DeferredReactionDrop";
import "./landing.css";
import "./graphical.css";

export default function GraphicalLanding() {
  return (
    <div className="graphical-page min-h-screen relative bg-white text-[#171717] selection:bg-[#FFC24B] selection:text-[#140B12] dark:bg-[#090909] dark:text-[#F5F5F5]">
      {/* Accessible Skip to content */}
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-4 focus:left-4 focus:z-[60] focus:rounded-full focus:bg-[#171717] focus:px-5 focus:py-2.5 focus:text-sm focus:font-semibold focus:text-white"
      >
        Skip to content
      </a>

      {/* Minimal Floating Nav */}
      <GraphicalNav />

      {/* Existing SOCIQ post-load reaction burst effect (strictly preserved;
          deferred until after load + idle so it stays off the critical path) */}
      <DeferredReactionDrop />

      {/* Mobbin-Style Sticky Reveal Architecture: Parent isolate bg-[#180614] */}
      <div className="relative isolate bg-[#180614]">
        {/* Main flow with rounded bottom edge that lifts up as you scroll */}
        <main
          id="main-content"
          className="relative z-[2] -mb-8 sm:-mb-12 overflow-clip rounded-b-[32px] sm:rounded-b-[48px] bg-white shadow-[0_30px_90px_rgba(0,0,0,0.25)]"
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
  );
}
