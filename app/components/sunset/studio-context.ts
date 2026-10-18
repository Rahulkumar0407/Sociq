"use client";

import { createContext, useContext } from "react";

/** A take loaded from the topic radar into the hero studio card. */
export interface LoadedTake {
  /** Display name of the spark's author, e.g. "Marcus Chen". */
  source: string;
  /** Handle of the spark's author. */
  handle: string;
  /** The rewritten take text injected into the studio card. */
  text: string;
}

export interface StudioContextValue {
  loadedTake: LoadedTake | null;
  loadTake: (take: LoadedTake) => void;
  clearTake: () => void;
}

export const StudioContext = createContext<StudioContextValue | null>(null);

export function useStudio(): StudioContextValue {
  const ctx = useContext(StudioContext);
  if (!ctx) {
    throw new Error("useStudio must be used within <StudioContext.Provider>");
  }
  return ctx;
}
