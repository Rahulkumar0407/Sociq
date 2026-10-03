"use client";

/**
 * SOCIQ social feed — posts, part two.
 *
 * Evidence inspection, revision, story archive, human approval, closing.
 * The post itself is always the demonstration — no surrounding explainer.
 */

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { AnimatePresence, motion } from "motion/react";
import { ArrowRight, Check, Copy, ExternalLink, RotateCcw } from "lucide-react";
import { landingArcs, landingNav } from "@/content/landing";
import { useLandingFlow } from "../landing/LandingFlowContext";
import { Meta, useStableReducedMotion } from "../landing/product";
import { MiniButton, Post, PostTag, Reveal } from "./chrome";

function provenanceTone(status: string): string {
  switch (status) {
    case "RESEARCH_BACKED":
    case "USER_PROVIDED":
    case "STORY_BANK":
      return "text-[#047857] dark:text-[#34D399]";
    case "INTERPRETATION":
    case "OPINION":
      return "text-[#B45309] dark:text-[#FFC24B]";
    default:
      return "text-[#A03050] dark:text-[#F4664D]";
  }
}

/* ─── Evidence post ────────────────────────────────────────────────────
   A claim appears. Inspect it: the unverified part is struck, provenance
   arrives, the line is rewritten. The post changes. */

