"use client";

import { createContext, useCallback, useContext, useMemo, useState } from "react";
import type { ReactNode } from "react";
import { landingCreation, landingDiscovery } from "@/content/landing";

export interface FlowSignal {
  id: string;
  topic: string;
  source: string;
  headline: string;
  /** False for signals the persona filter rejects (they never reach creation). */
  isMatched: boolean;
}

interface LandingFlow {
  /** Signal the visitor selected in the discovery field. Drives creation + channels. */
  signal: FlowSignal;
  /** True once the visitor has actively chosen a signal (labels the chain as theirs). */
  hasChosen: boolean;
  selectSignal: (id: string) => void;
}

const LandingFlowContext = createContext<LandingFlow | null>(null);

const DEFAULT_SIGNAL: FlowSignal = {
  id: "sig-default",
  topic: "AI & Creative Tools",
  source: "Spotted online",
  headline: landingCreation.transformation.rawIdea,
  isMatched: true,
};

export function LandingFlowProvider({ children }: { children: ReactNode }) {
  const [signalId, setSignalId] = useState<string | null>(null);

  const selectSignal = useCallback((id: string) => {
    setSignalId(id);
  }, []);

  const value = useMemo<LandingFlow>(() => {
    const found = landingDiscovery.signals.find((s) => s.id === signalId);
    return {
      signal: found
        ? {
            id: found.id,
            topic: found.topic,
            source: found.source,
            headline: found.headline,
            isMatched: found.isMatched,
          }
        : DEFAULT_SIGNAL,
      hasChosen: signalId !== null,
      selectSignal,
    };
  }, [signalId, selectSignal]);

  return <LandingFlowContext.Provider value={value}>{children}</LandingFlowContext.Provider>;
}

export function useLandingFlow(): LandingFlow {
  const ctx = useContext(LandingFlowContext);
  if (!ctx) {
    return { signal: DEFAULT_SIGNAL, hasChosen: false, selectSignal: () => {} };
  }
  return ctx;
}
