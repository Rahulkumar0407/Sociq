"use client";

import Link from "next/link";
import { AnimatePresence, motion, useInView } from "motion/react";
import {
  ArrowDown,
  ArrowRight,
  Check,
  CircleCheck,
  RotateCcw,
  Search,
  Sparkles,
  UserRound,
  Menu,
  X,
} from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import FlareField, {
  useFlareZone,
  type FlareZone,
} from "@/app/components/landing/FlareField";
import SociqLogo from "@/app/components/ui/SociqLogo";
import { SwitchButton } from "@/app/components/ui/ThemeToggle";
import { ACCEPT_THRESHOLD, landingCandidates } from "@/content/landing";

const ideas = [
  {
    label: "A new idea",
    detail: "Fresh enough to explore",
  },
  {
    label: "A change people feel",
    detail: "Already moving through the world",
  },
  {
    label: "A better way to work",
    detail: "A useful shift in everyday life",
  },
  {
    label: "A story from your day",
    detail: "Something only you could tell",
  },
  {
    label: "Something worth sharing",
    detail: "Quietly gathering momentum",
  },
] as const;

const angles = [
  { label: "Make it useful", text: "Give people one idea they can use today." },
  {
    label: "Tell the story",
    text: "Show what changed, and why it matters to a real person.",
  },
  {
    label: "Say what you think",
    text: "A clear opinion is more memorable than a perfect summary.",
  },
] as const;

const platforms = {
  LinkedIn: {
    tag: "LinkedIn / thoughtful",
    title: "The useful change is the one people can feel.",
    copy: "A little context, one clear idea, and a reason to care. The long-form version leaves room for the thought to land.",
    shape: "max-w-[34rem]",
    budget: 3000,
    used: 186,
  },
  X: {
    tag: "X / direct",
    title: "A clear idea beats a crowded feed.",
    copy: "Short, direct, and ready to start a conversation.",
    shape: "max-w-[25rem]",
    budget: 280,
    used: 118,
  },
  Instagram: {
    tag: "Instagram / visual",
    title: "A thought worth\nsharing.",
    copy: "Short lines, more breathing room, and a shape made for looking at.",
    shape: "max-w-[25rem]",
    budget: 2200,
    used: 94,
  },
} as const;

type Platform = keyof typeof platforms;

function Reveal({
  children,
  className = "",
  mode = "up",
}: {
  children: ReactNode;
  className?: string;
  mode?: "up" | "blur" | "side";
}) {
  const ref = useRef<HTMLDivElement>(null);
  const visible = useInView(ref, {
    once: true,
    amount: 0.2,
    margin: "-80px 0px -80px 0px",
  });
  const hidden =
    mode === "side"
      ? { opacity: 0, x: -18 }
      : mode === "blur"
        ? { opacity: 0, filter: "blur(10px)" }
        : { opacity: 0, y: 20 };
  const shown =
    mode === "side"
      ? { opacity: 1, x: 0 }
      : mode === "blur"
        ? { opacity: 1, filter: "blur(0px)" }
        : { opacity: 1, y: 0 };
  return (
    <motion.div
      ref={ref}
      initial={hidden}
      animate={visible ? shown : hidden}
      transition={{ duration: 0.8, ease: [0.16, 1, 0.3, 1] }}
      className={className}
    >
      {children}
    </motion.div>
  );
}

function SectionLabel({
  children,
  dark = false,
  tone = "accent",
}: {
  children: ReactNode;
  dark?: boolean;
  tone?: "accent" | "quiet";
}) {
  return (
    <p
      className={`font-mono-tech text-[11px] font-bold uppercase tracking-[0.18em] ${
        dark
          ? "text-[#FFC24B]"
          : tone === "quiet"
            ? "text-[#966981] dark:text-[#8A91A4]"
            : "text-[#8A2E5E] dark:text-[#FFC24B]"
      }`}
    >
      {children}
    </p>
  );
}