export function EvidencePost() {
  const reduced = useStableReducedMotion();
  const { persona } = useLandingFlow();
  const [inspected, setInspected] = useState(false);
  const { correction } = persona;
  const parts = (() => {
    const i = correction.draft.indexOf(correction.flagged.text);
    if (i === -1) return { before: correction.draft, after: "" };
    return { before: correction.draft.slice(0, i), after: correction.draft.slice(i + correction.flagged.text.length) };
  })();

  return (
    <Post id="post-evidence" tag="Evidence · inspect it" meta={inspected ? "corrected" : "unverified claim"}>
      <AnimatePresence mode="wait" initial={false}>
        {!inspected ? (
          <motion.p
            key={`draft-${persona.id}`}
            initial={reduced ? false : { opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={reduced ? undefined : { opacity: 0 }}
            className="sociq-editorial text-[clamp(1.25rem,2.8vw,1.7rem)] leading-[1.32]"
          >
            {parts.before}
            <button
              type="button"
              onClick={() => setInspected(true)}
              className="rounded underline decoration-[#F4664D] decoration-2 underline-offset-4 transition-colors hover:bg-[#F4664D]/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F4664D]"
              aria-label={`Inspect claim: ${correction.flagged.text}`}
            >
              {correction.flagged.text}
            </button>
            {parts.after}
          </motion.p>
        ) : (
          <motion.div
            key={`final-${persona.id}`}
            initial={reduced ? false : { opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: reduced ? 0 : 0.45, ease: [0.16, 1, 0.3, 1] }}
          >
            <p className="font-mono-tech text-[11px] uppercase tracking-[0.16em] text-[#A03050] dark:text-[#F4664D]">
              {correction.flagged.issue} — no source, removed
            </p>
            <p className="sociq-editorial mt-3 text-[clamp(1.25rem,2.8vw,1.7rem)] leading-[1.32]">
              {correction.final}
            </p>
            <ul className="mt-5 space-y-2.5 border-t border-[rgba(43,15,32,0.1)] pt-4 dark:border-white/10">
              {correction.provenance.map((clause, i) => (
                <motion.li
                  key={clause.text}
                  initial={reduced ? false : { opacity: 0, x: -6 }}
                  animate={{ opacity: 1, x: 0 }}
                  transition={{ delay: reduced ? 0 : i * 0.1 }}
                  className="grid grid-cols-[8.5rem_minmax(0,1fr)] items-baseline gap-3"
                >
                  <span className={`font-mono-tech text-[10px] uppercase tracking-[0.14em] ${provenanceTone(clause.status)}`}>{clause.status}</span>
                  <span className="font-body text-[13px] leading-[1.5] text-[#3D1529] dark:text-[#F4DDBB]">{clause.text}</span>
                </motion.li>
              ))}
            </ul>
          </motion.div>
        )}
      </AnimatePresence>
      <div className="mt-5">
        <MiniButton onClick={() => setInspected((v) => !v)} ariaLabel={inspected ? "Replay the evidence check" : "Inspect the claim"}>
          <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
          {inspected ? "Replay" : "Inspect the claim"}
        </MiniButton>
      </div>
    </Post>
  );
}

/* ─── Revision post — the dark one ─────────────────────────────────────
   A sentence is visible. Trigger it: the words fall away, a better
   sentence arrives. Rhythm break: full plum post on the cream feed. */

export function RevisionPost() {
  const reduced = useStableReducedMotion();
  const { persona } = useLandingFlow();
  const beforeWords = persona.revision.before.split(" ");
  const afterWords = persona.revision.after.split(" ");
  const [gone, setGone] = useState(reduced ? beforeWords.length : 0);
  const [written, setWritten] = useState(reduced ? afterWords.length : 0);
  const timers = useRef<number[]>([]);

  const run = useCallback(() => {
    timers.current.forEach((t) => window.clearTimeout(t));
    timers.current = [];
    if (reduced) {
      setGone(beforeWords.length);
      setWritten(afterWords.length);
      return;
    }
    setGone(0);
    setWritten(0);
    beforeWords.forEach((_, i) => timers.current.push(window.setTimeout(() => setGone(i + 1), 700 + (i + 1) * 110)));
    const swapAt = 700 + beforeWords.length * 110 + 500;
    afterWords.forEach((_, i) => timers.current.push(window.setTimeout(() => setWritten(i + 1), swapAt + (i + 1) * 90)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [persona.id, reduced]);

  useEffect(() => {
    if (reduced) {
      setGone(beforeWords.length);
      setWritten(afterWords.length);
      return;
    }
    setGone(0);
    setWritten(0);
    const el = document.getElementById("post-revision");
    if (!el || typeof IntersectionObserver === "undefined") return;
    let fired = false;
    const ob = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting && !fired) {
          fired = true;
          run();
          ob.disconnect();
        }
      },
      { threshold: 0.35 },
    );
    ob.observe(el);
    return () => {
      ob.disconnect();
      timers.current.forEach((t) => window.clearTimeout(t));
    };
  }, [persona.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const done = written >= afterWords.length && afterWords.length > 0;

  return (
    <Post id="post-revision" dark tag="Revision · watch it" meta={done ? "rewritten" : "first draft"}>
      <p className="sociq-editorial text-[clamp(1.25rem,2.8vw,1.7rem)] leading-[1.32] text-[#F4DDBB]">
        {beforeWords.map((w, i) => (
          <span
            key={i}
            className={`mr-[0.26em] inline-block transition-all duration-500 ${i < gone ? "sociq-retracted" : ""}`}
          >
            {w}
          </span>
        ))}
      </p>
      <p className="sociq-editorial mt-4 text-[clamp(1.25rem,2.8vw,1.7rem)] leading-[1.32] text-[#FFC24B]" aria-live="polite">
        {afterWords.map((w, i) => (
          <span
            key={i}
            className="mr-[0.26em] inline-block transition-all duration-300"
            style={{
              opacity: i < written ? 1 : 0,
              transform: i < written ? "translateY(0)" : "translateY(0.3em)",
              filter: i < written ? "blur(0px)" : "blur(5px)",
            }}
          >
            {w}
          </span>
        ))}
      </p>
      <div className="mt-5 flex items-center gap-3">
        <button
          type="button"
          onClick={run}
          className="inline-flex min-h-[40px] items-center gap-1.5 rounded-[12px] bg-[#FFC24B] px-4 font-body text-[13px] font-semibold text-[#2B0F20] transition-[transform,background-color] hover:-translate-y-0.5 hover:bg-[#ffcd6b] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/70 active:translate-y-0"
        >
          <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
          Watch it
        </button>
        <span className="font-body text-[12px] text-[#F4DDBB]/70">{landingArcs.revision.badge}</span>
      </div>
    </Post>
  );
}

/* ─── Story archive — a rail, not six cards ────────────────────────────
   Saved material as stories. Tap one: the source and how SOCIQ would
   use it. */

export function StoryRail() {
  const { persona } = useLandingFlow();
  const categories = landingArcs.story.categories;
  const ownId = persona.story.category.toLowerCase();
  const [selected, setSelected] = useState(ownId);
  const active = categories.find((c) => c.id === selected) ?? categories[0];
  const isOwn = selected === ownId;

  return (
    <Reveal>
      <section id="post-archive" aria-label="Story archive" className="scroll-mt-24">
        <div className="flex items-baseline justify-between px-1">
          <PostTag>Archive · stories</PostTag>
          <span className="font-mono-tech text-[10px] uppercase tracking-[0.14em] text-[#966981] dark:text-[#8A91A4]">
            {categories.length} saved
          </span>
        </div>
        <div
          role="tablist"
          aria-label="Story categories"
          className="-mx-1 flex snap-x snap-mandatory gap-3 overflow-x-auto px-1 pb-2 pt-4"
          style={{ scrollbarWidth: "none" }}
        >
          {categories.map((c) => {
            const on = c.id === selected;
            return (
              <button
                key={c.id}
                type="button"
                role="tab"
                aria-selected={on}
                onClick={() => setSelected(c.id)}
                className={`w-[148px] shrink-0 snap-start rounded-[16px] border p-4 text-left transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F4664D] ${
                  on
                    ? "border-[#8A2E5E]/30 bg-[#2B0F20] text-[#FFF6DE] dark:border-[#FFC24B]/40"
                    : "border-[rgba(43,15,32,0.12)] bg-[rgba(255,253,247,0.8)] hover:bg-[rgba(255,253,247,1)] dark:border-white/12 dark:bg-white/[0.05]"
                }`}
              >
                <span className={`font-mono-tech text-[10px] font-bold uppercase tracking-[0.16em] ${on ? "text-[#FFC24B]" : "text-[#8A2E5E] dark:text-[#FFC24B]"}`}>
                  {c.label}
                </span>
                <span className={`mt-2 block font-body text-[12.5px] leading-[1.45] ${on ? "text-[#F4DDBB]" : "text-[#3D1529] dark:text-[#F4DDBB]"}`}>
                  {c.gloss}
                </span>
              </button>
            );
          })}
        </div>
        <AnimatePresence mode="wait" initial={false}>
          <motion.div
            key={selected + persona.id}
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.3 }}
            className="mt-2 rounded-[16px] border border-[rgba(43,15,32,0.12)] bg-[rgba(255,253,247,0.7)] p-5 dark:border-white/12 dark:bg-white/[0.04]"
          >
            <p className="font-body text-[14px] leading-[1.55]">
              <span className="font-bold">{isOwn ? persona.story.title : active.title}. </span>
              <span className="text-[#3D1529] dark:text-[#F4DDBB]">{isOwn ? persona.story.detail : active.detail}</span>
            </p>
            <p className="mt-2 font-body text-[12.5px] leading-[1.5] text-[#6E3855] dark:text-[#F4DDBB]">
              {isOwn ? persona.story.usedIn : "This is the kind of material the model is allowed to cite."}
            </p>
          </motion.div>
        </AnimatePresence>
      </section>
    </Reveal>
  );
}

/* ─── Approval post ────────────────────────────────────────────────────
   The post is ready. It waits. Copy, open, confirm — the human decides.
   Assisted is the default; nothing here publishes on its own. */

export function ApprovalPost() {
  const reduced = useStableReducedMotion();
  const { persona } = useLandingFlow();
  const [gate, setGate] = useState<"review" | "autopilot">("review");
  const [copied, setCopied] = useState(false);
  const [confirmed, setConfirmed] = useState(false);
  const held = gate === "review";
  const status = !held ? "Posted on schedule" : confirmed ? "You confirmed" : copied ? "Copied — open the composer" : "Needs attention — waiting on you";

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(persona.held);
    } catch {
      /* clipboard denied — the state change is still the signal */
    }
    setCopied(true);
  };

  return (
    <Post id="post-approval" tag="Approval · human decides" meta={status}>
      <AnimatePresence mode="wait" initial={false}>
        <motion.p
          key={persona.id + gate}
          initial={reduced ? false : { opacity: 0, y: 8 }}
          animate={{ opacity: held ? 1 : 0.55, y: 0 }}
          exit={reduced ? undefined : { opacity: 0 }}
          transition={{ duration: reduced ? 0 : 0.35 }}
          className="sociq-editorial text-[clamp(1.3rem,3vw,1.9rem)] leading-[1.25]"
        >
          {persona.held}
        </motion.p>
      </AnimatePresence>

      <div role="radiogroup" aria-label="How SOCIQ publishes" className="mt-5 flex max-w-[20rem] items-center gap-1 rounded-[12px] border border-[rgba(43,15,32,0.16)] bg-black/[0.03] p-1 dark:border-white/14 dark:bg-white/[0.05]">
        {(["review", "autopilot"] as const).map((o) => {
          const on = o === gate;
          const label = o === "review" ? persona.gate.review.label : persona.gate.autopilot.label;
          return (
            <button
              key={o} type="button" role="radio" aria-checked={on} tabIndex={on ? 0 : -1}
              onClick={() => setGate(o)}
              className={`min-h-[40px] flex-1 rounded-[8px] px-3 font-body text-[12.5px] font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F4664D] ${on ? "bg-[#FFFDF7] text-[#2B0F20] shadow-sm dark:bg-white/[0.12] dark:text-[#FFF6DE]" : "text-[#6E3855] dark:text-[#F4DDBB]"}`}
            >
              {label}
            </button>
          );
        })}
      </div>

      {held ? (
        <div className="mt-4 flex flex-wrap items-center gap-2.5">
          <MiniButton primary onClick={copy} ariaLabel="Copy post text">
            {copied ? <Check className="h-3.5 w-3.5" aria-hidden="true" /> : <Copy className="h-3.5 w-3.5" aria-hidden="true" />}
            {copied ? "Copied" : "Copy post"}
          </MiniButton>
          <a
            href="https://www.linkedin.com/feed/" target="_blank" rel="noreferrer noopener"
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-[12px] border border-[rgba(43,15,32,0.18)] px-4 font-body text-[13px] font-semibold transition-colors hover:bg-black/[0.04] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F4664D] dark:border-white/20 dark:hover:bg-white/10"
          >
            Open LinkedIn <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
          </a>
          <button
            type="button" onClick={() => setConfirmed(true)} disabled={confirmed}
            className="inline-flex min-h-[40px] items-center rounded-[12px] px-2 font-body text-[13px] font-semibold text-[#8A2E5E] underline decoration-[rgba(138,46,94,0.4)] underline-offset-4 hover:text-[#2B0F20] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F4664D] disabled:no-underline disabled:opacity-70 dark:text-[#FFC24B] dark:hover:text-[#FFF6DE]"
          >
            {confirmed ? "Confirmed" : "I have published this post"}
          </button>
        </div>
      ) : (
        <p className="mt-4 font-body text-[13.5px] text-[#6E3855] dark:text-[#F4DDBB]">
          {persona.gate.autopilot.line}
        </p>
      )}
      <p className="mt-5 border-l-2 border-[rgba(138,46,94,0.45)] pl-4 font-body text-[12.5px] leading-[1.6] text-[#3D1529] dark:border-[#FFC24B]/50 dark:text-[#F4DDBB]">
        {landingArcs.control.guarantee}
      </p>
    </Post>
  );
}

