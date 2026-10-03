"use client";

/**
 * SOCIQ social feed — posts, part one.
 *
 * Profile header, pinned hero, selection, composer, platform carousel.
 * Every post demonstrates a real behavior with real data from
 * content/landing (which mirrors the shipping implementation constants).
 * One idea per post. No fake counts, no testimonials, no metrics theater.
 */

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { AnimatePresence, motion, useInView } from "motion/react";
import { ArrowDown, ArrowRight, ChevronLeft, ChevronRight, RotateCcw } from "lucide-react";
import { landingArcs, landingCandidates, landingNav, ACCEPT_THRESHOLD } from "@/content/landing";
import { useLandingFlow } from "../landing/LandingFlowContext";
import { AxisBar, Budget, Meta, Figure, useStableReducedMotion } from "../landing/product";
import { Avatar, MiniButton, Post, PostTag, QuietButton, Reveal } from "./chrome";

/* ─── Profile header ───────────────────────────────────────────────────
   A social profile, not a dashboard. Who is speaking, in whose voice,
   and the one action the app offers. */

export function ProfileHeader() {
  const { persona, personas, personaId, setPersonaId } = useLandingFlow();
  return (
    <Reveal>
      <section id="top" aria-label="SOCIQ profile" className="scroll-mt-24 px-1 pt-2">
        <div className="flex items-center gap-4">
          <Avatar size={56} label={persona.name} />
          <div className="min-w-0 flex-1 leading-tight">
            <h1 className="font-body text-[20px] font-bold tracking-tight">SOCIQ</h1>
            <p className="font-body text-[13px] leading-snug text-[#6E3855] dark:text-[#F4DDBB]">
              @sociq · autonomous presence engine
            </p>
          </div>
          <Link
            href={landingNav.loginHref}
            className="group inline-flex min-h-[44px] shrink-0 items-center gap-1.5 rounded-[12px] bg-[#2B0F20] px-5 font-body text-[13px] font-semibold text-[#FFF6DE] transition-[transform,background-color] duration-200 hover:-translate-y-0.5 hover:bg-[#8A2E5E] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F4664D] active:translate-y-0 dark:bg-[#FFC24B] dark:text-[#2B0F20] dark:hover:bg-[#ffcd6b]"
          >
            <span>Build your SOCIQ</span>
            <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
          </Link>
        </div>

        <p className="sociq-editorial mt-5 max-w-[34ch] text-[clamp(1.4rem,3vw,1.9rem)] leading-[1.2]">
          Finds what matters. Sounds like you. Waits for you.
        </p>

        <div className="mt-4 flex flex-col items-start gap-2.5 sm:flex-row sm:items-center sm:gap-3">
          <Meta tone="quiet">Voice · {persona.name}</Meta>
          <div role="group" aria-label="Whose voice SOCIQ holds" className="flex items-center gap-1 rounded-[12px] border border-[rgba(43,15,32,0.14)] bg-[rgba(255,253,247,0.55)] p-1 dark:border-white/12 dark:bg-white/[0.04]">
            {personas.map((item) => {
              const on = item.id === personaId;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setPersonaId(item.id)}
                  aria-pressed={on}
                  className={`min-h-[36px] rounded-[8px] px-3 font-body text-[12.5px] font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F4664D] ${
                    on ? "bg-[#2B0F20] text-[#FFF6DE] dark:bg-[#FFC24B] dark:text-[#2B0F20]" : "text-[#6E3855] hover:text-[#2B0F20] dark:text-[#F4DDBB] dark:hover:text-[#FFF6DE]"
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </div>
        </div>
      </section>
    </Reveal>
  );
}

/* ─── Pinned post — the hero ───────────────────────────────────────────
   The first viewport: identity, one statement, the funnel arithmetic
   counting itself, one CTA. The post IS the hero. */

function Counter({ value, pad = 2 }: { value: number; pad?: number }) {
  const ref = useRef<HTMLSpanElement | null>(null);
  const inView = useInView(ref, { once: true, amount: 0.4 });
  const reduced = useStableReducedMotion();
  const [n, setN] = useState(reduced ? value : 0);

  useEffect(() => {
    if (!inView || reduced) {
      if (reduced) setN(value);
      return;
    }
    let frame = 0;
    const start = performance.now();
    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / 1100);
      setN(Math.round(value * (1 - Math.pow(1 - t, 3))));
      if (t < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [inView, reduced, value]);

  return (
    <span ref={ref} className="tabular-nums">
      {String(n).padStart(pad, "0")}
    </span>
  );
}

export function PinnedPost() {
  const funnel = landingArcs.sieve.funnel;
  return (
    <Post id="post-pinned" tag="Pinned" meta="20 in · 1 out">
      <h2 className="sociq-editorial max-w-[12ch] text-[clamp(2.4rem,6vw,4rem)] leading-[0.95]">
        Twenty in. One out.
      </h2>
      <dl className="mt-7 grid grid-cols-2 gap-x-6 gap-y-5 border-t border-[rgba(43,15,32,0.12)] pt-6 sm:grid-cols-4 dark:border-white/10">
        {funnel.map((item) => (
          <div key={item.unit} className="leading-tight">
            <dd className="font-mono-tech text-[1.6rem] text-[#8A2E5E] dark:text-[#FFC24B]">
              <Counter value={item.value} />
            </dd>
            <dt className="mt-1 font-body text-[12.5px] font-semibold">{item.unit}</dt>
          </div>
        ))}
      </dl>
      <div className="mt-7 flex flex-wrap items-center gap-3">
        <Link
          href={landingNav.loginHref}
          className="group inline-flex min-h-[48px] items-center gap-2 rounded-[12px] bg-[#8A2E5E] px-6 font-body text-sm font-bold text-white transition-[transform,background-color] duration-200 hover:-translate-y-0.5 hover:bg-[#7C2851] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#FFC24B]/60 active:translate-y-0 dark:bg-[#FFC24B] dark:text-[#2B0F20] dark:hover:bg-[#ffcd6b]"
        >
          <span>{landingNav.cta}</span>
          <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
        </Link>
        <a
          href="#post-select"
          className="inline-flex min-h-[48px] items-center gap-1.5 rounded-[12px] px-3 font-body text-sm font-semibold text-[#6E3855] transition-colors hover:text-[#2B0F20] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F4664D] dark:text-[#F4DDBB] dark:hover:text-[#FFF6DE]"
        >
          Watch it work
          <ArrowDown className="h-4 w-4" aria-hidden="true" />
        </a>
      </div>
    </Post>
  );
}

/* ─── Selection post ───────────────────────────────────────────────────
   Twenty ideas enter. Drag the line; one survives. The interaction is
   inside the post. */

export function SelectPost() {
  const reduced = useStableReducedMotion();
  const [threshold, setThreshold] = useState(ACCEPT_THRESHOLD);
  const [showAll, setShowAll] = useState(false);
  const ranked = useMemo(() => [...landingCandidates].sort((a, b) => b.score - a.score), []);
  const survivors = useMemo(() => ranked.filter((c) => c.score >= threshold), [ranked, threshold]);
  const visible = showAll ? ranked : ranked.slice(0, 8);

  return (
    <Post id="post-select" tag="Selection · drag the line" meta={`${String(survivors.length).padStart(2, "0")} survive`}>
      <div className="flex items-baseline gap-3">
        <Figure className="font-mono-tech text-[2rem] leading-none">{threshold}</Figure>
        <span className="font-body text-[13px] font-semibold">accept threshold</span>
      </div>
      <label className="mt-2 block">
        <span className="sr-only">Accept threshold, {survivors.length} of {ranked.length} survive</span>
        <input
          type="range" min={25} max={95} step={1} value={threshold}
          onChange={(e) => setThreshold(Number(e.target.value))}
          aria-valuetext={`${threshold} of 100, ${survivors.length} survive`}
          className="sociq-range w-full"
        />
      </label>
      <ul className="mt-2">
        {visible.map((c, i) => {
          const kept = c.score >= threshold;
          return (
            <motion.li
              key={c.title}
              animate={reduced ? undefined : { opacity: kept ? 1 : 0.3 }}
              transition={{ duration: 0.25, delay: Math.min(i * 0.015, 0.2) }}
              className="flex min-w-0 items-center gap-3 border-b border-[rgba(43,15,32,0.08)] py-2.5 last:border-0 dark:border-white/10"
            >
              <span aria-hidden="true" className={`h-[6px] w-[6px] shrink-0 rounded-full ${kept ? "bg-[#047857] dark:bg-[#34D399]" : "bg-[#966981]/40 dark:bg-white/25"}`} />
              <span className={`min-w-0 flex-1 truncate font-body text-[13.5px] ${kept ? "" : "line-through decoration-[rgba(138,46,94,0.4)]"}`}>{c.title}</span>
              <span className="shrink-0 font-mono-tech text-[12px] tabular-nums text-[#966981] dark:text-[#8A91A4]">{c.score}</span>
            </motion.li>
          );
        })}
      </ul>
      <div className="mt-1">
        <QuietButton onClick={() => setShowAll((v) => !v)} ariaLabel={showAll ? "Show fewer candidates" : "Show all twenty candidates"}>
          {showAll ? "Show fewer" : `All ${ranked.length} candidates`}
        </QuietButton>
      </div>
    </Post>
  );
}

/* ─── Composer post ────────────────────────────────────────────────────
   Raw material → SOCIQ thinking → draft. A real social composer flow. */

export function ComposerPost() {
  const reduced = useStableReducedMotion();
  const { persona } = useLandingFlow();
  const kept = persona.angles.find((a) => a.outcome === "kept");
  const [stage, setStage] = useState<"raw" | "thinking" | "draft">(reduced ? "draft" : "raw");
  const ran = useRef(false);
  const timers = useRef<number[]>([]);

  const run = () => {
    timers.current.forEach((t) => window.clearTimeout(t));
    timers.current = [];
    if (reduced) {
      setStage("draft");
      return;
    }
    setStage("thinking");
    timers.current.push(window.setTimeout(() => setStage("draft"), 1600));
  };

  useEffect(() => {
    if (reduced) {
      setStage("draft");
      return;
    }
    setStage("raw");
    const el = document.getElementById("post-composer");
    if (!el || typeof IntersectionObserver === "undefined") return;
    const ob = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting && !ran.current) {
          ran.current = true;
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
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [persona.id]);

  return (
    <Post id="post-composer" tag="Composer · raw → draft" meta={persona.name}>
      <p className="font-body text-[14px] leading-[1.55] text-[#3D1529] dark:text-[#F4DDBB]">
        <span className="font-mono-tech text-[10px] uppercase tracking-[0.16em] text-[#966981] dark:text-[#8A91A4]">Raw&nbsp;&nbsp;</span>
        AI is changing how small teams build
      </p>

      <AnimatePresence initial={false}>
        {stage !== "raw" && kept ? (
          <motion.div
            key={`think-${persona.id}`}
            initial={reduced ? false : { opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: "auto" }}
            exit={reduced ? undefined : { opacity: 0 }}
            transition={{ duration: reduced ? 0 : 0.4 }}
            className="overflow-hidden"
          >
            <div className="mt-4 space-y-2.5 border-t border-[rgba(43,15,32,0.1)] pt-4 dark:border-white/10">
              {kept.scores.map((s, i) => (
                <motion.div key={s.label} initial={reduced ? false : { opacity: 0, x: -6 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: reduced ? 0 : i * 0.08 }}>
                  <AxisBar label={s.label} weight={s.weight} value={s.value} active />
                </motion.div>
              ))}
            </div>
          </motion.div>
        ) : null}
      </AnimatePresence>

      <AnimatePresence initial={false}>
        {stage === "draft" ? (
          <motion.p
            key={`draft-${persona.id}`}
            initial={reduced ? false : { opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: reduced ? 0 : 0.5, ease: [0.16, 1, 0.3, 1] }}
            className="sociq-editorial mt-4 border-t border-[rgba(43,15,32,0.1)] pt-4 text-[clamp(1.2rem,2.6vw,1.6rem)] leading-[1.3] dark:border-white/10"
          >
            {persona.held}
          </motion.p>
        ) : null}
      </AnimatePresence>

      <div className="mt-4 flex items-center gap-2">
        <MiniButton onClick={run} ariaLabel="Replay the composer">
          <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
          {stage === "draft" ? "Replay" : "Composing…"}
        </MiniButton>
        <span className="font-mono-tech text-[10px] uppercase tracking-[0.14em] text-[#966981] dark:text-[#8A91A4]">
          {stage === "draft" ? `in ${persona.name}’s voice` : stage === "thinking" ? "scoring angles" : "waiting"}
        </span>
      </div>
    </Post>
  );
}

/* ─── Platform carousel post ───────────────────────────────────────────
   One post changes form. Same argument, native on every channel.
   The carousel IS the post. */

export function FormatsPost() {
  const reduced = useStableReducedMotion();
  const { persona, personaId } = useLandingFlow();
  const channels = landingArcs.decision.channels;
  const keptThesis = persona.angles.find((a) => a.outcome === "kept")?.thesis;
  const [index, setIndex] = useState(0);
  const trackRef = useRef<HTMLDivElement | null>(null);

  const go = (i: number) => {
    const next = (i + channels.length) % channels.length;
    setIndex(next);
    const el = trackRef.current?.children[next] as HTMLElement | undefined;
    el?.scrollIntoView({ behavior: reduced ? "auto" : "smooth", inline: "start", block: "nearest" });
  };

  const onScroll = () => {
    const track = trackRef.current;
    if (!track) return;
    const w = track.clientWidth || 1;
    setIndex(Math.min(channels.length - 1, Math.max(0, Math.round(track.scrollLeft / w))));
  };

  return (
    <Post id="post-formats" tag="One argument · swipe" meta={`${String(index + 1).padStart(2, "0")} / ${String(channels.length).padStart(2, "0")}`}>
      <div
        ref={trackRef}
        onScroll={onScroll}
        role="region"
        aria-roledescription="carousel"
        aria-label="Same argument in three platform forms"
        className="-mx-5 flex snap-x snap-mandatory overflow-x-auto scroll-smooth sm:-mx-6"
        style={{ scrollbarWidth: "none" }}
      >
        {channels.map((ch) => (
          <div
            key={ch.id}
            role="group"
            aria-roledescription="slide"
            aria-label={`${ch.label}, ${ch.format}`}
            className="w-full shrink-0 snap-start px-5 sm:px-6"
          >
            <div className="flex items-baseline justify-between gap-4">
              <Meta tone="quiet">{ch.format}</Meta>
              <span className="font-mono-tech text-[10px] uppercase tracking-[0.14em] text-[#966981] dark:text-[#8A91A4]">{ch.label}</span>
            </div>
            <motion.p
              key={`${personaId}-${ch.id}`}
              initial={reduced ? false : { opacity: 0.4 }}
              animate={{ opacity: 1 }}
              transition={{ duration: reduced ? 0 : 0.35 }}
              className={`sociq-editorial mt-4 max-w-[46ch] leading-[1.3] ${
                ch.id === "x" ? "text-[clamp(1.2rem,2.6vw,1.6rem)]" : "text-[clamp(1.35rem,3vw,2rem)]"
              }`}
            >
              {ch.body}
            </motion.p>
            <div className="mt-6">
              <Budget used={ch.body.length} limit={ch.budget} warnAt={ch.warnAt} label={`${ch.body.length} of ${ch.budget} characters on ${ch.label}`} />
            </div>
          </div>
        ))}
      </div>
      <div className="mt-6 flex items-center justify-between border-t border-[rgba(43,15,32,0.1)] pt-4 dark:border-white/10">
        <div className="flex items-center gap-2">
          <button type="button" onClick={() => go(index - 1)} aria-label="Previous format" className="inline-flex h-10 w-10 items-center justify-center rounded-[12px] border border-[rgba(43,15,32,0.16)] transition-colors hover:bg-black/[0.04] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F4664D] dark:border-white/14 dark:hover:bg-white/10">
            <ChevronLeft className="h-4 w-4" aria-hidden="true" />
          </button>
          <button type="button" onClick={() => go(index + 1)} aria-label="Next format" className="inline-flex h-10 w-10 items-center justify-center rounded-[12px] border border-[rgba(43,15,32,0.16)] transition-colors hover:bg-black/[0.04] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F4664D] dark:border-white/14 dark:hover:bg-white/10">
            <ChevronRight className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
        <div className="flex items-center gap-1.5" role="tablist" aria-label="Choose format">
          {channels.map((ch, i) => (
            <button
              key={ch.id} type="button" role="tab" aria-selected={i === index} aria-label={ch.label}
              onClick={() => go(i)}
              className={`h-10 px-2 font-body text-[12.5px] font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F4664D] ${i === index ? "text-[#2B0F20] dark:text-[#FFF6DE]" : "text-[#966981] dark:text-[#8A91A4]"}`}
            >
              {ch.label}
              <span aria-hidden="true" className={`mt-0.5 block h-[2px] rounded-full transition-all ${i === index ? "bg-[#8A2E5E] dark:bg-[#FFC24B]" : "bg-transparent"}`} />
            </button>
          ))}
        </div>
      </div>
      <p className="mt-4 border-l-2 border-[rgba(138,46,94,0.45)] pl-4 font-body text-[13px] leading-[1.55] text-[#3D1529] dark:border-[#FFC24B]/50 dark:text-[#F4DDBB]">
        <PostTag>The writer was told to make&nbsp;&nbsp;</PostTag>
        <span className="sociq-editorial text-[1.05rem]">{keptThesis}</span>
      </p>
    </Post>
  );
}