function HeroEngine({ idea }: { idea: (typeof ideas)[number] }) {
  const channels = [
    { label: "Instagram", className: "left-[6%] top-[24%]" },
    { label: "X", className: "right-[6%] top-[20%]" },
    { label: "LinkedIn", className: "right-[13%] bottom-[14%]" },
  ];

  return (
    <div className="hero-engine relative min-h-[390px] overflow-hidden rounded-[24px] border border-[#8A2E5E]/18 bg-[#FFFDF7]/42 p-4 shadow-[0_35px_90px_-50px_rgba(43,15,32,0.7)] backdrop-blur-xl dark:border-white/12 dark:bg-[#140B12]/56 sm:min-h-[470px] sm:p-7">
      <div className="absolute inset-0 bg-[linear-gradient(135deg,rgba(255,255,255,0.28),transparent_42%),linear-gradient(315deg,rgba(255,194,75,0.12),transparent_55%)] dark:bg-[linear-gradient(135deg,rgba(255,194,75,0.1),transparent_42%),linear-gradient(315deg,rgba(244,102,77,0.08),transparent_55%)]" />
      <div className="relative z-10 flex items-center justify-between gap-4 border-b border-[#8A2E5E]/10 pb-4 dark:border-white/10">
        <div>
          <SectionLabel>Example run / SOCIQ is working</SectionLabel>
          <p className="mt-2 text-sm text-[#6E3855] dark:text-[#F4DDBB]">One idea, moving through the whole system.</p>
        </div>
        <span className="inline-flex shrink-0 items-center gap-2 rounded-full border border-[#FFC24B]/40 bg-[#FFC24B]/10 px-3 py-1.5 font-mono-tech text-[11px] font-bold uppercase tracking-[0.12em] text-[#8A2E5E] dark:border-[#FFC24B]/30 dark:text-[#FFC24B]">
          <span className="sociq-live-dot h-1.5 w-1.5 rounded-full bg-[#F4664D]" /> running
        </span>
      </div>

      <div className="relative z-10 mt-5 min-h-[275px] sm:min-h-[355px]">
        <svg aria-hidden="true" className="pointer-events-none absolute inset-0 h-full w-full" viewBox="0 0 640 355" preserveAspectRatio="none">
          <motion.path d="M120 130 C220 30 390 55 520 138" fill="none" stroke="#F4664D" strokeOpacity=".45" strokeWidth="1.5" strokeDasharray="2 12" animate={{ strokeDashoffset: [0, -80] }} transition={{ duration: 11, repeat: Infinity, ease: "linear" }} />
        </svg>
        <div className="absolute left-1/2 top-1/2 h-52 w-52 -translate-x-1/2 -translate-y-1/2 rounded-full border border-[#F4664D]/15 bg-[#F4664D]/[0.05]" />
        <motion.div layout className="absolute left-1/2 top-1/2 w-[min(82%,23rem)] -translate-x-1/2 -translate-y-1/2 rounded-[20px] border border-[#FFC24B]/35 bg-[#2B0F20] p-5 text-[#FFF6DE] shadow-[0_28px_65px_-30px_rgba(43,15,32,0.95)] sm:p-6">
          <div className="flex items-center justify-between gap-4">
            <span className="font-mono-tech text-[11px] font-bold uppercase tracking-[0.16em] text-[#FFC24B]">A thread found</span>
            <Sparkles className="h-4 w-4 text-[#F4664D]" aria-hidden="true" />
          </div>
          <p className="sociq-editorial mt-5 text-[clamp(1.55rem,3vw,2.7rem)] leading-[1.02]">{idea.label}.</p>
          <div className="mt-5 flex items-center gap-2 text-[12px] text-[#F4DDBB]"><span className="h-1.5 w-1.5 rounded-full bg-[#34D399]" /> written in your voice <ArrowRight className="ml-auto h-4 w-4 text-[#FFC24B]" aria-hidden="true" /></div>
        </motion.div>
        {channels.map((channel) => (
          <motion.span key={channel.label} aria-hidden="true" animate={{ y: [0, -4, 0] }} transition={{ duration: 5 + channel.label.length / 2, repeat: Infinity, ease: "easeInOut", delay: channel.label.length % 3 }} className={`hero-channel absolute hidden sm:block ${channel.className} rounded-full border border-[#8A2E5E]/14 bg-[#FFFDF7]/70 px-3 py-1.5 font-mono-tech text-[11px] font-bold uppercase tracking-[0.12em] text-[#8A2E5E] shadow-[0_12px_30px_-20px_rgba(43,15,32,0.7)] backdrop-blur-md dark:border-white/12 dark:bg-white/[0.08] dark:text-[#FFC24B]`}>{channel.label}</motion.span>
        ))}
      </div>
      <div className="relative z-10 mt-3 flex flex-wrap justify-center gap-2 sm:hidden" aria-hidden="true">
        {channels.map((channel) => (
          <span key={channel.label} className="rounded-full border border-[#8A2E5E]/14 bg-[#FFFDF7]/70 px-3 py-1.5 font-mono-tech text-[10px] font-bold uppercase tracking-[0.12em] text-[#8A2E5E] dark:border-white/12 dark:bg-white/[0.08] dark:text-[#FFC24B]">{channel.label}</span>
        ))}
      </div>
      <div className="relative z-10 flex items-center justify-between gap-3 border-t border-[#8A2E5E]/10 pt-4 text-[12px] text-[#6E3855] dark:border-white/10 dark:text-[#F4DDBB]
      "><span className="font-mono-tech text-[11px] uppercase tracking-[0.12em]"><strong className="text-[#8A2E5E] dark:text-[#FFC24B]">20</strong> considered → <strong className="text-[#8A2E5E] dark:text-[#FFC24B]">1</strong> kept</span><span className="text-[12px] font-medium text-[#6E3855] dark:text-[#F4DDBB]">kept with care</span></div>
    </div>
  );
}

function IdeaField({
  selected,
  onSelect,
}: {
  selected: number;
  onSelect: (index: number) => void;
}) {
  const activeIdea = ideas[selected];
  const [threshold, setThreshold] = useState(ACCEPT_THRESHOLD);
  const keptCount = landingCandidates.filter((c) => c.score >= threshold).length;

  return (
    <div className="relative overflow-hidden rounded-[24px] border border-[#8A2E5E]/16 bg-[#2B0F20]/[0.96] p-5 text-[#FFF6DE] shadow-[0_35px_90px_-45px_rgba(43,15,32,0.9)] sm:p-7">
      <div className="absolute inset-0 bg-[linear-gradient(120deg,rgba(255,194,75,0.08),transparent_35%),linear-gradient(320deg,rgba(244,102,77,0.1),transparent_46%)]" />
      <div className="relative z-10 flex flex-col gap-5 border-b border-[#FFF6DE]/12 pb-5 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <SectionLabel dark>Example run / discovery</SectionLabel>
          <h2 className="sociq-editorial mt-3 max-w-[16ch] text-[clamp(2.2rem,4.5vw,3.75rem)] leading-[0.98]">The field is looking for a thread.</h2>
        </div>
        <div className="flex shrink-0 items-center gap-4 font-mono-tech text-[11px] uppercase tracking-[0.14em] text-[#F4DDBB]">
          <span><strong className="text-[#FFC24B]">20</strong> considered</span>
          <span className="h-1 w-1 rounded-full bg-[#F4664D]" />
          <span aria-live="polite"><strong className="text-[#FFC24B]">{keptCount}</strong> kept</span>
        </div>
      </div>

      <div className="relative z-10 mt-6 grid gap-4 lg:grid-cols-[0.92fr_1.35fr_0.82fr] lg:items-stretch">
        <div className="rounded-[20px] border border-[#FFF6DE]/12 bg-[#FFF6DE]/[0.045] p-3">
          <div className="flex items-center justify-between px-2 pb-2 font-mono-tech text-[11px] uppercase tracking-[0.15em] text-[#F4DDBB]">
            <span>In the field</span><span>01—05</span>
          </div>
          <div className="space-y-1">
            {ideas.map((idea, index) => {
              const active = selected === index;
              return (
                <motion.button key={idea.label} type="button" onClick={() => onSelect(index)} whileHover={{ x: 3 }} animate={{ opacity: active ? 1 : 0.56 }} className={`flex min-h-[52px] w-full items-center gap-3 rounded-[12px] px-3 text-left transition-colors focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#FFC24B]/25 ${active ? "bg-[#FFC24B]/16 text-[#FFF6DE]" : "hover:bg-[#FFF6DE]/[0.06]"}`}>
                  <span className={`h-2 w-2 shrink-0 rounded-full ${active ? "bg-[#FFC24B] shadow-[0_0_14px_rgba(255,194,75,0.8)]" : "bg-[#F4DDBB]/45"}`} />
                  <span className="min-w-0"><span className="block truncate text-sm font-semibold">{idea.label}</span><span className="block truncate text-[12px] text-[#F4DDBB]">{idea.detail}</span></span>
                </motion.button>
              );
            })}
          </div>
        </div>

        <motion.div layout className="relative flex min-h-[290px] flex-col justify-between overflow-hidden rounded-[20px] border border-[#FFC24B]/30 bg-[#FFF6DE] p-5 text-[#2B0F20] shadow-[0_25px_65px_-30px_rgba(255,194,75,0.48)] sm:p-6">
          <div className="absolute -right-12 -top-12 h-36 w-36 rounded-full border border-[#F4664D]/20" />
          <div className="relative flex items-center justify-between gap-4 font-mono-tech text-[11px] font-bold uppercase tracking-[0.16em] text-[#8A2E5E]"><span>Selected thread</span><Sparkles className="h-4 w-4 text-[#F4664D]" aria-hidden="true" /></div>
          <AnimatePresence mode="wait">
            <motion.div key={activeIdea.label} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.32, ease: [0.16, 1, 0.3, 1] }} className="relative">
              <p className="sociq-editorial max-w-[12ch] text-[clamp(1.8rem,3.4vw,3rem)] leading-[1.02]">{activeIdea.label}</p>
              <p className="mt-3 max-w-[30ch] text-sm leading-[1.55] text-[#6E3855]">{activeIdea.detail}. This is the thread SOCIQ is deciding whether to keep.</p>
            </motion.div>
          </AnimatePresence>
          <div className="relative mt-5 flex items-center justify-between border-t border-[#8A2E5E]/12 pt-4 text-[12px] text-[#6E3855]"><span>Focus is sharpening</span><span className="text-[12px] font-medium">look closer</span></div>
        </motion.div>

        <div className="flex flex-col justify-between rounded-[20px] border border-[#F4664D]/25 bg-[#F4664D]/[0.09] p-5">
          <div><p className="font-mono-tech text-[11px] font-bold uppercase tracking-[0.16em] text-[#FFC24B]">Why it stays</p><p className="mt-4 text-[15px] leading-[1.55] text-[#FFF6DE]">It has a real change inside it, not just a headline.</p></div>
          <div className="mt-6"><div className="flex items-end justify-between"><label htmlFor="landing-threshold" className="text-[12px] text-[#F4DDBB]">keep threshold</label><strong className="sociq-editorial text-4xl text-[#FFC24B]" aria-live="polite">{threshold}</strong></div><input id="landing-threshold" type="range" min={0} max={100} step={1} value={threshold} onChange={(e) => setThreshold(Number(e.target.value))} className="sociq-range mt-2 w-full" aria-label="Accept threshold, drag to test how many of 20 candidates survive" aria-valuetext={`${threshold}, ${keptCount} of 20 kept`} /><div className="mt-2 h-1.5 rounded-full bg-[#FFF6DE]/15"><motion.div animate={{ width: `${threshold}%` }} transition={{ duration: 0.3, ease: [0.16, 1, 0.3, 1] }} className="h-full rounded-full bg-[#FFC24B]" /></div><p className="mt-3 text-[12px] leading-[1.5] text-[#F4DDBB]" aria-live="polite">{keptCount} of 20 survive at {threshold}. Representative cycle.</p><a href="#angles" className="mt-4 inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-[12px] bg-[#FFC24B] px-4 text-sm font-bold text-[#2B0F20] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#FFF6DE]/25">Bring this idea forward <ArrowRight className="h-4 w-4" aria-hidden="true" /></a></div>
        </div>
      </div>

      <div className="relative z-10 mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-[#FFF6DE]/12 pt-4 text-[12px] text-[#F4DDBB]"><span>Drag the threshold to test the gate.</span><span className="font-mono-tech text-[11px] uppercase tracking-[0.12em] text-[#FFC24B]" aria-live="polite">{threshold} to keep · {keptCount}/20</span></div>
    </div>
  );
}

