"use client";

import { useEffect, useRef, useState } from "react";
import { motion } from "motion/react";
import { Check } from "lucide-react";
import { MOTION_TIERS } from "@/app/components/ui/sociq-primitives";
import { landingPublishing } from "@/content/landing";

export default function ScenePublishing() {
  const [approved, setApproved] = useState(false);
  const [working, setWorking] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    []
  );

  const approve = () => {
    if (approved || working) return;
    setWorking(true);
    timer.current = setTimeout(() => {
      setWorking(false);
      setApproved(true);
    }, 1100);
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
          className="flex items-center gap-3 text-xs font-body font-bold tracking-[0.22em] uppercase text-[#8A2E5E] dark:text-[#FFC24B] mb-5"
        >
          <span className="h-[2px] w-7 bg-gradient-to-r from-[#FFC24B] to-[#F4664D]" aria-hidden="true" />
          {landingPublishing.eyebrow}
        </motion.span>

        <motion.h2
          initial={{ opacity: 0, y: 16, filter: "blur(10px)" }}
          whileInView={{ opacity: 1, y: 0, filter: "blur(0px)" }}
          viewport={{ once: true }}
          transition={MOTION_TIERS.medium}
          className="font-display font-bold sociq-display-lg text-4xl sm:text-6xl lg:text-7xl text-[#2B0F20] dark:text-white"
        >
          {landingPublishing.titleA}
          <span className="block">
            <span className="bg-gradient-to-r from-[#2B0F20] to-[#8A2E5E] dark:from-[#FFC24B] dark:to-[#F4664D] bg-clip-text text-transparent">
              {landingPublishing.titleAccent}
            </span>{" "}
            {landingPublishing.titleAfterAccent}
          </span>
        </motion.h2>

        <motion.p
          initial={{ opacity: 0, y: 14 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true }}
          transition={{ ...MOTION_TIERS.medium, delay: 0.1 }}
          className="font-body text-base sm:text-lg text-[#522541] dark:text-slate-300 font-normal leading-relaxed text-pretty max-w-xl mt-5"
        >
          {landingPublishing.sub}
        </motion.p>
      </div>

      {/* The origin thought */}
      <motion.div
        initial={{ opacity: 0, y: 12 }}
        whileInView={{ opacity: 1, y: 0 }}
        viewport={{ once: true }}
        transition={MOTION_TIERS.medium}
        className="text-center mb-6"
      >
        <p className="text-xs font-body font-bold tracking-[0.24em] uppercase text-[#8A2E5E]/70 dark:text-slate-500 mb-3">
          {landingPublishing.originLabel}
        </p>
        <p className="font-display font-bold sociq-display-md text-xl sm:text-2xl text-[#2B0F20] dark:text-white">
          {landingPublishing.originText}
        </p>
      </motion.div>

      {/* Channel-native expressions — distinct voices, no boxes */}
      <div className="max-w-5xl mx-auto w-full">
        {landingPublishing.channels.map((channel, idx) => (
          <motion.div
            key={channel.platform}
            initial={{ opacity: 0, y: 24 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, margin: "-60px" }}
            transition={{ ...MOTION_TIERS.medium, delay: idx * 0.08 }}
            className="grid grid-cols-1 md:grid-cols-12 gap-4 md:gap-8 py-10 sm:py-12 border-t border-[#8A2E5E]/12 dark:border-white/10 last:border-b"
          >
            <div className="md:col-span-4">
              <p className="flex items-center gap-3 font-display font-bold sociq-display-md text-3xl sm:text-4xl text-[#2B0F20] dark:text-white">
                <span
                  className="w-3 h-3 rounded-full flex-shrink-0"
                  style={{ backgroundColor: channel.color }}
                  aria-hidden="true"
                />
                {channel.platform}
              </p>
              <p className="mt-2 text-xs font-body font-bold tracking-[0.2em] uppercase text-[#8A2E5E]/70 dark:text-slate-500">
                {landingPublishing.exampleTag} · {channel.voice} · {channel.limit}
              </p>
            </div>
            <div className="md:col-span-8">
              {"slides" in channel &&
              Array.isArray((channel as { slides?: readonly string[] }).slides) ? (
                <>
                  <ol className="flex flex-col gap-2" aria-label={`${channel.platform} slides`}>
                    {((channel as { slides: readonly string[] }).slides).map((slide) => (
                      <li
                        key={slide}
                        className="font-body font-bold text-lg sm:text-xl text-[#2B0F20] dark:text-slate-100 leading-[1.5]"
                      >
                        {slide}
                      </li>
                    ))}
                  </ol>
                  <p className="mt-4 font-body font-normal text-sm text-[#522541] dark:text-slate-300 leading-relaxed">
                    {channel.body}
                  </p>
                </>
              ) : (
              <div className="font-body font-normal text-lg sm:text-xl text-[#2B0F20] dark:text-slate-100 leading-[1.5]">
                {channel.body.split("\n").filter((line) => line.trim().length > 0).map((line, i) => (
                  <p key={i} className={i > 0 ? "mt-4" : undefined}>
                    {line}
                  </p>
                ))}
              </div>
              )}
              <div className="h-[3px] rounded-full bg-black/[0.07] dark:bg-white/10 overflow-hidden mt-6 max-w-xs">
                <motion.div
                  initial={{ scaleX: 0 }}
                  whileInView={{ scaleX: 1 }}
                  viewport={{ once: true }}
                  transition={{ duration: 1, ease: [0.16, 1, 0.3, 1], delay: 0.2 }}
                  className="h-full origin-left rounded-full bg-gradient-to-r from-[#FFC24B] to-[#F4664D]"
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
        <p className="text-xs font-body font-bold tracking-[0.24em] uppercase text-[#FFC24B] mb-2 text-center">
          {landingPublishing.approvalEyebrow}
        </p>
        <p className="font-body text-sm sm:text-base font-normal text-white/60 dark:text-slate-400 text-center text-pretty max-w-xl mx-auto mb-8">
          {landingPublishing.approvalSub}
        </p>

        <div className="relative">
          {/* Progress rail */}
          <div className="hidden sm:block absolute top-5 left-[12%] right-[12%] h-[2px] bg-white/10 dark:bg-white/10 rounded-full" aria-hidden="true">
            <motion.div
              className="h-full rounded-full bg-gradient-to-r from-[#FFC24B] to-emerald-500 origin-left"
              initial={{ scaleX: 0.5 }}
              animate={{ scaleX: approved ? 1 : working ? 0.8 : 0.5 }}
              transition={{ duration: 0.8, ease: [0.16, 1, 0.3, 1] }}
            />
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-8 sm:gap-4">
            {landingPublishing.approvalSteps.map((step, i) => {
              const reached = approved || i < 2;
              const isApproveNode = i === 2;
              return (
                <div key={step} className="relative flex flex-col items-center text-center gap-3">
                  <span
                    className={`relative z-10 w-10 h-10 rounded-full flex items-center justify-center font-display font-bold text-sm border transition-colors duration-500 ${
                      reached
                        ? "bg-emerald-500 border-emerald-500 text-white"
                        : isApproveNode
                          ? "bg-white/[0.06] border-[#F4664D] text-[#F4664D]"
                          : "bg-transparent border-white/15 text-white/40"
                    }`}
                  >
                    {reached ? <Check className="w-4 h-4" /> : `0${i + 1}`}
                  </span>
                  <span
                    className={`text-xs font-body font-bold ${
                      reached || isApproveNode ? "text-white" : "text-white/40"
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
              className="inline-flex items-center justify-center gap-3 px-10 py-4 rounded-full font-body text-sm font-bold tracking-wide text-[#2B0F20] bg-gradient-to-r from-[#FFC24B] to-[#F4664D] shadow-xl shadow-[#FFC24B]/25 transition-transform duration-200 hover:scale-[1.03] active:scale-[0.98] disabled:opacity-70 cursor-pointer focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#F4664D]/50"
            >
              {working ? (
                <>
                  <span className="w-4 h-4 rounded-full border-2 border-[#2B0F20]/30 border-t-[#2B0F20] animate-spin" aria-hidden="true" />
                  <span>{landingPublishing.approvingCta}</span>
                </>
              ) : (
                <span>{landingPublishing.approveCta}</span>
              )}
            </button>
          ) : (
            <motion.p
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              className="inline-flex items-center gap-2 text-sm font-body font-bold text-emerald-400"
            >
              <span className="w-5 h-5 rounded-full bg-emerald-500 text-white flex items-center justify-center">
                <Check className="w-3 h-3" />
              </span>
              {landingPublishing.approvedLabel}
            </motion.p>
          )}
          <p className="text-xs font-body font-normal text-white/50">
            {approved
              ? landingPublishing.approvedCaption
              : landingPublishing.approveHint}
          </p>
        </div>

        <p className="mt-6 pt-5 border-t border-white/10 text-xs font-body font-normal text-white/50 text-center text-pretty">
          {landingPublishing.apiNote}
        </p>
      </motion.div>
    </section>
  );
}
