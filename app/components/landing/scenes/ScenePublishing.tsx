"use client";

import { useRef, useState } from "react";
import { motion, useReducedMotion } from "motion/react";
import { Check } from "lucide-react";
import { MOTION_TIERS, SociqFlowPath } from "@/app/components/ui/sociq-primitives";

const CHANNELS = [
  {
    platform: "LinkedIn",
    color: "#0A66C2",
    voice: "The full argument",
    limit: "425 / 3000",
    meter: "14%",
    body: "AI isn't replacing creators—it's giving them more room to create.\n\nWhen routine syntax generation is delegated to background agents, engineering shifts from boilerplate to architectural judgment.\n\nWhat is your team delegating first?",
    scale: "text-base sm:text-xl",
  },
  {
    platform: "X",
    color: "#0F1115",
    voice: "The punchline",
    limit: "203 / 280",
    meter: "73%",
    body: "AI isn't replacing creators. It's giving them more room to create.",
    scale: "text-3xl sm:text-5xl",
  },
  {
    platform: "Instagram",
    color: "#E1306C",
    voice: "The carousel",
    limit: "199 / 2200",
    meter: "9%",
    body: "01 · AI gives you more room to think.\n02 · Synthesizing discourse beats typing boilerplate.\n03 · Delegate the routine. Elevate your judgment.\n04 · The future belongs to orchestrators.",
    scale: "text-base sm:text-lg",
  },
];

const APPROVAL_STEPS = ["Ready", "SOCIQ asks", "You approve", "Ready to publish"];