function AngleField({
  selected,
  onSelect,
}: {
  selected: number;
  onSelect: (index: number) => void;
}) {
  return (
    <div className="relative min-h-[390px] overflow-hidden border-y border-[#8A2E5E]/16 py-10 sm:py-12 dark:border-white/12">
      <div className="relative z-10 flex items-start justify-between gap-4">
        <div>
          <SectionLabel tone="quiet">Choosing what matters</SectionLabel>
          <h2 className="sociq-editorial mt-4 max-w-[10ch] text-[clamp(2.3rem,4vw,3.75rem)] leading-[0.96]">
            Then it chooses.
          </h2>
        </div>
      </div>
      <div className="relative z-10 mt-8 grid gap-3 md:grid-cols-3">
        {angles.map((angle, index) => {
          const active = selected === index;
          return (
            <motion.button
              key={angle.label}
              type="button"
              onClick={() => onSelect(index)}
              whileHover={{ y: -3 }}
              animate={{ scale: active ? 1.015 : 1, opacity: active ? 1 : 0.85 }}
              transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
              className={`min-h-[190px] rounded-[20px] border p-5 text-left transition-shadow focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#F4664D]/20 ${active ? "border-[#F4664D]/60 bg-[#2B0F20] text-[#FFF6DE] shadow-[0_20px_50px_-25px_rgba(244,102,77,0.7)]" : "border-[#8A2E5E]/12 bg-[#FFFDF7]/72 text-[#2B0F20] dark:border-white/10 dark:bg-white/[0.05] dark:text-[#FFF6DE]"}`}
            >
              <span
                className={`font-mono-tech text-[11px] font-bold uppercase tracking-[0.16em] ${active ? "text-[#FFC24B]" : "text-[#8A2E5E] dark:text-[#FFC24B]"}`}
              >
                0{index + 1}
              </span>
              <p className="sociq-editorial mt-5 text-[clamp(1.45rem,2.6vw,2.15rem)] leading-[1.02]">
                {angle.label}
              </p>
              <p
                className={`mt-3 text-[13px] leading-[1.5] ${active ? "text-[#F4DDBB]" : "text-[#6E3855] dark:text-[#F4DDBB]"}`}
              >
                {angle.text}
              </p>
            </motion.button>
          );
        })}
      </div>
      <p className="relative z-10 mt-5 max-w-[52ch] text-sm leading-[1.6] text-[#6E3855] dark:text-[#F4DDBB]">
        You choose the thought. SOCIQ takes care of the repetition.
      </p>
    </div>
  );
}

