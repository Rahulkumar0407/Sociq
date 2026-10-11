"use client";

import { useEffect, useRef, useState } from "react";
import { useStableReducedMotion } from "@/app/components/landing/product";

interface RunLine {
  text: string;
  tone: "cmd" | "dim" | "keep" | "strike" | "ok";
  at: string;
}

/**
 * RunDeck — a streaming engine-run log in a browser-chrome frame
 * (Vercel deploy-log pattern, SOCIQ truth): timestamped lines append on a
 * loop with auto-scroll while the status pill flips WORKING → READY.
 * Every number is a real product constant (discovery feeds, evaluated cap,
 * accept threshold); elapsed markers show sequence, never wall-clock.
 * Reduced motion renders the full run statically with the READY pill.
 */
const SCRIPT: RunLine[] = [
  { text: "$ sociq run --cycle", tone: "cmd", at: "+0.0s" },
  { text: "discovered 48 · hn 12 · gh 10 · arxiv 12 · rss 14", tone: "dim", at: "+0.6s" },
  { text: "evaluating 20 of 20 …", tone: "dim", at: "+1.3s" },
  { text: "rejected 19 · struck below 75", tone: "strike", at: "+2.1s" },
  { text: "kept 1 · score 87 · threshold 75", tone: "keep", at: "+2.8s" },
  { text: "angle locked — contrarian", tone: "dim", at: "+3.4s" },
  { text: "draft written in your voice", tone: "dim", at: "+4.1s" },
  { text: "ready for your approval ✓", tone: "ok", at: "+4.7s" },
];

const LINE_INTERVAL = 650;
const HOLD_AFTER_DONE = 2800;

const toneClass: Record<RunLine["tone"], string> = {
  cmd: "text-[#FFC24B]",
  dim: "text-[#F4DDBB]/75",
  keep: "text-[#FFC24B] font-bold",
  strike: "text-[#F4664D]/90",
  ok: "text-[#34D399] font-bold",
};

export default function RunDeck() {
  const reduced = useStableReducedMotion();
  const [count, setCount] = useState(reduced ? SCRIPT.length : 0);
  const bodyRef = useRef<HTMLDivElement>(null);
  const done = count >= SCRIPT.length;

  useEffect(() => {
    if (reduced) {
      setCount(SCRIPT.length);
      return;
    }
    let alive = true;
    let timer: ReturnType<typeof setTimeout>;
    const step = (i: number) => {
      if (!alive) return;
      if (i > SCRIPT.length) {
        timer = setTimeout(() => step(0), HOLD_AFTER_DONE);
        return;
      }
      setCount(i);
      timer = setTimeout(() => step(i + 1), i === 0 ? 500 : LINE_INTERVAL);
    };
    step(0);
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [reduced]);

  useEffect(() => {
    const el = bodyRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [count]);

  return (
    <div className="relative min-h-[390px] overflow-hidden rounded-[24px] border border-[#8A2E5E]/18 bg-[#140B12]/92 p-0 shadow-[0_35px_90px_-50px_rgba(43,15,32,0.7)] backdrop-blur-xl dark:border-white/12 sm:min-h-[470px]">
      <div className="flex items-center justify-between gap-4 border-b border-[#FFF6DE]/10 px-4 py-3 sm:px-5">
        <div className="flex items-center gap-3">
          <span className="flex gap-1.5" aria-hidden="true">
            <span className="h-2.5 w-2.5 rounded-full bg-[#F4664D]/80" />
            <span className="h-2.5 w-2.5 rounded-full bg-[#FFC24B]/80" />
            <span className="h-2.5 w-2.5 rounded-full bg-[#34D399]/80" />
          </span>
          <span className="font-mono-tech text-[11px] font-bold uppercase tracking-[0.14em] text-[#F4DDBB]/70">
            sociq run
          </span>
        </div>
        <span
          role="status"
          className={`inline-flex shrink-0 items-center gap-2 rounded-full border px-3 py-1.5 font-mono-tech text-[11px] font-bold uppercase tracking-[0.12em] ${
            done
              ? "border-[#34D399]/30 bg-[#34D399]/10 text-[#34D399]"
              : "border-[#FFC24B]/30 bg-[#FFC24B]/10 text-[#FFC24B]"
          }`}
        >
          <span
            className={`h-1.5 w-1.5 rounded-full bg-current ${done ? "" : "sociq-live-dot"}`}
          />
          {done ? "ready" : "working"}
        </span>
      </div>

      <div
        ref={bodyRef}
        className="flex h-[330px] flex-col gap-2 overflow-hidden px-4 py-4 sm:h-[400px] sm:px-5"
        aria-label="Example engine run log"
      >
        {SCRIPT.slice(0, count).map((line, i) => (
          <p
            key={`${line.text}-${i}`}
            className="motion-safe:animate-[fadeInUp_0.3s_ease-out_both] font-mono-tech text-[12px] leading-[1.6] sm:text-[13px]"
          >
            <span className="mr-3 text-[#F4DDBB]/35">{line.at}</span>
            <span className={toneClass[line.tone]}>{line.text}</span>
          </p>
        ))}
        {!done && !reduced && (
          <span className="mt-1 inline-block h-4 w-2 animate-pulse bg-[#FFC24B]" aria-hidden="true" />
        )}
      </div>

      <div className="flex items-center justify-between gap-3 border-t border-[#FFF6DE]/10 px-4 py-3 sm:px-5">
        <span className="font-mono-tech text-[11px] uppercase tracking-[0.12em] text-[#F4DDBB]/60">
          <strong className="text-[#FFC24B]">20</strong> considered →{" "}
          <strong className="text-[#FFC24B]">1</strong> kept
        </span>
        <span className="text-[12px] font-medium text-[#F4DDBB]/70">representative cycle</span>
      </div>
    </div>
  );
}