export default function ScenePublishing() {
  const reduce = useReducedMotion();
  const [approved, setApproved] = useState(false);
  const [working, setWorking] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const approve = () => {
    if (approved || working) return;
    setWorking(true);
    timer.current = setTimeout(
      () => {
        setWorking(false);
        setApproved(true);
      },
      reduce ? 60 : 1100
    );
  };

  return (
    <section
      id="scene-publishing"
      className="py-16 sm:py-24 lg:py-36 px-4 sm:px-6 lg:px-12 max-w-[1360px] mx-auto w-full relative overflow-visible"
    >
      <div className="max-w-3xl mb-10 sm:mb-14">
        <motion.span
          initial={{ opacity: 0, y: 10 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true }}
          transition={MOTION_TIERS.fast}
          className="flex items-center gap-3 text-[11px] font-body font-bold tracking-[0.22em] uppercase text-[#8A2E5E] dark:text-[#FFC24B] mb-5"
        >
          <span className="h-[2px] w-7 bg-gradient-to-r from-[#FFC24B] to-[#F4664D]" aria-hidden="true" />
          04 — Publishing
        </motion.span>

        <motion.h2
          initial={{ opacity: 0, y: 16, filter: "blur(10px)" }}
          whileInView={{ opacity: 1, y: 0, filter: "blur(0px)" }}
          viewport={{ once: true }}
          transition={MOTION_TIERS.medium}
          className="font-display text-4xl sm:text-6xl lg:text-7xl font-bold tracking-[-0.04em] text-[#2B0F20] dark:text-white leading-[0.98]"
        >
          One idea.
          <span className="block bg-gradient-to-r from-[#8A2E5E] to-[#F4664D] dark:from-[#FFC24B] dark:to-[#F4664D] bg-clip-text text-transparent">
            Every channel.
          </span>
        </motion.h2>
      </div>

      {/* The origin thought */}
      <motion.div
        initial={{ opacity: 0, y: 12 }}
        whileInView={{ opacity: 1, y: 0 }}
        viewport={{ once: true }}
        transition={MOTION_TIERS.medium}
        className="text-center mb-6"
      >
        <p className="text-[11px] font-body font-bold tracking-[0.24em] uppercase text-[#8A2E5E]/60 dark:text-slate-500 mb-3">
          The origin
        </p>
        <p className="font-display font-semibold text-xl sm:text-2xl text-[#2B0F20] dark:text-white tracking-tight">
          “AI isn&apos;t replacing creators. It&apos;s giving them more room to create.”
        </p>
      </motion.div>

      {/* Branching conduit: one becomes three */}
      <div className="w-full max-w-2xl mx-auto h-14 flex justify-center items-center pointer-events-none mb-4" aria-hidden="true">
        <svg className="w-full h-full" viewBox="0 0 600 56" fill="none" preserveAspectRatio="xMidYMid meet">
          <line x1="300" y1="0" x2="300" y2="18" stroke="rgba(138, 46, 94, 0.3)" strokeWidth="2" />
          <path d="M300,18 C300,40 110,22 110,56" stroke="rgba(138, 46, 94, 0.22)" strokeWidth="2" />
          <line x1="300" y1="18" x2="300" y2="56" stroke="rgba(244, 102, 77, 0.45)" strokeWidth="2" />
          <path d="M300,18 C300,40 490,22 490,56" stroke="rgba(138, 46, 94, 0.22)" strokeWidth="2" />
        </svg>
      </div>

      {/* Channel-native expressions — distinct voices, no boxes */}
      <div className="max-w-5xl mx-auto w-full">
        {CHANNELS.map((channel, idx) => (
          <motion.div
            key={channel.platform}
            initial={{ opacity: 0, y: 24 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, margin: "-60px" }}
            transition={{ ...MOTION_TIERS.medium, delay: idx * 0.08 }}
            className="grid grid-cols-1 md:grid-cols-12 gap-4 md:gap-8 py-10 sm:py-12 border-t border-[#8A2E5E]/12 dark:border-white/10 last:border-b"
          >
            <div className="md:col-span-4">
              <p className="flex items-center gap-3 font-display font-bold tracking-tight text-3xl sm:text-4xl text-[#2B0F20] dark:text-white">
                <span
                  className="w-3 h-3 rounded-full flex-shrink-0"
                  style={{ backgroundColor: channel.color }}
                  aria-hidden="true"
                />
                {channel.platform}
              </p>
              <p className="mt-2 text-[11px] font-body font-bold tracking-[0.2em] uppercase text-[#8A2E5E]/60 dark:text-slate-500">
                {channel.voice} · {channel.limit}
              </p>
            </div>
            <div className="md:col-span-8">
              <p
                className={`font-display font-semibold tracking-tight text-[#2B0F20] dark:text-slate-100 leading-[1.15] whitespace-pre-line ${channel.scale}`}
              >
                {channel.body}
              </p>
              <div className="h-[3px] rounded-full bg-black/[0.07] dark:bg-white/10 overflow-hidden mt-6 max-w-xs">
                <motion.div
                  initial={{ scaleX: 0 }}
                  whileInView={{ scaleX: 1 }}
                  viewport={{ once: true }}
                  transition={{ duration: 1, ease: [0.16, 1, 0.3, 1], delay: 0.2 }}
                  className="h-full w-full origin-left rounded-full bg-gradient-to-r from-[#FFC24B] to-[#F4664D]"
                  style={{ width: channel.meter }}
                />
              </div>
            </div>
          </motion.div>
        ))}
      </div>

      {/* ─── Approval: the handoff, made tangible ─── */}
      <motion.div
        initial={{ opacity: 0, y: 20 }}
        whileInView={{ opacity: 1, y: 0 }}
        viewport={{ once: true, margin: "-60px" }}
        transition={MOTION_TIERS.medium}
        className="max-w-5xl mx-auto w-full mt-16 sm:mt-24 rounded-[28px] p-6 sm:p-8 bg-[#2B0F20] dark:bg-[#121620] border border-[#2B0F20] dark:border-white/10 shadow-xl"
      >
        <p className="text-[11px] font-body font-bold tracking-[0.24em] uppercase text-[#8A2E5E] dark:text-[#FFC24B] mb-8 text-center">
          Nothing goes out without you
        </p>

        <div className="relative">
          {/* Progress rail */}
          <div className="hidden sm:block absolute top-5 left-[12%] right-[12%] h-[2px] bg-black/[0.08] dark:bg-white/10 rounded-full" aria-hidden="true">
            <motion.div
              className="h-full rounded-full bg-gradient-to-r from-[#FFC24B] to-emerald-500 origin-left"
              initial={{ scaleX: 0.5 }}
              animate={{ scaleX: approved ? 1 : working ? 0.8 : 0.5 }}
              transition={{ duration: 0.8, ease: [0.16, 1, 0.3, 1] }}
            />
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-8 sm:gap-4">
            {APPROVAL_STEPS.map((step, i) => {
              const reached = approved || i < 2;
              const isApproveNode = i === 2;
              return (
                <div key={step} className="relative flex flex-col items-center text-center gap-3">
                  <span
                    className={`relative z-10 w-10 h-10 rounded-full flex items-center justify-center font-display font-bold text-sm border transition-colors duration-500 ${
                      reached
                        ? "bg-emerald-500 border-emerald-500 text-white"
                        : isApproveNode
                          ? "bg-[#FFFDF7] dark:bg-[#121620] border-[#F4664D] text-[#F4664D] shadow-[inset_0_1px_1px_rgba(255,255,255,0.8)]"
                          : "bg-transparent border-[#8A2E5E]/20 dark:border-white/15 text-[#8A2E5E]/50 dark:text-slate-500"
                    }`}
                  >
                    {reached ? <Check className="w-4 h-4" /> : `0${i + 1}`}
                  </span>
                  <span
                    className={`text-xs font-body font-bold ${
                      reached || isApproveNode
                        ? "text-[#2B0F20] dark:text-white"
                        : "text-[#8A2E5E]/50 dark:text-slate-500"
                    }`}
                  >
                    {step}
                  </span>
                </div>
              );
            })}
          </div>
        </div>

        {/* The approval action */}
        <div className="flex flex-col items-center gap-3 mt-10" aria-live="polite">
          {!approved ? (
            <button
              type="button"
              onClick={approve}
              disabled={working}
              className="inline-flex items-center justify-center gap-3 px-10 py-4 rounded-full font-body text-sm font-bold tracking-wide text-[#2B0F20] bg-gradient-to-r from-[#FFC24B] to-[#F4664D] shadow-[inset_0_1px_1px_rgba(255,255,255,0.55),0_12px_28px_rgba(244,102,77,0.24)] transition-transform duration-200 hover:scale-[1.03] active:scale-[0.98] disabled:opacity-70 cursor-pointer focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#F4664D]/50"
            >
              {working ? (
                <>
                  <span className="w-4 h-4 rounded-full border-2 border-[#2B0F20]/30 border-t-[#2B0F20] animate-spin" aria-hidden="true" />
                  <span>Publishing…</span>
                </>
              ) : (
                <span>Approve this post</span>
              )}
            </button>
          ) : (
            <motion.p
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              className="inline-flex items-center gap-2 text-sm font-body font-bold text-emerald-700 dark:text-emerald-400"
            >
              <span className="w-5 h-5 rounded-full bg-emerald-500 text-white flex items-center justify-center">
                <Check className="w-3 h-3" />
              </span>
              Published to your workspace
            </motion.p>
          )}
          <p className="text-[11px] font-body text-[#8A2E5E]/60 dark:text-slate-500">
            {approved
              ? "Logged with a timestamp — just like the real flow."
              : "Try it — this is exactly how SOCIQ asks, every cycle."}
          </p>
        </div>
      </motion.div>

      {/* Flow thread into Scene 05 */}
      <div className="w-full mt-10 sm:mt-16 lg:mt-24">
        <SociqFlowPath height={140} flip />
      </div>
    </section>
  );
}