function WritingObject({ angleIndex, idea }: { angleIndex: number; idea: (typeof ideas)[number] }) {
  const [expanded, setExpanded] = useState(false);
  const copy = angles[angleIndex].text;
  return (
    <div className="relative overflow-hidden rounded-[24px] bg-[#2B0F20] p-5 text-[#FFF6DE] shadow-[0_35px_90px_-42px_rgba(43,15,32,0.95)] sm:p-8">
      <div className="relative z-10 grid gap-8 lg:grid-cols-[0.85fr_1.15fr] lg:items-center">
        <div>
          <SectionLabel dark>Now it writes</SectionLabel>
          <h2 className="sociq-editorial mt-4 max-w-[10ch] text-[clamp(2.4rem,5vw,4.25rem)] leading-[0.96]">
            The idea becomes a post.
          </h2>
          <p className="mt-5 max-w-[30ch] text-[15px] leading-[1.6] text-[#F4DDBB]">
            One thought grows into something you could actually share.
          </p>
          <button
            type="button"
            onClick={() => setExpanded((value) => !value)}
            className="mt-6 inline-flex min-h-11 w-fit items-center gap-2 rounded-[12px] border border-[#FFF6DE]/20 px-4 font-body text-sm font-semibold text-[#FFF6DE] transition-colors hover:border-[#FFC24B]/70 hover:text-[#FFC24B] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#FFF6DE]/20"
          >
            {expanded ? "Show the idea" : "Watch it grow"}
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
        <div className="relative flex items-center justify-center">
        <motion.div
          layout
          transition={{ type: "spring", stiffness: 110, damping: 18 }}
          className={`relative w-full rounded-[20px] border border-[#FFC24B]/30 bg-[#FFF6DE] p-5 text-[#2B0F20] shadow-[0_25px_60px_-30px_rgba(255,194,75,0.55)] sm:p-6 ${expanded ? "max-w-[39rem]" : "max-w-[30rem] lg:max-w-none"}`}
        >
          <div className="flex items-center justify-between gap-3 font-mono-tech text-[11px] font-bold uppercase tracking-[0.16em] text-[#8A2E5E]">
            <span>{expanded ? "finished post" : "small idea"}</span>
            <Sparkles className="h-4 w-4 text-[#F4664D]" aria-hidden="true" />
          </div>
          <motion.p
            layout
            className={`sociq-editorial mt-5 ${expanded ? "text-[clamp(1.55rem,3.4vw,2.6rem)] leading-[1.05]" : "text-[clamp(1.45rem,2.6vw,2rem)] leading-[1.12]"}`}
          >
            {expanded ? `${idea.label}. ${copy}` : idea.label}
          </motion.p>
          {expanded && (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              className="mt-6 flex items-center justify-between border-t border-[#8A2E5E]/15 pt-4 text-[12px] text-[#6E3855]"
            >
              <span>Written to sound like you</span>
              <Check className="h-4 w-4 text-[#10B981]" aria-hidden="true" />
            </motion.div>
          )}
        </motion.div>
        </div>
      </div>
    </div>
  );
}

function CheckMoment() {
  const [checked, setChecked] = useState(false);
  return (
    <div className="grid gap-10 lg:grid-cols-[0.8fr_1.2fr] lg:items-center">
      <div>
        <SectionLabel tone="quiet">A second look</SectionLabel>
        <h2 className="sociq-editorial mt-4 max-w-[9ch] text-[clamp(2.5rem,5vw,4.25rem)] leading-[0.96]">
          Before it reaches you.
        </h2>
        <p className="mt-5 max-w-[28ch] text-[15px] leading-[1.6] text-[#6E3855] dark:text-[#F4DDBB]">
          SOCIQ looks for the part that sounds certain before it lets you see
          the draft.
        </p>
      </div>
      <div className="relative min-h-[330px] overflow-hidden rounded-[24px] border border-[#FFF6DE]/14 bg-[#140B12] p-5 text-[#FFF6DE] shadow-[0_32px_90px_-45px_rgba(20,11,18,0.95)] sm:p-8">
        <motion.div
          animate={{ x: checked ? "100%" : "0%" }}
          transition={{ duration: 1.1, ease: [0.16, 1, 0.3, 1] }}
          className="pointer-events-none absolute inset-y-0 left-0 z-10 w-1/2 bg-gradient-to-r from-transparent via-[#FFC24B]/20 to-transparent blur-xl"
        />
        <div className="relative z-20 flex items-center justify-between gap-4">
          <span className="font-mono-tech text-[11px] uppercase tracking-[0.16em] text-[#F4DDBB]">
            {checked ? "ready" : "checking..."}
          </span>
          <Search
            className={`h-4 w-4 ${checked ? "text-[#10B981]" : "animate-pulse text-[#FFC24B]"}`}
            aria-hidden="true"
          />
        </div>
        <AnimatePresence mode="wait">
          <motion.div
            key={checked ? "ready" : "draft"}
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1] }}
            className="relative z-20 mt-12"
          >
            {checked ? (
              <>
                <div className="flex items-center gap-2 font-mono-tech text-[11px] font-bold uppercase tracking-[0.14em] text-[#34D399]">
                  <CircleCheck className="h-4 w-4" aria-hidden="true" /> ready
                </div>
                <p className="sociq-editorial mt-5 max-w-[18ch] text-[clamp(1.55rem,3vw,2.5rem)] leading-[1.06] text-[#FFC24B]">
                  The draft is clear about what it knows.
                </p>
                <button
                  type="button"
                  onClick={() => setChecked(false)}
                  className="mt-7 inline-flex min-h-11 items-center gap-2 rounded-[12px] border border-[#FFF6DE]/15 px-3 text-sm font-semibold text-[#F4DDBB] transition-colors hover:border-[#FFC24B]/50 hover:text-[#FFF6DE] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FFC24B]"
                >
                  <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" /> Check
                  again
                </button>
              </>
            ) : (
              <>
                <p className="sociq-editorial max-w-[18ch] text-[clamp(1.55rem,3vw,2.5rem)] leading-[1.06]">
                  The draft makes a claim it cannot support yet.
                </p>
                <button
                  type="button"
                  onClick={() => setChecked(true)}
                  className="mt-7 inline-flex min-h-11 items-center gap-2 rounded-[12px] bg-[#FFC24B] px-4 font-body text-sm font-bold text-[#2B0F20] transition-colors hover:bg-[#FFD47A] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#FFF6DE]/25"
                >
                  Check the sentence{" "}
                  <Search className="h-4 w-4" aria-hidden="true" />
                </button>
              </>
            )}
          </motion.div>
        </AnimatePresence>
      </div>
    </div>
  );
}

