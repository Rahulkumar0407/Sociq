"use client";

import { useCallback, useMemo, useState } from "react";
import DispatchSection from "./DispatchSection";
import DiscoverySection from "./DiscoverySection";
import FaqSection from "./FaqSection";
import FeaturesSection from "./FeaturesSection";
import FinalCta from "./FinalCta";
import FormatsSection from "./FormatsSection";
import HeroSection from "./HeroSection";
import LedgerSection from "./LedgerSection";
import RedlineSection from "./RedlineSection";
import SociqEntryLoader from "./SociqEntryLoader";
import ReactionDrop from "./social/ReactionDrop";
import SunsetFooter from "./SunsetFooter";
import SunsetNav from "./SunsetNav";
import { ToastProvider } from "./Toast";
import VoiceSection from "./VoiceSection";
import { StudioContext, type LoadedTake } from "./studio-context";

/**
 * SOCIQ landing — Sunset Bands.
 *
 * A self-contained light page: all tokens, fonts and surfaces are scoped
 * under `.sunset-page` so the dashboard's theme never leaks in (or out).
 * Interactive state that spans sections (the take loaded from the topic
 * radar into the hero studio card) lives here in one context.
 */
export default function SunsetLanding() {
  const [loadedTake, setLoadedTake] = useState<LoadedTake | null>(null);
  /* Branded entry transition — once per session, never on rerenders. */
  const [entryDone, setEntryDone] = useState(false);
  const handleEntryDone = useCallback(() => setEntryDone(true), []);

  const loadTake = useCallback((take: LoadedTake) => setLoadedTake(take), []);
  const clearTake = useCallback(() => setLoadedTake(null), []);
  const studioValue = useMemo(
    () => ({ loadedTake, loadTake, clearTake }),
    [loadedTake, loadTake, clearTake],
  );

  return (
    <StudioContext.Provider value={studioValue}>
      <ToastProvider>
        <div className="sunset-page">
          <a
            href="#hero"
            className="sr-only focus:not-sr-only focus:fixed focus:top-4 focus:left-4 focus:z-[60] focus:rounded-full focus:bg-ink focus:px-5 focus:py-2.5 focus:text-sm focus:font-semibold focus:text-surface"
          >
            Skip to content
          </a>
          <SunsetNav />
          {!entryDone && <SociqEntryLoader onDone={handleEntryDone} />}
          {/* One bounded reaction shower after the entry transition releases the page. */}
          {entryDone && <ReactionDrop />}
          <main>
            <HeroSection />
            <DiscoverySection />
            <RedlineSection />
            <FormatsSection />
            <VoiceSection />
            <DispatchSection />
            <LedgerSection />
            <FeaturesSection />
            <FaqSection />
            <FinalCta />
          </main>
          <SunsetFooter />
        </div>
      </ToastProvider>
    </StudioContext.Provider>
  );
}
