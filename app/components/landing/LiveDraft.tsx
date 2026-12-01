"use client";

import { AnimatePresence, motion } from "motion/react";
import { Check, Search, Sparkles, UserRound } from "lucide-react";
import { useState } from "react";
import { useStableReducedMotion } from "@/app/components/landing/product";
import { ACCEPT_THRESHOLD, landingCandidates } from "@/content/landing";
import NotificationCenter from "@/components/forgeui/notification-center";
import {
  COMING_SOON_COPY,
  COMING_SOON_PLATFORMS,
} from "@/lib/platformAvailability";

const angles = [
  { id: "a", label: "Explain what happened.", rationale: "Clear enough for a first post." },
  { id: "b", label: "Challenge the popular read.", rationale: "Sharper, more opinionated, better for replies." },
  { id: "c", label: "Show why it matters to a real person.", rationale: "Warmer and easier to remember later." },
];

/**
 * Only LinkedIn produces a draft in this preview. X and Instagram are
 * rendered as non-interactive Coming Soon labels below — the shared contract
 * is the single source of their copy.
 */
const platforms = {
  LinkedIn: {
    tag: "LinkedIn / draft",
    title: "The useful change is the one people can feel.",
    copy: "A little context, one clear idea, and a reason to care. The long version leaves room for the thought to land.",
    budget: 3000,
    used: 186,
  },
} as const;

type Platform = keyof typeof platforms;

export type Stage = "signal" | "gate" | "angle" | "draft" | "check" | "adapt" | "approve";

const approvalSteps = ["DRAFT", "UNDER REVIEW", "CHECKED", "READY", "YOUR CALL", "APPROVED"] as const;

const stageCopy: Record<Stage, { label: string; status: string; sub: string }> = {
  signal: { label: "SIGNAL 024", status: "FOUND", sub: "Looking across sources before any draft exists." },
  gate: { label: "GATE 75", status: "FILTERING", sub: "Only ideas that survive the threshold move forward." },
  angle: { label: "ANGLE", status: "SELECTED", sub: "The same idea can be told in different ways." },
  draft: { label: "DRAFT 001", status: "WRITING", sub: "The selected idea becomes a real post in your voice." },
  check: { label: "CHECK", status: "CHALLENGED", sub: "Claims are reviewed before anything can be approved." },
  adapt: { label: "ADAPT", status: "LINKEDIN", sub: "One idea, sized for LinkedIn. Other channels are Coming Soon." },
  approve: { label: "APPROVAL", status: "YOUR CALL", sub: "Nothing posts until you give the final yes." },
};