function PlatformMoment() {
  const [platform, setPlatform] = useState<Platform>("LinkedIn");
  const current = platforms[platform];
  const isInstagram = platform === "Instagram";
  const isX = platform === "X";

  return (
    <div className="sociq-glass-surface relative overflow-hidden rounded-[24px] border p-5 sm:p-8">
      <div className="relative z-10 flex flex-col gap-5 border-b border-[#8A2E5E]/12 pb-5 sm:flex-row sm:items-end sm:justify-between dark:border-white/10">
        <div>
          <SectionLabel>One idea / three native versions</SectionLabel>
          <h2 className="sociq-editorial mt-3 max-w-[12ch] text-[clamp(2.35rem,5vw,4.25rem)] leading-[0.97]">Made for wherever you post.</h2>
          <p className="sociq-calligraphy mt-2 text-[1.4rem] text-[#8A2E5E] dark:text-[#FFC24B]">Same thought. Different body.</p>
        </div>
        <div className="sociq-underline-tabs flex gap-1" role="tablist" aria-label="Platform preview">
          {(Object.keys(platforms) as Platform[]).map((item, index, list) => {
            const on = platform === item;
            return (
              <button key={item} type="button" role="tab" aria-selected={on} tabIndex={on ? 0 : -1} onClick={() => setPlatform(item)} onKeyDown={(event) => {
                if (event.key !== "ArrowRight" && event.key !== "ArrowLeft") return;
                event.preventDefault();
                const delta = event.key === "ArrowRight" ? 1 : -1;
                setPlatform(list[(index + delta + list.length) % list.length]);
              }} className={`relative min-h-11 px-4 font-body text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F4664D] ${on ? "text-[#2B0F20] dark:text-[#FFF6DE]" : "text-[#966981] hover:text-[#2B0F20] dark:text-[#8A91A4] dark:hover:text-[#FFF6DE]"}`}>{item}{on ? (<motion.span layoutId="platform-underline" className="absolute inset-x-3 -bottom-px h-[2px] bg-[#8A2E5E] dark:bg-[#FFC24B]" transition={{ duration: 0.3, ease: [0.16, 1, 0.3, 1] }} />) : null}</button>
            );
          })}
        </div>
      </div>

      <div className="relative z-10 mt-6 grid gap-4 lg:grid-cols-[0.34fr_1fr] lg:items-stretch">
        <div className="flex flex-row gap-3 rounded-[20px] border border-[#8A2E5E]/12 bg-[#F9EED4]/45 p-5 dark:border-white/10 dark:bg-white/[0.04] lg:flex-col lg:justify-between">
          <div><p className="font-mono-tech text-[11px] font-bold uppercase tracking-[0.15em] text-[#8A2E5E] dark:text-[#FFC24B]">Idea core</p><p className="sociq-editorial mt-3 text-[1.65rem] leading-[1.02] text-[#2B0F20] dark:text-[#FFF6DE]">The useful change is the one people can feel.</p></div>
          <div className="hidden border-t border-[#8A2E5E]/12 pt-4 text-[13px] leading-[1.5] text-[#6E3855] dark:border-white/10 dark:text-[#F4DDBB] lg:block">SOCIQ keeps the meaning. The channel decides the shape.</div>
        </div>

        <div className={`relative overflow-hidden rounded-[20px] border p-4 sm:p-6 ${isInstagram ? "border-[#E1306C]/30 bg-[#2B0F20] text-[#FFF6DE]" : isX ? "border-[#2B0F20]/18 bg-[#FFFDF7] text-[#2B0F20] dark:border-white/12 dark:bg-[#140B12] dark:text-[#FFF6DE]" : "border-[#0077B5]/20 bg-[#FFFDF7] text-[#2B0F20] dark:border-white/12 dark:bg-[#140B12] dark:text-[#FFF6DE]"}`}>
          <AnimatePresence mode="wait">
            <motion.div key={platform} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }} transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }} className="relative min-h-[275px]">
              <div className={`flex items-center justify-between border-b pb-4 ${isInstagram ? "border-[#FFF6DE]/15" : "border-[#8A2E5E]/10 dark:border-white/10"}`}><span className={`font-mono-tech text-[11px] font-bold uppercase tracking-[0.16em] ${isInstagram ? "text-[#FFC24B]" : "text-[#8A2E5E] dark:text-[#FFC24B]"}`}>{current.tag}</span><span className={`text-[12px] ${isInstagram ? "text-[#F4DDBB]" : "text-[#966981] dark:text-[#F4DDBB]"}`}>example post</span></div>
              <div className={`mt-6 ${isInstagram ? "mx-auto max-w-[22rem] text-center" : isX ? "max-w-[34rem]" : "max-w-[38rem]"}`}>
                <p className={`sociq-editorial whitespace-pre-line ${isInstagram ? "text-[clamp(2rem,4.5vw,3.5rem)] leading-[0.96] text-[#FFF6DE]" : isX ? "text-[clamp(1.8rem,3.5vw,2.8rem)] leading-[1.02]" : "text-[clamp(1.7rem,3vw,2.6rem)] leading-[1.04]"}`}>{current.title}</p>
                <p className={`mt-5 text-sm leading-[1.6] ${isInstagram ? "text-[#F4DDBB]" : "text-[#6E3855] dark:text-[#F4DDBB]"}`}>{current.copy}</p>
              </div>
              <div className={`absolute bottom-0 left-0 right-0 border-t pt-4 ${isInstagram ? "border-[#FFF6DE]/15" : "border-[#8A2E5E]/10 dark:border-white/10"}`}><div className={`flex items-center justify-between gap-4 text-[12px] ${isInstagram ? "text-[#F4DDBB]" : "text-[#6E3855] dark:text-[#F4DDBB]"}`}><span>{current.used} / {current.budget} characters</span><span className="font-mono-tech text-[11px] font-bold uppercase tracking-[0.12em] text-[#10B981]">ready</span></div><div className={`mt-2 h-1.5 overflow-hidden rounded-full ${isInstagram ? "bg-[#FFF6DE]/15" : "bg-[#8A2E5E]/10 dark:bg-white/10"}`}><motion.div initial={{ width: 0 }} animate={{ width: `${Math.round((current.used / current.budget) * 100)}%` }} transition={{ duration: 0.5, ease: [0.16, 1, 0.3, 1] }} className="h-full rounded-full bg-gradient-to-r from-[#F4664D] to-[#FFC24B]" /></div></div>
            </motion.div>
          </AnimatePresence>
        </div>
      </div>
    </div>
  );
}

function StoryMoment() {
  const [stored, setStored] = useState(false);
  const [connected, setConnected] = useState(false);
  return (
    <div className="sociq-glass-surface relative overflow-hidden rounded-[24px] border p-5 sm:p-8">
      <div className="relative z-10 grid gap-10 lg:grid-cols-[0.75fr_1.25fr] lg:items-center">
        <div>
          <SectionLabel tone="quiet">Your story</SectionLabel>
          <h2 className="sociq-editorial mt-4 max-w-[9ch] text-[clamp(2.5rem,5vw,4.25rem)] leading-[0.96]">
            It remembers what matters.
          </h2>
          <p className="mt-5 max-w-[28ch] text-[15px] leading-[1.6] text-[#6E3855] dark:text-[#F4DDBB]">
            Your own experiences give the next post somewhere real to come from.
          </p>
        </div>
        <div className="relative flex flex-col gap-4 sm:min-h-[300px] lg:block lg:min-h-[320px]">
          <motion.div
            animate={{
              x: stored ? 120 : 0,
              y: stored ? 40 : 0,
              scale: stored ? 0.82 : 1,
              opacity: stored ? 0.6 : 1,
            }}
            transition={{ type: "spring", stiffness: 90, damping: 18 }}
            className="relative max-w-[17rem] rounded-[20px] border border-[#8A2E5E]/18 bg-[#FFFDF7] p-5 shadow-[0_22px_50px_-28px_rgba(43,15,32,0.6)] dark:border-white/10 dark:bg-[#140B12] dark:shadow-[0_22px_50px_-28px_rgba(0,0,0,0.65)] lg:absolute lg:left-0 lg:top-0"
          >
            <p className="font-mono-tech text-[11px] font-bold uppercase tracking-[0.16em] text-[#8A2E5E] dark:text-[#FFC24B]">
              your story
            </p>
            <p className="mt-4 text-[15px] leading-[1.5] text-[#2B0F20] dark:text-[#FFF6DE]">
              You rebuilt onboarding after users kept getting stuck.
            </p>
            <button
              type="button"
              onClick={() => setStored((value) => !value)}
              className="mt-5 inline-flex min-h-11 items-center gap-2 rounded-[12px] border border-[#8A2E5E]/20 px-3 text-xs font-bold text-[#8A2E5E] transition-colors hover:bg-[#8A2E5E]/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F4664D] dark:border-white/15 dark:text-[#FFF6DE]"
            >
              {stored ? "Stored" : "Remember this"}
              <Check className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </motion.div>
          <motion.div
            animate={{ opacity: stored ? 1 : 0.5, scale: stored ? 1 : 0.94 }}
            transition={{ duration: 0.4, ease: [0.16, 1, 0.3, 1] }}
            className="relative max-w-[18rem] rounded-[20px] border border-[#F4664D]/35 bg-[#2B0F20] p-5 text-[#FFF6DE] shadow-[0_25px_60px_-30px_rgba(43,15,32,0.75)] sm:ml-auto lg:absolute lg:bottom-0 lg:right-0 lg:ml-0"
          >
            <p className="font-mono-tech text-[11px] font-bold uppercase tracking-[0.16em] text-[#FFC24B]">
              used when it matters
            </p>
            <p className="mt-4 text-[15px] leading-[1.5]">
              The best posts sound like something you have actually learned.
            </p>
            <button
              type="button"
              onClick={() => setConnected((value) => !value)}
              className="mt-5 inline-flex min-h-11 items-center gap-2 rounded-[12px] bg-[#FFC24B] px-3 text-xs font-bold text-[#2B0F20] transition-colors hover:bg-[#FFD47A] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FFF6DE]"
            >
              {connected ? "Added to draft" : "Use in this post"}
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </motion.div>
          <div
            aria-hidden="true"
            className="hidden h-px w-28 bg-gradient-to-r from-[#F4664D] to-[#FFC24B] transition-opacity duration-500 lg:block lg:absolute lg:left-[36%] lg:top-[48%]"
            style={{ opacity: stored ? 0.9 : 0.22 }}
          />
        </div>
      </div>
    </div>
  );
}

