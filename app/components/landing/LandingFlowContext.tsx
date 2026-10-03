"use client";

import { createContext, useContext, useMemo, useState } from "react";
import type { ReactNode } from "react";
import { landingPersonas } from "@/content/landing";
import type { LandingPersona } from "@/content/landing";

/**
 * The landing page has exactly one interactive spine: whose voice SOCIQ is
 * holding. Change it and every act downstream re-derives, because in the real
 * product the persona is an input to scoring, not a decoration on top of it.
 *
 * `scorePersonaRelevance` is a real axis in lib/content/angles.ts:528-534, and
 * `personaAlignment` is one of the five judge dimensions in lib/agent/judge.ts.
 * Switching voice here changes the winning angle, the flagged clause, the
 * Story Bank record, the revision and the gate, which is what the product
 * actually does.
 */

interface LandingFlow {
  persona: LandingPersona;
  personaId: string;
  personas: readonly LandingPersona[];
  setPersonaId: (id: string) => void;
}

const LandingFlowContext = createContext<LandingFlow | null>(null);

export function LandingFlowProvider({ children }: { children: ReactNode }) {
  const [personaId, setPersonaId] = useState<string>("founder");

  const value = useMemo<LandingFlow>(() => {
    const persona = landingPersonas.find((item) => item.id === personaId) ?? landingPersonas[0];
    return {
      persona,
      personaId: persona.id,
      personas: landingPersonas,
      setPersonaId,
    };
  }, [personaId]);

  return <LandingFlowContext.Provider value={value}>{children}</LandingFlowContext.Provider>;
}

export function useLandingFlow(): LandingFlow {
  const context = useContext(LandingFlowContext);
  if (context) return context;
  throw new Error("useLandingFlow must be used inside LandingFlowProvider");
}