/* ─── Closing — pure type on the flare ───────────────────────────────── */

export function ClosingPost() {
  return (
    <Reveal>
      <section id="post-start" aria-label="Start" className="scroll-mt-24 px-1 pb-4 pt-[clamp(48px,6vw,84px)] text-center">
        <Meta>Build your SOCIQ</Meta>
        <h2 className="sociq-editorial mx-auto mt-6 max-w-[13ch] text-[clamp(2.75rem,8vw,6.5rem)] leading-[0.94]">
          {landingArcs.cta.title}
        </h2>
        <p className="mx-auto mt-6 max-w-[28ch] font-body text-[1.1rem] leading-[1.5] text-[#3D1529] dark:text-[#F4DDBB]">
          {landingArcs.cta.sub}
        </p>
        <div className="mt-8 flex flex-col items-center justify-center gap-3 sm:flex-row">
          <Link
            href={landingNav.loginHref}
            className="group inline-flex min-h-[54px] items-center gap-2.5 rounded-[12px] bg-[#8A2E5E] px-8 font-body text-sm font-bold text-white shadow-[0_16px_32px_-16px_rgba(67,33,50,0.6)] transition-[transform,background-color] duration-200 hover:-translate-y-0.5 hover:bg-[#7C2851] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#FFC24B]/60 active:translate-y-0 dark:bg-[#FFC24B] dark:text-[#2B0F20] dark:hover:bg-[#ffcd6b]"
          >
            <span>{landingNav.cta}</span>
            <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
          </Link>
          <Link
            href={landingNav.loginHref}
            className="inline-flex min-h-[44px] items-center rounded-[12px] px-3 font-body text-sm font-semibold text-[#6E3855] transition-colors hover:text-[#2B0F20] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F4664D] dark:text-[#F4DDBB] dark:hover:text-[#FFF6DE]"
          >
            {landingNav.signIn}
          </Link>
        </div>
      </section>
    </Reveal>
  );
}
