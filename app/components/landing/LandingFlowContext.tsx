"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import type { ReactNode } from "react";
import { landingCreation, landingDiscovery, landingPersona } from "@/content/landing";

export interface FlowSignal {
  id: string;
  topic: string;
  source: string;
  headline: string;
  isMatched: boolean;
}

export interface FlowPersona {
  id: string;
  name: string;
  role: string;
  voice: string;
  topics: readonly string[];
  proof: string;
}

type CommandStatus = "idle" | "processing" | "ready";

interface LandingFlow {
  signal: FlowSignal;
  hasChosen: boolean;
  selectSignal: (id: string) => void;
  persona: FlowPersona;
  personaId: string;
  setPersonaId: (id: string) => void;
  rawThought: string;
  refinedThought: string;
  isChained: boolean;
  commandInput: string;
  commandStatus: CommandStatus;
  commandAction: string | null;
  setCommandInput: (value: string) => void;
  runCommand: (value: string, action: string) => void;
  clearCommand: () => void;
  approved: boolean;
  approve: () => void;
  replayApproval: () => void;
}

const LandingFlowContext = createContext<LandingFlow | null>(null);

const DEFAULT_SIGNAL: FlowSignal = {
  id: "sig-default",
  topic: "AI & Creative Tools",
  source: "Spotted online",
  headline: landingCreation.transformation.rawIdea,
  isMatched: true,
};

const DEFAULT_PERSONA_ID = landingPersona.archetypes[0].id;
const COMMAND_DELAY = 720;

function getPersona(id: string | null): FlowPersona {
  const found = landingPersona.archetypes.find((item) => item.id === id);
  const archetype = found ?? landingPersona.archetypes[0];
  return {
    id: archetype.id,
    name: landingPersona.activeProfile.name,
    role: archetype.role,
    voice: archetype.voice,
    topics: archetype.topics,
    proof: archetype.proof,
  };
}

function commandThought(value: string, action: string, persona: FlowPersona): string {
  const thought = value.trim().replace(/[.!?]+$/, "");
  if (action === "rewrite") return `Make ${thought.toLowerCase()} clear, useful, and distinctly yours.`;
  if (action === "linkedin") return `A point of view on ${thought.toLowerCase()}, with room for the decision behind it.`;
  if (action === "x") return `${thought}. Keep the useful part.`;
  if (action === "instagram") return `Three visual beats: ${thought}. Make it felt. Keep the decision.`;
  const voice = persona.voice.replace(/ · /g, ", ").toLowerCase();
  return `${thought}. In a ${voice} voice, keep the decision clear.`;
}

const DEFAULT_PERSONA = getPersona(DEFAULT_PERSONA_ID);

export function LandingFlowProvider({ children }: { children: ReactNode }) {
  const [signalId, setSignalId] = useState<string | null>(null);
  const [personaId, setPersonaSelection] = useState<string>(DEFAULT_PERSONA_ID);
  const [approved, setApproved] = useState(false);
  const [commandInput, setCommandInputState] = useState("");
  const [commandStatus, setCommandStatus] = useState<CommandStatus>("idle");
  const [commandAction, setCommandAction] = useState<string | null>(null);
  const commandTimer = useRef<number | null>(null);

  const clearCommandTimer = useCallback(() => {
    if (commandTimer.current !== null) {
      window.clearTimeout(commandTimer.current);
      commandTimer.current = null;
    }
  }, []);

  const clearCommand = useCallback(() => {
    clearCommandTimer();
    setCommandInputState("");
    setCommandStatus("idle");
    setCommandAction(null);
  }, [clearCommandTimer]);

  const selectSignal = useCallback((id: string) => {
    clearCommand();
    setSignalId(id);
    setApproved(false);
  }, [clearCommand]);

  const setPersonaId = useCallback((id: string) => {
    clearCommand();
    setPersonaSelection(id);
    setApproved(false);
  }, [clearCommand]);

  const setCommandInput = useCallback((value: string) => {
    setCommandInputState(value);
    if (!value.trim()) {
      clearCommandTimer();
      setCommandStatus("idle");
      setCommandAction(null);
    } else if (commandStatus === "ready") {
      clearCommandTimer();
      setCommandStatus("idle");
      setCommandAction(null);
    }
  }, [clearCommandTimer, commandStatus]);

  const runCommand = useCallback((value: string, action: string) => {
    const normalized = value.trim();
    if (!normalized) return;
    clearCommandTimer();
    setCommandInputState(normalized);
    setCommandAction(action);
    setCommandStatus("processing");
    commandTimer.current = window.setTimeout(() => {
      setCommandStatus("ready");
      commandTimer.current = null;
    }, COMMAND_DELAY);
  }, [clearCommandTimer]);

  const approve = useCallback(() => setApproved(true), []);
  const replayApproval = useCallback(() => setApproved(false), []);

  useEffect(() => clearCommandTimer, [clearCommandTimer]);

  const value = useMemo<LandingFlow>(() => {
    const found = landingDiscovery.signals.find((item) => item.id === signalId);
    const signal = found
      ? {
          id: found.id,
          topic: found.topic,
          source: found.source,
          headline: found.headline,
          isMatched: found.isMatched,
        }
      : DEFAULT_SIGNAL;
    const persona = getPersona(personaId);
    const hasChosen = signalId !== null;
    const isChained = hasChosen && signal.isMatched;
    const hasCommand = commandInput.trim().length > 0;
    const rawThought = hasCommand
      ? commandInput
      : hasChosen
        ? signal.headline
        : landingCreation.transformation.rawIdea;
    const refinedThought = hasCommand
      ? commandThought(commandInput, commandAction ?? "create", persona)
      : isChained
        ? `${signal.headline.replace(/[.!?]+$/, "")} — the useful part is the decision it changes.`
        : persona.proof;

    return {
      signal,
      hasChosen,
      selectSignal,
      persona,
      personaId,
      setPersonaId,
      rawThought,
      refinedThought,
      isChained,
      commandInput,
      commandStatus,
      commandAction,
      setCommandInput,
      runCommand,
      clearCommand,
      approved,
      approve,
      replayApproval,
    };
  }, [approve, approved, clearCommand, commandAction, commandInput, commandStatus, personaId, replayApproval, runCommand, selectSignal, setCommandInput, setPersonaId, signalId]);

  return <LandingFlowContext.Provider value={value}>{children}</LandingFlowContext.Provider>;
}

export function useLandingFlow(): LandingFlow {
  const context = useContext(LandingFlowContext);
  if (!context) {
    return {
      signal: DEFAULT_SIGNAL,
      hasChosen: false,
      selectSignal: () => {},
      persona: DEFAULT_PERSONA,
      personaId: DEFAULT_PERSONA_ID,
      setPersonaId: () => {},
      rawThought: landingCreation.transformation.rawIdea,
      refinedThought: DEFAULT_PERSONA.proof,
      isChained: false,
      commandInput: "",
      commandStatus: "idle",
      commandAction: null,
      setCommandInput: () => {},
      runCommand: () => {},
      clearCommand: () => {},
      approved: false,
      approve: () => {},
      replayApproval: () => {},
    };
  }
  return context;
}