export default function LiveDraft({ stage }: { stage: Stage }) {
  const reduced = useStableReducedMotion();
  const [threshold, setThreshold] = useState(ACCEPT_THRESHOLD);
  const [angleIndex, setAngleIndex] = useState(1);
  const [platform, setPlatform] = useState<Platform>("LinkedIn");
  const [claimChecked, setClaimChecked] = useState(false);
  const [approvalStep, setApprovalStep] = useState(0);

  const kept = landingCandidates.filter((candidate) => candidate.score >= threshold);
  const selectedCandidate = kept[0] ?? landingCandidates[0];
  const angle = angles[angleIndex];
  const platformContent = platforms[platform];

  const body = (() => {
    switch (stage) {
      case "signal":
        return (
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-3">
              {[
                ["Found", "48"],
                ["Considered", "20"],
                ["Held back", String(Math.max(0, 20 - kept.length))],
                ["Ready", String(kept.length)],
              ].map(([label, value]) => (
                <div key={label} className="rounded-[10px] border border-[#8A2E5E]/12 bg-[#F9EED4]/55 p-4">
                  <p className="font-mono-tech text-[10px] uppercase tracking-[0.16em] text-[#966981] dark:text-[#8A91A4]">{label}</p>
                  <p className="mt-1 text-3xl font-semibold tabular-nums">{value}</p>
                </div>
              ))}
            </div>
            <p className="text-[14px] leading-[1.65] text-[#6E3855] dark:text-[#F4DDBB]">
              Sources keep moving into SOCIQ first. Nothing is drafted until something earns attention.
            </p>
          </div>
        );
      case "gate":
        return (
          <div className="space-y-5">
            <div className="flex items-baseline justify-between gap-4">
              <div>
                <label htmlFor="landing-threshold" className="text-[11px] font-bold uppercase tracking-[0.16em] text-[#8A2E5E] dark:text-[#FFC24B]">
                  Threshold
                </label>
                <p className="mt-1 text-5xl font-semibold tabular-nums">{threshold}</p>
              </div>
              <p className="max-w-[12ch] text-right text-[13px] leading-[1.55] text-[#6E3855] dark:text-[#F4DDBB]">
                {kept.length} of {landingCandidates.length} candidates survive.
              </p>
            </div>
            <input
              id="landing-threshold"
              type="range"
              min={0}
              max={100}
              value={threshold}
              onChange={(event) => setThreshold(Number(event.target.value))}
              className="w-full accent-[#8A2E5E] dark:accent-[#FFC24B]"
              aria-label="Candidate score threshold"
            />
            <ol className="space-y-2">
              {landingCandidates.slice(0, 4).map((candidate) => {
                const keptCandidate = candidate.score >= threshold;
                return (
                  <li key={candidate.title} className={`flex items-baseline gap-3 text-[13px] ${keptCandidate ? "" : "opacity-40 line-through"}`}>
                    <span className="font-mono-tech text-[10px] uppercase tracking-[0.12em] text-[#966981] dark:text-[#8A91A4]">{candidate.source}</span>
                    <span className="min-w-0 flex-1 truncate">{candidate.title}</span>
                    <span className="font-mono-tech text-[11px] font-bold tabular-nums">{candidate.score}</span>
                  </li>
                );
              })}
            </ol>
          </div>
        );
      case "angle":
        return (
          <div className="space-y-4">
            <p className="text-[14px] leading-[1.65] text-[#6E3855] dark:text-[#F4DDBB]">
              Selected idea: <span className="font-semibold text-[#2B0F20] dark:text-[#FFF6DE]">{selectedCandidate.title}</span>
            </p>
            <div className="space-y-2">
              {angles.map((option, index) => {
                const active = angleIndex === index;
                return (
                  <button
                    key={option.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setAngleIndex(index)}
                    className={`w-full rounded-[10px] border px-4 py-3 text-left transition-colors focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#F4664D]/20 ${active ? "border-[#8A2E5E]/40 bg-[#F4664D]/8 text-[#2B0F20] dark:border-[#FFC24B]/35 dark:text-[#FFF6DE]" : "border-[#8A2E5E]/12 bg-[#FFFDF7] dark:border-white/10 dark:bg-white/[0.04]"}`}
                  >
                    <span className="block text-[14px] font-semibold">{option.label}</span>
                    <span className="mt-1 block text-[12px] leading-[1.5] text-[#6E3855] dark:text-[#F4DDBB]">{option.rationale}</span>
                  </button>
                );
              })}
            </div>
            <p className="text-[13px] leading-[1.6] text-[#966981] dark:text-[#8A91A4]">
              Selected because this angle best matches your existing point of view.
            </p>
          </div>
        );
      case "draft":
        return (
          <div className="space-y-5">
            <p className="text-[16px] leading-[1.72] text-[#2B0F20] dark:text-[#FFF6DE]">
              {selectedCandidate.title}. {angle.label}
              {" "}
              AI is changing how small teams build, but the advantage is not another tool. It is a clearer decision about where judgment belongs.
            </p>
            <div className="grid gap-2 sm:grid-cols-3">
              {["WRITTEN IN YOUR VOICE", "Tone: direct", "Confidence: high"].map((item) => (
                <p key={item} className="rounded-[10px] border border-[#8A2E5E]/12 px-3 py-2 font-mono-tech text-[10px] uppercase tracking-[0.12em] text-[#8A2E5E] dark:border-white/10 dark:text-[#FFC24B]">
                  {item}
                </p>
              ))}
            </div>
          </div>
        );
      case "check":
        return (
          <div className="space-y-5">
            <p className="text-[16px] leading-[1.72]">
              Teams that post daily see a{" "}
              <span className={claimChecked ? "bg-[#10B981]/12 text-[#047857] dark:bg-[#34D399]/12 dark:text-[#34D399]" : "bg-[#F4664D]/12 text-[#B23B26] dark:bg-[#F4664D]/15 dark:text-[#FCA5A5]"}>
                3x pipeline lift in ninety days
              </span>
              , and the ones that win are the ones who automate first.
            </p>
            <button
              type="button"
              onClick={() => setClaimChecked((value) => !value)}
              className="inline-flex min-h-10 items-center gap-2 rounded-[8px] bg-[#2B0F20] px-4 text-sm font-semibold text-[#FFF6DE] dark:bg-[#FFC24B] dark:text-[#2B0F20]"
            >
              <Search className="h-4 w-4" aria-hidden="true" />
              {claimChecked ? "Check again" : "Check this sentence"}
            </button>
            <p className={`text-[13px] leading-[1.6] ${claimChecked ? "text-[#047857] dark:text-[#34D399]" : "text-[#6E3855] dark:text-[#F4DDBB]"}`}>
              {claimChecked ? "Claim checked: mark as needs qualification before approval." : "The claim is not backed by the evidence available."}
            </p>
          </div>
        );
      case "adapt":
        return (
          <div className="space-y-5">
            <div className="flex flex-wrap gap-1.5">
              {(Object.keys(platforms) as Platform[]).map((item) => (
                <button
                  key={item}
                  type="button"
                  aria-pressed={platform === item}
                  onClick={() => setPlatform(item)}
                  className="inline-flex min-h-[34px] items-center rounded-[8px] bg-[#2B0F20] px-3 text-[13px] font-semibold text-[#FFF6DE] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#F4664D]/20 dark:bg-[#FFC24B] dark:text-[#2B0F20]"
                >
                  {item}
                </button>
              ))}
              {COMING_SOON_PLATFORMS.map((key) => {
                const copy = COMING_SOON_COPY[key];
                return (
                  <span
                    key={key}
                    role="note"
                    title={copy.description}
                    aria-label={`${copy.title}: ${copy.label}. ${copy.description}`}
                    className="inline-flex min-h-[34px] items-center gap-1.5 rounded-[8px] border border-[#8A2E5E]/12 px-3 text-[13px] font-medium text-[#6E3855] dark:border-white/10 dark:text-[#F4DDBB]"
                  >
                    {copy.title}
                    <span className="font-mono-tech text-[9px] uppercase tracking-[0.12em] text-[#966981] dark:text-[#8A91A4]">
                      {copy.label}
                    </span>
                  </span>
                );
              })}
            </div>
            <div className="flex flex-wrap gap-x-4 gap-y-1">
              {COMING_SOON_PLATFORMS.map((key) => (
                <span
                  key={key}
                  role="note"
                  className="font-mono-tech text-[10px] text-[#966981] dark:text-[#8A91A4]"
                >
                  {COMING_SOON_COPY[key].title}: {COMING_SOON_COPY[key].description}
                </span>
              ))}
            </div>
            <div>
              <p className="font-mono-tech text-[10px] uppercase tracking-[0.16em] text-[#8A2E5E] dark:text-[#FFC24B]">{platformContent.tag}</p>
              <p className="mt-3 text-[18px] font-semibold leading-[1.35]">{platformContent.title}</p>
              <p className="mt-3 text-[14px] leading-[1.65] text-[#6E3855] dark:text-[#F4DDBB]">{platformContent.copy}</p>
            </div>
            <p className="font-mono-tech text-[10px] uppercase tracking-[0.16em] text-[#966981] dark:text-[#8A91A4]">
              {platformContent.used} / {platformContent.budget} characters
            </p>
          </div>
        );
      case "approve":
        return (
          <div className="space-y-5">
            <div className="grid grid-cols-3 gap-2">
              {approvalSteps.map((step, index) => (
                <button
                  key={step}
                  type="button"
                  onClick={() => setApprovalStep(index)}
                  className={`rounded-[8px] border px-2 py-2 text-left font-mono-tech text-[9px] uppercase tracking-[0.12em] transition-colors ${approvalStep >= index ? "border-[#F4664D]/30 bg-[#F4664D]/10 text-[#2B0F20] dark:text-[#FFF6DE]" : "border-[#8A2E5E]/10 text-[#966981] dark:border-white/10 dark:text-[#8A91A4]"}`}
                >
                  {step}
                </button>
              ))}
            </div>
            <p className="text-[16px] font-semibold">{approvalSteps[approvalStep]}</p>
            <p className="text-[14px] leading-[1.65] text-[#6E3855] dark:text-[#F4DDBB]">
              SOCIQ prepares the work. You decide what leaves the desk.
            </p>
            <button
              type="button"
              onClick={() => setApprovalStep((step) => Math.min(step + 1, approvalSteps.length - 1))}
              className="inline-flex min-h-10 items-center gap-2 rounded-[8px] bg-[#2B0F20] px-4 text-sm font-semibold text-[#FFF6DE] dark:bg-[#FFC24B] dark:text-[#2B0F20]"
            >
              <Sparkles className="h-4 w-4" aria-hidden="true" />
              Advance approval
            </button>
          </div>
        );
    }
  })();

  return (
    <div className="flex max-h-[calc(100vh-7rem)] flex-col overflow-hidden rounded-[16px] border border-[#8A2E5E]/15 bg-[#FFFDF7] shadow-[0_30px_70px_-50px_rgba(43,15,32,0.7)] dark:border-white/10 dark:bg-[#140B12]">
      <div className="border-b border-[#8A2E5E]/12 bg-[#F9EED4]/65 px-5 py-4 dark:border-white/10 dark:bg-white/[0.04]">
        <div className="flex items-start justify-between gap-4">
          <div>
            <p className="font-mono-tech text-[10px] font-bold uppercase tracking-[0.16em] text-[#8A2E5E] dark:text-[#FFC24B]">
              {stageCopy[stage].label}
            </p>
            <h3 className="mt-1 text-lg font-semibold">
              {stageCopy[stage].sub}
            </h3>
          </div>
          <span className="rounded-full border border-[#8A2E5E]/15 px-2.5 py-1 font-mono-tech text-[9px] uppercase tracking-[0.14em] text-[#966981] dark:border-white/10 dark:text-[#8A91A4]">
            {stageCopy[stage].status}
          </span>
        </div>
      </div>
      <div className="min-h-[360px] flex-1 overflow-y-auto p-5">
        <AnimatePresence mode="wait">
          <motion.div
            key={stage}
            initial={reduced ? false : { opacity: 0, y: 12 }}
            animate={reduced ? {} : { opacity: 1, y: 0 }}
            exit={reduced ? {} : { opacity: 0, y: -12 }}
            transition={{ duration: 0.28, ease: [0.16, 1, 0.3, 1] }}
          >
            {body}
          </motion.div>
        </AnimatePresence>
        {stage === "approve" ? (
          <div className="mt-6 border-t border-[#8A2E5E]/12 pt-5 dark:border-white/10">
            <NotificationCenter
              cardTitle="Approval prepared"
              cardDescription="SOCIQ sends a notification only when there is something to review."
              notificationTitle="Ready for review"
              notificationDescription="A post is waiting for your approval."
              notificationTime="now"
            />
          </div>
        ) : null}
      </div>
      <div className="border-t border-[#8A2E5E]/12 px-5 py-4 dark:border-white/10">
        <div className="flex items-center justify-between gap-4 text-[12px] text-[#966981] dark:text-[#8A91A4]">
          <span>{kept.length} candidate(s) kept</span>
          <span>Approval required</span>
        </div>
      </div>
    </div>
  );
}
