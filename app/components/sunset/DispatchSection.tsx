"use client";

import {
  CalendarClock,
  Check,
  FilePenLine,
  FileText,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import { useState } from "react";
import { sunsetDispatch } from "@/content/sunset";
import Reveal from "./Reveal";
import ReactionFlow, { type FlowPiece } from "./social/ReactionFlow";
import { useToast } from "./Toast";

const TONE_STYLES: Record<string, string> = {
  aubergine: "border-aubergine/30 bg-aubergine/10 text-aubergine-dark",
  vermilion: "border-vermilion/30 bg-vermilion/10 text-vermilion-dark",
  gold: "border-gold/45 bg-gold/15 text-ink",
  subtle: "border-ink/12 bg-surface-dim text-ink-muted",
};

type SlotKind = "linkedin" | "twitter" | "instagram" | "spark" | "digest";

function slotKind(meta: string): SlotKind {
  const value = meta.toLowerCase();
  if (value.includes("linkedin")) return "linkedin";
  if (value.includes("x thread")) return "twitter";
  if (value.includes("instagram")) return "instagram";
  if (value.includes("spark")) return "spark";
  return "digest";
}

function SlotBadge({ kind }: { kind: SlotKind }) {
  if (kind === "instagram") {
    return (
      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-pink-500/10 text-pink-700">
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          className="h-[18px] w-[18px]"
          aria-hidden="true"
        >
          <rect x="2" y="2" width="20" height="20" rx="5.5" />
          <circle cx="12" cy="12" r="4" />
          <circle cx="17.6" cy="6.4" r="1.1" fill="currentColor" stroke="none" />
        </svg>
      </span>
    );
  }
  if (kind === "linkedin" || kind === "twitter") {
    return (
      <span
        aria-hidden="true"
        className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-[13px] font-extrabold ${
          kind === "linkedin" ? "bg-sky-500/10 text-sky-700" : "bg-ink/6 text-ink"
        }`}
      >
        {kind === "linkedin" ? "in" : "X"}
      </span>
    );
  }
  return (
    <span
      aria-hidden="true"
      className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border ${
        kind === "spark"
          ? "border-gold/50 bg-gold/15 text-ink"
          : "border-aubergine/25 bg-aubergine/10 text-aubergine-dark"
      }`}
    >
      {kind === "spark" ? (
        <Sparkles className="h-[18px] w-[18px]" />
      ) : (
        <FileText className="h-[18px] w-[18px]" />
      )}
    </span>
  );
}

/**
 * Dispatch — the week as a rail. Each node is a slot with an honest state
 * (draft / scheduled / in review / open — never "published"). Approving a
 * slot is a real state change: the node and the sheet both move to
 * "Approved · held for dispatch" and a share motif runs down the rail.
 */
export default function DispatchSection() {
  const { toast } = useToast();
  const [selectedKey, setSelectedKey] = useState<string>(
    sunsetDispatch.days[1].key,
  );
  const [approved, setApproved] = useState<Record<string, boolean>>({});
  const [flow, setFlow] = useState(0);
  const [flowFrom, setFlowFrom] = useState(10);

  const selectedIndex = Math.max(
    0,
    sunsetDispatch.days.findIndex((entry) => entry.key === selectedKey),
  );
  const day = sunsetDispatch.days[selectedIndex] ?? sunsetDispatch.days[0];
  const dayApproved = approved[day.key] ?? false;

  const onApprove = () => {
    if (dayApproved) return;
    setApproved((state) => ({ ...state, [day.key]: true }));
    setFlowFrom(((selectedIndex + 0.5) / sunsetDispatch.days.length) * 100);
    setFlow((count) => count + 1);
    toast("Approval recorded — held for your dispatch");
  };

  const shareFlow: readonly FlowPiece[] = [
    { glyph: "share", from: [flowFrom, 42], to: [97, 42], delay: 0 },
    { glyph: "repost", from: [flowFrom, 46], to: [92, 52], delay: 0.09 },
  ];

  return (
    <section
      id="dispatch"
      className="relative border-t border-ink/8 bg-surface-warm py-20 lg:py-28"
    >
      <div className="mx-auto w-full max-w-[1440px] px-6 lg:px-12">
        <Reveal className="flex flex-wrap items-end justify-between gap-6">
          <div className="max-w-3xl">
            <h2 className="sunset-serif text-[34px] leading-[1.1] tracking-[-0.02em] text-ink sm:text-[44px] lg:text-[52px]">
              {sunsetDispatch.heading}
            </h2>
            <p className="mt-5 max-w-[52ch] text-lg leading-relaxed text-ink-muted">
              {sunsetDispatch.sub}
            </p>
          </div>
          <span className="sunset-mono inline-flex items-center gap-2 rounded-full border border-ink/15 bg-pure px-3.5 py-1.5 text-[11px] font-semibold tracking-[0.1em] text-ink-muted uppercase">
            <ShieldCheck aria-hidden="true" className="h-3.5 w-3.5 text-vermilion" />
            {sunsetDispatch.statusPill}
          </span>
        </Reveal>

        {/* The week rail */}
        <Reveal className="mt-12" delay={80}>
          <div className="relative">
            <ReactionFlow fire={flow} pieces={shareFlow} className="sx-flow--dispatch" />
            <div className="sx-rail" aria-hidden="true" />
            <ul
              role="list"
              aria-label="This week's dispatch slots"
              className="sx-rail-track"
            >
              {sunsetDispatch.days.map((entry) => {
                const selected = entry.key === day.key;
                const isApproved = approved[entry.key] ?? false;
                return (
                  <li key={entry.key} className="min-w-0">
                    <button
                      type="button"
                      aria-pressed={selected}
                      onClick={(event) => {
                        setSelectedKey(entry.key);
                        event.currentTarget.scrollIntoView({
                          behavior: "smooth",
                          block: "nearest",
                          inline: "nearest",
                        });
                      }}
                      className={`sx-node ${selected ? "sx-node--on" : ""}`}
                    >
                      <span className="sx-node-dot" aria-hidden="true" />
                      <span className="sunset-mono text-[11px] font-semibold tracking-widest text-ink-muted uppercase">
                        {entry.day} · {entry.date}
                      </span>
                      <span
                        className={`mt-2 inline-flex rounded-full border px-2.5 py-1 text-[11px] font-bold ${
                          isApproved ? "border-ink/25 bg-ink text-surface" : TONE_STYLES[entry.tone]
                        }`}
                      >
                        {isApproved ? sunsetDispatch.approvedState : entry.state}
                      </span>
                      <span className="mt-2 line-clamp-2 text-[13px] leading-snug font-semibold text-ink">
                        {entry.preview}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>
        </Reveal>

        {/* The focused slot */}
        <Reveal className="mt-8" delay={120}>
          <div key={day.key} className="sx-pane sx-sheet">
            <div className="flex min-w-0 flex-1 flex-col gap-4 sm:flex-row">
              <SlotBadge kind={slotKind(day.meta)} />
              <div className="min-w-0 flex-1">
                <p className="sunset-mono flex flex-wrap items-center gap-x-2 text-[11px] font-semibold tracking-widest text-ink-muted uppercase">
                  {day.day} {day.date} · {day.detail.time} · {day.meta}
                  {dayApproved && (
                    <span className="inline-flex items-center gap-1 rounded-full border border-ink/25 bg-ink px-2.5 py-0.5 tracking-normal normal-case text-surface">
                      <Check aria-hidden="true" className="h-3 w-3 text-gold" />
                      {sunsetDispatch.approvedState}
                    </span>
                  )}
                </p>
                <h3 className="sunset-serif mt-2 text-2xl leading-snug text-ink">
                  {day.detail.title}
                </h3>
                <p className="mt-3 max-w-[68ch] text-[15px] leading-relaxed text-ink-muted">
                  {day.detail.body}
                </p>
                <div className="mt-5 flex flex-wrap gap-3">
                  <button
                    type="button"
                    onClick={() => toast("Draft editing opens in the workspace")}
                    className="inline-flex items-center gap-2 rounded-lg border border-ink/15 bg-surface-warm px-4 py-2.5 text-[13px] font-bold text-ink transition-colors hover:bg-surface-dim"
                  >
                    <FilePenLine aria-hidden="true" className="h-4 w-4" />
                    {sunsetDispatch.editAction}
                  </button>
                  {!dayApproved && (
                    <button
                      type="button"
                      onClick={onApprove}
                      className="inline-flex items-center gap-2 rounded-lg bg-ink px-4 py-2.5 text-[13px] font-bold text-surface transition-all duration-200 hover:-translate-y-px hover:shadow-[0_12px_26px_-12px_rgba(42,38,34,0.55)] active:translate-y-0"
                    >
                      <Check aria-hidden="true" className="h-4 w-4 text-gold" />
                      {sunsetDispatch.approveAction}
                    </button>
                  )}
                </div>
              </div>
            </div>

            <span
              aria-hidden="true"
              className="hidden shrink-0 items-center gap-2 self-start pt-1 xl:flex"
            >
              <CalendarClock className="h-5 w-5 text-vermilion" />
            </span>
          </div>
        </Reveal>
      </div>
    </section>
  );
}
