"use client";

import { useCallback, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { ArrowUpRight, Command, Search } from "lucide-react";
import { useLandingFlow } from "../LandingFlowContext";
import TypingAnimation from "./TypingAnimation";

const DEMO_THOUGHT = "AI is changing how small teams build.";

const actions = [
  { id: "create", label: "Create a post", detail: "Turn this thought into a draft", keywords: ["create", "post", "draft", "write", "ai", "agents"] },
  { id: "discover", label: "Find something worth talking about", detail: "Look for a useful signal", keywords: ["find", "discover", "signal", "research", "agents"] },
  { id: "rewrite", label: "Rewrite in my voice", detail: "Make the point sound like you", keywords: ["rewrite", "voice", "tone", "ai"] },
  { id: "linkedin", label: "Adapt for LinkedIn", detail: "Give the idea room to develop", keywords: ["linkedin", "adapt", "long", "agents"] },
  { id: "x", label: "Adapt for X", detail: "Compress it to one useful thought", keywords: ["x", "adapt", "short", "hook", "ai"] },
  { id: "review", label: "Review this draft", detail: "Inspect before anything goes out", keywords: ["review", "draft", "approve", "check"] },
] as const;

const emptySubscribe = () => () => {};
const getMountedSnapshot = () => true;
const getServerMountedSnapshot = () => false;

export default function ActionSearchBar() {
  const { commandInput, commandStatus, setCommandInput, runCommand } = useLandingFlow();
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const prefersReduced = useReducedMotion();
  const mounted = useSyncExternalStore(emptySubscribe, getMountedSnapshot, getServerMountedSnapshot);
  const reduce = mounted && !!prefersReduced;
  const handleDemoComplete = useCallback(() => {
    if (!commandInput.trim()) setCommandInput(DEMO_THOUGHT);
  }, [commandInput, setCommandInput]);

  const matchingActions = useMemo(() => {
    const query = commandInput.trim().toLowerCase();
    if (!query) return actions;
    const words = query.split(/\s+/).filter(Boolean);
    return actions
      .map((action) => ({
        action,
        score: action.keywords.reduce((score, keyword) => score + (keyword.includes(query) || words.some((word) => keyword.includes(word)) ? 1 : 0), 0),
      }))
      .filter((result) => result.score > 0)
      .sort((a, b) => b.score - a.score)
      .map((result) => result.action);
  }, [commandInput]);

  const visibleActions = (matchingActions.length > 0 ? matchingActions : actions).slice(0, 6);
  const safeActiveIndex = Math.min(activeIndex, Math.max(visibleActions.length - 1, 0));

  const runSelected = (actionId: string) => {
    const action = actions.find((item) => item.id === actionId) ?? actions[0];
    const value = commandInput.trim() || "AI agents are changing how small teams ship.";
    runCommand(value, action.id);
    setOpen(false);
    setActiveIndex(0);
  };

  const handleKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "ArrowDown") {
      event.preventDefault();
      setOpen(true);
      setActiveIndex((index) => Math.min(index + 1, visibleActions.length - 1));
    }
    if (event.key === "ArrowUp") {
      event.preventDefault();
      setActiveIndex((index) => Math.max(index - 1, 0));
    }
    if (event.key === "Enter") {
      event.preventDefault();
      runSelected(visibleActions[safeActiveIndex].id);
    }
    if (event.key === "Escape") {
      setOpen(false);
    }
  };

  return (
    <div ref={rootRef} className="relative z-20 mt-6 w-full max-w-3xl" data-command-surface>
      <div className="flex items-center gap-3 rounded-xl border focus-within:border-[#8A2E5E]/40 border-[#8A2E5E]/18 bg-[#F9EED4]/65 px-3 py-2.5 shadow-[inset_0_1px_0_rgba(255,255,255,0.55),0_1px_0_rgba(138,46,94,0.06)] backdrop-blur-sm dark:border-white/12 dark:bg-white/[0.055] dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.08),0_1px_0_rgba(0,0,0,0.18)] sm:px-4">
        <Command className="h-4 w-4 shrink-0 text-[#8A2E5E] dark:text-[#FFC24B]" aria-hidden="true" />
        <div className="relative min-w-0 flex-1 flex items-center">
          <input
            type="text"
            role="combobox"
            aria-label="Tell SOCIQ what is on your mind"
            aria-autocomplete="list"
            aria-expanded={open}
            aria-controls="landing-command-options"
            aria-activedescendant={open ? `landing-command-option-${visibleActions[safeActiveIndex].id}` : undefined}
            value={commandInput}
            onChange={(event) => {
              setCommandInput(event.target.value);
              setOpen(true);
              setActiveIndex(0);
            }}
            onFocus={() => setOpen(true)}
            onBlur={(event) => {
              if (!rootRef.current?.contains(event.relatedTarget as Node | null)) setOpen(false);
            }}
            onKeyDown={handleKeyDown}
            className="relative z-10 w-full bg-transparent py-2 font-body text-sm text-[var(--land-ink)] outline-none sm:text-base dark:text-[#FFF6DE]"
          />
          {!commandInput && (
            <div className="pointer-events-none absolute inset-0 flex items-center">
              <TypingAnimation
                text={DEMO_THOUGHT}
                active={!commandInput}
                onComplete={handleDemoComplete}
                className="max-w-full truncate font-body text-sm text-[var(--land-soft)]/75 sm:text-base dark:text-[#F4DDBB]/65"
              />
            </div>
          )}
        </div>
        <span className="hidden shrink-0 font-mono-tech text-[10px] uppercase tracking-[0.14em] text-[var(--land-soft)] sm:inline">Demo</span>
        <Search className="h-4 w-4 shrink-0 text-[var(--land-soft)]" aria-hidden="true" />
      </div>
      <div className="mt-2 flex items-center justify-between px-1">
        <span className="font-mono-tech text-[10px] uppercase tracking-[0.14em] text-[var(--land-soft)]">
          Press <kbd className="rounded border border-[#8A2E5E]/20 px-1 py-0.5 text-[9px] dark:border-white/20">↓</kbd> or click to run demo action
        </span>
        <span className="font-mono-tech text-[10px] uppercase tracking-[0.14em] text-[#047857] dark:text-[#34D399]">
          No account required
        </span>
      </div>
      <AnimatePresence>
        {open && (
          <motion.div
            id="landing-command-options"
            role="listbox"
            aria-label="SOCIQ actions"
            initial={{ opacity: 0, y: reduce ? 0 : 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: reduce ? 0 : -4 }}
            transition={{ duration: reduce ? 0 : 0.2, ease: [0.16, 1, 0.3, 1] }}
            className="absolute inset-x-0 top-[calc(100%+0.5rem)] z-30 overflow-hidden rounded-2xl border border-[#8A2E5E]/15 bg-[#FFFDF7]/95 p-1.5 shadow-[0_18px_50px_-18px_rgba(138,46,94,0.35)] backdrop-blur-xl dark:border-white/12 dark:bg-[#121620]/95"
          >
            {visibleActions.map((action, index) => (
              <button
                key={action.id}
                id={`landing-command-option-${action.id}`}
                type="button"
                role="option"
                aria-selected={index === safeActiveIndex}
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => runSelected(action.id)}
                className={`flex min-h-[52px] w-full items-center justify-between gap-4 rounded-xl px-3 py-2 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F4664D] ${index === safeActiveIndex ? "bg-[#FFC24B]/15" : "hover:bg-black/[0.04] dark:hover:bg-white/[0.06]"}`}
              >
                <span className="min-w-0">
                  <span className="block font-body text-sm font-semibold text-[var(--land-ink)] dark:text-[#FFF6DE]">{action.label}</span>
                  <span className="mt-0.5 block font-body text-xs text-[var(--land-soft)] dark:text-[#F4DDBB]">{action.detail}</span>
                </span>
                <ArrowUpRight className="h-4 w-4 shrink-0 text-[#8A2E5E] dark:text-[#FFC24B]" aria-hidden="true" />
              </button>
            ))}
          </motion.div>
        )}
      </AnimatePresence>
      <span className="sr-only" aria-live="polite">
        {commandStatus === "processing" ? "SOCIQ is shaping this thought." : commandStatus === "ready" ? "SOCIQ prepared a local demo draft." : ""}
      </span>
    </div>
  );
}