function ApprovalMoment() {
  const [step, setStep] = useState(0);
  const [deliveryMode, setDeliveryMode] = useState<"review" | "autopilot">("review");
  const steps = ["READY FOR YOU", "REVIEW", "APPROVE", "PUBLISH"];
  return (
    <div className="relative overflow-hidden rounded-[24px] bg-[#2B0F20] p-5 text-[#FFF6DE] shadow-[0_35px_90px_-44px_rgba(43,15,32,0.95)] sm:p-8">
      <div className="relative z-10 flex flex-col gap-8 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <SectionLabel dark>Ready when you are</SectionLabel>
          <h2 className="sociq-editorial mt-4 max-w-[9ch] text-[clamp(2.5rem,5vw,4.25rem)] leading-[0.96]">
            You still get the final say.
          </h2>
          <p className="mt-5 max-w-[28ch] text-[15px] leading-[1.6] text-[#F4DDBB]">
            SOCIQ does the repeating work. You decide what goes out.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <UserRound className="h-5 w-5 text-[#FFC24B]" aria-hidden="true" />
          <span className="font-mono-tech text-[11px] uppercase tracking-[0.15em] text-[#F4DDBB]">
            human approval
          </span>
        </div>
      </div>
      <div className="relative z-10 mt-9 rounded-[20px] border border-[#FFF6DE]/15 bg-[#140B12]/65 p-4 sm:p-6">
        <div className="mb-6 flex w-fit rounded-[12px] border border-[#FFF6DE]/12 bg-[#FFF6DE]/[0.05] p-1" role="group" aria-label="Publishing mode">
          <button type="button" onClick={() => setDeliveryMode("review")} className={`min-h-11 rounded-[10px] px-4 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#FFC24B]/25 ${deliveryMode === "review" ? "bg-[#FFF6DE] text-[#2B0F20]" : "text-[#F4DDBB] hover:text-[#FFF6DE]"}`}>Review first</button>
          <button type="button" onClick={() => setDeliveryMode("autopilot")} className={`min-h-11 rounded-[10px] px-4 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#FFC24B]/25 ${deliveryMode === "autopilot" ? "bg-[#FFF6DE] text-[#2B0F20]" : "text-[#F4DDBB] hover:text-[#FFF6DE]"}`}>Autopilot</button>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-4">
            <span className="font-mono-tech text-[11px] font-bold uppercase tracking-[0.16em] text-[#FFC24B]">
              example post / {deliveryMode === "review" ? steps[step].toLowerCase() : "scheduled"}
          </span>
          <span className="font-mono-tech text-[11px] text-[#F4DDBB]">
            0{step + 1} / 04
          </span>
        </div>
        <motion.div
          layout
          transition={{ duration: 0.4, ease: [0.16, 1, 0.3, 1] }}
          className="mt-6 rounded-[20px] border border-[#FFC24B]/20 bg-[#FFF6DE] p-5 text-[#2B0F20] sm:p-6"
        >
          <p className="font-mono-tech text-[11px] font-bold uppercase tracking-[0.14em] text-[#8A2E5E]">
              A thought worth keeping
          </p>
          <p className="sociq-editorial mt-4 text-[clamp(1.45rem,3vw,2.4rem)] leading-[1.05]">
            Being busy is not the same as moving forward. The real advantage is
            deciding what deserves your attention.
          </p>
          <div className="mt-6 flex flex-wrap gap-2 text-[12px] text-[#6E3855]">
            <span className="rounded-full bg-[#F9EED4] px-3 py-1.5">
              LinkedIn
            </span>
            <span className="rounded-full bg-[#F9EED4] px-3 py-1.5">
              Written in your voice
            </span>
          </div>
        </motion.div>
        <div className="mt-5 flex flex-wrap gap-2">
          {steps.map((label, index) => (
            <button
              key={label}
              type="button"
              onClick={() => setStep(index)}
              className={`min-h-11 rounded-[10px] border px-3 font-mono-tech text-[11px] font-bold uppercase tracking-[0.12em] transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FFC24B] ${index === step ? "border-[#FFC24B] bg-[#FFC24B] text-[#2B0F20]" : "border-[#FFF6DE]/16 text-[#F4DDBB] hover:border-[#FFC24B]/60"}`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

export default function LandingPage() {
  const [zone, setZone] = useFlareZone("flare");
  const [selectedIdea, setSelectedIdea] = useState(2);
  const [selectedAngle, setSelectedAngle] = useState(1);
  const [navSolid, setNavSolid] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);

  useEffect(() => {
    const handleScroll = () => {
      const progress =
        window.scrollY /
        Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
      const next: FlareZone =
        progress < 0.12
          ? "flare"
          : progress < 0.28
            ? "discovery"
            : progress < 0.46
              ? "focus"
              : progress < 0.65
                ? "calm"
                : progress < 0.84
                  ? "approval"
                  : "closing";
      setZone(next);
      setNavSolid(window.scrollY > 40);
      if (window.scrollY > 24) setMenuOpen(false);
    };
    handleScroll();
    window.addEventListener("scroll", handleScroll, { passive: true });
    window.addEventListener("resize", handleScroll);
    return () => {
      window.removeEventListener("scroll", handleScroll);
      window.removeEventListener("resize", handleScroll);
    };
  }, [setZone]);

  return (
    <div className="sociq-landing relative min-h-screen overflow-x-clip bg-[#FFF6DE] text-[#2B0F20] antialiased dark:bg-[#0B0D12] dark:text-[#FFF6DE]">
      <FlareField zone={zone} />
      <div aria-hidden="true" className="noise-overlay" />
      <a className="sociq-skip-link" href="#main-content">Skip to content</a>
      <header
            className={`fixed left-1/2 top-4 z-40 flex w-[calc(100%-2rem)] max-w-[1180px] -translate-x-1/2 items-center justify-between rounded-[16px] px-4 py-3 transition-all duration-500 sm:top-5 sm:w-[calc(100%-4rem)] sm:px-5 ${navSolid ? "border border-[#8A2E5E]/16 bg-[#FFF6DE]/82 shadow-[0_16px_40px_-24px_rgba(43,15,32,0.7)] backdrop-blur-xl dark:border-white/12 dark:bg-[#140B12]/86" : "border border-[#8A2E5E]/10 bg-[#FFF6DE]/58 shadow-[0_12px_30px_-24px_rgba(43,15,32,0.35)] backdrop-blur-lg dark:border-white/10 dark:bg-[#140B12]/64"}`}
      >
        <Link
          href="#main-content"
          aria-label="SOCIQ home"
          className="rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F4664D]"
        >
          <SociqLogo variant="full" size="sm" />
        </Link>
        <nav
          aria-label="Main navigation"
          className="hidden items-center gap-7 md:flex"
        >
          <a
            href="#find"
            className="sociq-nav-link font-body text-[13px] font-semibold text-[#6E3855] hover:text-[#2B0F20] dark:text-[#F4DDBB] dark:hover:text-[#FFF6DE]"
          >
            How it works
          </a>
          <a
            href="#memory"
            className="sociq-nav-link font-body text-[13px] font-semibold text-[#6E3855] hover:text-[#2B0F20] dark:text-[#F4DDBB] dark:hover:text-[#FFF6DE]"
          >
            Your voice
          </a>
          <a
            href="#control"
            className="sociq-nav-link font-body text-[13px] font-semibold text-[#6E3855] hover:text-[#2B0F20] dark:text-[#F4DDBB] dark:hover:text-[#FFF6DE]"
          >
            Your control
          </a>
        </nav>
        <div className="flex items-center gap-2">
          <SwitchButton />
          <Link
            href="/auth/login"
            className="sociq-cta sociq-cta-dark hidden items-center gap-2 rounded-[12px] bg-[#2B0F20] px-4 py-2.5 font-body text-[13px] font-bold text-[#FFF6DE] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#F4664D]/20 dark:bg-[#FFC24B] dark:text-[#2B0F20] sm:inline-flex"
          >
            Build your SOCIQ{" "}
            <ArrowRight className="sociq-cta-arrow h-3.5 w-3.5" aria-hidden="true" />
          </Link>
          <button
            type="button"
            aria-label={menuOpen ? "Close navigation" : "Open navigation"}
            aria-expanded={menuOpen}
            onClick={() => setMenuOpen((value) => !value)}
            className="inline-flex h-11 w-11 items-center justify-center rounded-full border border-[#8A2E5E]/15 bg-[#FFF6DE]/70 text-[#2B0F20] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#F4664D]/25 dark:border-white/12 dark:bg-[#140B12]/70 dark:text-[#FFF6DE] md:hidden"
          >
            {menuOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
          </button>
        </div>
        {menuOpen && (
          <nav className="absolute inset-x-0 top-[calc(100%+0.5rem)] rounded-[16px] border border-[#8A2E5E]/15 bg-[#FFF6DE]/92 p-2 shadow-[0_20px_50px_-25px_rgba(43,15,32,0.6)] backdrop-blur-xl dark:border-white/12 dark:bg-[#140B12]/94 md:hidden" aria-label="Mobile navigation">
            <a href="#find" onClick={() => setMenuOpen(false)} className="flex min-h-11 items-center rounded-[12px] px-3 text-sm font-semibold text-[#2B0F20] hover:bg-[#F4664D]/10 dark:text-[#FFF6DE]">How it works</a>
            <a href="#memory" onClick={() => setMenuOpen(false)} className="flex min-h-11 items-center rounded-[12px] px-3 text-sm font-semibold text-[#2B0F20] hover:bg-[#F4664D]/10 dark:text-[#FFF6DE]">Your voice</a>
            <a href="#control" onClick={() => setMenuOpen(false)} className="flex min-h-11 items-center rounded-[12px] px-3 text-sm font-semibold text-[#2B0F20] hover:bg-[#F4664D]/10 dark:text-[#FFF6DE]">Your control</a>
            <Link href="/auth/login" onClick={() => setMenuOpen(false)} className="sociq-cta mt-1 flex min-h-11 items-center justify-center rounded-[12px] bg-[#2B0F20] px-3 text-sm font-bold text-[#FFF6DE] dark:bg-[#FFC24B] dark:text-[#2B0F20]">Build your SOCIQ <ArrowRight className="sociq-cta-arrow ml-2 h-4 w-4" /></Link>
          </nav>
        )}
      </header>
      <main id="main-content" className="relative z-10">
        <section className="mx-auto max-w-[1280px] px-4 pb-20 pt-14 sm:px-8 sm:pb-28 sm:pt-24 lg:pt-32">
          <div className="grid items-center gap-12 lg:grid-cols-[0.82fr_1.18fr] lg:gap-16">
            <Reveal mode="up" className="max-w-[34rem]">
              <div className="inline-flex items-center gap-2 rounded-full border border-[#8A2E5E]/18 bg-[#FFFDF7]/60 px-3 py-1.5 text-[11px] font-bold uppercase tracking-[0.18em] text-[#8A2E5E] backdrop-blur-sm dark:border-white/10 dark:bg-white/[0.04] dark:text-[#FFC24B]">
                <span className="relative flex h-2.5 w-2.5">
                  <span className="absolute inline-flex h-full w-full rounded-full bg-[#F4664D] opacity-30" />
                  <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-[#F4664D]" />
                </span>
                SOCIQ / live
              </div>
              <h1 className="sociq-editorial mt-6 max-w-[12ch] text-[clamp(3rem,7vw,6.5rem)] leading-[0.9] tracking-[-0.035em]">
                Never wonder what to <span className="sociq-calligraphy font-normal">post</span> next.
              </h1>
              <p className="mt-7 max-w-[33ch] text-base leading-[1.6] text-[#3D1529] dark:text-[#F4DDBB] sm:text-[18px]">
                SOCIQ finds what is worth saying, writes it in your voice, then
                adapts it for Instagram, X, and LinkedIn. You stay in control.
              </p>
              <div className="mt-9 flex flex-wrap items-center gap-3">
                <Link
                  href="/auth/login"
                  className="sociq-cta sociq-cta-dark inline-flex min-h-12 items-center gap-2 rounded-[12px] bg-[#2B0F20] px-5 font-body text-sm font-bold text-[#FFF6DE] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#F4664D]/20 dark:bg-[#FFC24B] dark:text-[#2B0F20]"
                >
                  Build your SOCIQ{" "}
                  <ArrowRight className="sociq-cta-arrow h-4 w-4" aria-hidden="true" />
                </Link>
                <a
                  href="#find"
                  className="inline-flex min-h-11 items-center gap-2 rounded-[12px] border border-[#8A2E5E]/16 bg-[#FFFDF7]/55 px-4 font-body text-sm font-semibold transition-colors hover:border-[#F4664D]/60 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#F4664D]/20 dark:border-white/12 dark:bg-white/[0.04]"
                >
                  See it working{" "}
                  <ArrowDown className="h-4 w-4" aria-hidden="true" />
                </a>
              </div>
            </Reveal>
            <Reveal mode="side" className="relative">
              <HeroEngine idea={ideas[selectedIdea]} />
            </Reveal>
          </div>
        </section>
        <section
          id="find"
          className="mx-auto max-w-[1180px] px-4 pb-24 sm:px-8 sm:pb-32"
        >
          <Reveal mode="side">
            <IdeaField selected={selectedIdea} onSelect={setSelectedIdea} />
          </Reveal>
        </section>
        <section id="angles" className="mx-auto max-w-[1180px] scroll-mt-24 px-4 pb-24 sm:px-8 sm:pb-32">
          <Reveal>
            <AngleField selected={selectedAngle} onSelect={setSelectedAngle} />
          </Reveal>
        </section>
        <section className="mx-auto max-w-[1180px] px-4 pb-24 sm:px-8 sm:pb-32">
          <Reveal mode="side">
              <WritingObject angleIndex={selectedAngle} idea={ideas[selectedIdea]} />
          </Reveal>
        </section>
        <section
          id="checking"
          className="mx-auto max-w-[1180px] px-4 pb-24 sm:px-8 sm:pb-32"
        >
          <Reveal>
            <CheckMoment />
          </Reveal>
        </section>
        <section className="mx-auto max-w-[1180px] px-4 pb-24 sm:px-8 sm:pb-32">
          <Reveal mode="up">
            <PlatformMoment />
          </Reveal>
        </section>
        <section id="memory" className="mx-auto max-w-[1180px] px-4 pb-24 sm:px-8 sm:pb-32">
          <Reveal mode="side">
            <StoryMoment />
          </Reveal>
        </section>
        <section
          id="control"
          className="mx-auto max-w-[1180px] px-4 pb-24 sm:px-8 sm:pb-32"
        >
          <Reveal>
            <ApprovalMoment />
          </Reveal>
        </section>
        <section className="mx-auto max-w-[1180px] px-4 pb-32 sm:px-8 sm:pb-44">
          <Reveal mode="up" className="text-center">
            <p className="font-mono-tech text-[11px] font-bold uppercase tracking-[0.18em] text-[#8A2E5E] dark:text-[#FFC24B]">
              And while you get on with your day
            </p>
            <h2 className="sociq-editorial mx-auto mt-5 max-w-[12ch] text-[clamp(2.8rem,6vw,6rem)] leading-[0.94]">
              SOCIQ keeps looking for the next thing <span className="sociq-calligraphy font-normal">worth saying.</span>
            </h2>
            <p className="mx-auto mt-6 max-w-[32ch] text-base leading-[1.6] text-[#6E3855] dark:text-[#F4DDBB]">
              The work keeps moving until something useful is ready for you
              again.
            </p>
            <Link
              href="/auth/login"
              className="sociq-cta sociq-cta-dark mt-9 inline-flex min-h-12 items-center gap-2 rounded-[12px] bg-[#2B0F20] px-6 font-body text-sm font-bold text-[#FFF6DE] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#F4664D]/20 dark:bg-[#FFC24B] dark:text-[#2B0F20]"
            >
              Build your SOCIQ{" "}
              <ArrowRight className="sociq-cta-arrow h-4 w-4" aria-hidden="true" />
            </Link>
          </Reveal>
        </section>
      </main>
      <footer className="relative z-10 overflow-hidden border-t border-[#8A2E5E]/12 bg-[#2B0F20]/95 px-4 py-14 text-[#FFF6DE] backdrop-blur-xl sm:px-8 sm:py-20">
        <div className="absolute inset-0 bg-[radial-gradient(circle_at_75%_20%,rgba(255,194,75,0.18),transparent_28%),radial-gradient(circle_at_18%_80%,rgba(244,102,77,0.18),transparent_30%)]" />
        <div className="relative mx-auto max-w-[1180px]">
          <div className="grid gap-10 lg:grid-cols-[1fr_auto] lg:items-end">
            <div>
              <SectionLabel dark>
                Your ideas. Your voice. Your final say.
              </SectionLabel>
              <h2 className="sociq-editorial mt-5 max-w-[14ch] text-[clamp(2.6rem,5.5vw,5rem)] leading-[0.96]">
                Keep your presence moving.
              </h2>
            </div>
            <Link
              href="/auth/login"
              className="sociq-cta inline-flex w-fit items-center gap-2 rounded-[12px] bg-[#FFC24B] px-5 py-3.5 font-body text-sm font-bold text-[#2B0F20] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#FFF6DE]/25"
            >
              Build your SOCIQ{" "}
              <ArrowRight className="sociq-cta-arrow h-4 w-4" aria-hidden="true" />
            </Link>
          </div>
          <div className="mt-16 flex flex-col gap-8 border-t border-[#FFF6DE]/15 pt-6 sm:flex-row sm:items-center sm:justify-between">
            <SociqLogo variant="full" size="sm" />
            <nav
              aria-label="Footer navigation"
              className="flex flex-wrap gap-x-5 gap-y-3 text-[13px] text-[#F4DDBB]"
            >
              <a href="#find" className="transition-colors hover:text-[#FFC24B]">
                How it works
              </a>
              <a href="#memory" className="transition-colors hover:text-[#FFC24B]">
                Your voice
              </a>
              <a href="#control" className="transition-colors hover:text-[#FFC24B]">
                Your control
              </a>
              <Link href="/auth/login" className="transition-colors hover:text-[#FFC24B]">
                Sign in
              </Link>
            </nav>
            <span className="text-[13px] text-[#F4DDBB]">
              A presence that keeps moving.
            </span>
          </div>
        </div>
      </footer>
    </div>
  );
}
