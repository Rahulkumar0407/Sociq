"use client";

import { useEffect, useRef, useState } from "react";
import { motion, useReducedMotion } from "motion/react";
import { Check } from "lucide-react";
import { MOTION_TIERS, SociqPostPreview } from "@/app/components/ui/sociq-primitives";
import { landingPublishing } from "@/content/landing";

export default function ScenePublishing() {
  const reduce = useReducedMotion();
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
      id="scene-channels"
      className="py-16 sm:py-24 lg:py-36 px-4 sm:px-6 lg:px-12 max-w-[1360px] mx-auto w-full relative overflow-visible"
    >
      <div className="max-w-3xl mb-10 sm:mb-14">
        <motion.span
          initial={reduce ? false : { opacity: 0, y: 10 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, amount: 0.15 }}
          transition={MOTION_TIERS.fast}
          className="flex items-center gap-3 text-xs font-body font-bold tracking-[0.22em] uppercase text-[var(--land-soft)] dark:text-[var(--land-accent)] mb-5"
        >
          <span className="h-[2px] w-7 bg-gradient-to-r from-[#FFC24B] to-[#F4664D]" aria-hidden="true" />
          {landingPublishing.eyebrow}
        </motion.span>

        <motion.h2
          initial={reduce ? false : { opacity: 0, y: 16, filter: "blur(10px)" }}
          whileInView={{ opacity: 1, y: 0, filter: "blur(0px)" }}
          viewport={{ once: true, amount: 0.15 }}
          transition={MOTION_TIERS.medium}
          className="font-display font-bold sociq-display-lg text-4xl sm:text-6xl lg:text-7xl text-[var(--land-ink)] dark:text-[var(--land-ink)]"
        >
          {landingPublishing.titleA}
          <span className="block">
            <span className="bg-gradient-to-r from-[var(--land-ink)] to-[var(--land-accent)] dark:from-[var(--land-accent)] dark:to-[var(--land-ember)] bg-clip-text text-transparent">
              {landingPublishing.titleAccent}
            </span>{" "}
            {landingPublishing.titleAfterAccent}
          </span>
        </motion.h2>

        <motion.p
          initial={reduce ? false : { opacity: 0, y: 14 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, amount: 0.15 }}
          transition={{ ...MOTION_TIERS.medium, delay: 0.1 }}
          className="font-body text-base sm:text-lg text-[var(--land-soft)] dark:text-[var(--land-soft)] font-normal leading-relaxed text-pretty max-w-xl mt-5"
        >
          {landingPublishing.sub}
        </motion.p>
      </div>

      {/* The origin thought */}
      <motion.div
        initial={reduce ? false : { opacity: 0, y: 12 }}
        whileInView={{ opacity: 1, y: 0 }}
        viewport={{ once: true }}
        transition={MOTION_TIERS.medium}
        className="text-center mb-6"
      >
        <p className="text-sm font-body font-normal text-[var(--land-soft)] dark:text-[var(--land-soft)] mb-3">
          {landingPublishing.exampleTag}
        </p>
        <p className="font-body font-bold tracking-tight text-xl sm:text-2xl text-[var(--land-ink)] dark:text-[var(--land-ink)]">
          {landingPublishing.originText}
        </p>
      </motion.div>

      {/* Channel-native expressions — distinct voices, no boxes */}
      <div className="max-w-5xl mx-auto w-full">
        {landingPublishing.channels.map((channel, idx) => (
          <motion.div
            key={channel.platform}
            initial={reduce ? false : { opacity: 0, y: 24 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, amount: 0.15 }}
            transition={{ ...MOTION_TIERS.medium, delay: idx * 0.08 }}
            className="grid grid-cols-1 md:grid-cols-12 gap-4 md:gap-8 py-10 sm:py-12 border-t border-[#8A2E5E]/12 dark:border-white/10 last:border-b"
          >
            <div className="md:col-span-4">
              <p className="flex items-center gap-3 font-body font-bold tracking-tight text-2xl sm:text-3xl text-[var(--land-ink)] dark:text-[var(--land-ink)]">
                <span
                  className="w-3 h-3 rounded-full flex-shrink-0"
                  style={{ backgroundColor: channel.color }}
                  aria-hidden="true"
                />
                {channel.platform}
              </p>
              <p className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs font-body font-normal text-[var(--land-soft)] dark:text-[var(--land-soft)]">
                <span className="font-bold">{landingPublishing.exampleTag}</span>
                <span>{channel.voice}</span>
                <span>{channel.limit}</span>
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
                        className="font-body font-bold text-lg sm:text-xl text-[var(--land-ink)] dark:text-[var(--land-soft)] leading-[1.5]"
                      >
                        {slide}
                      </li>
                    ))}
                  </ol>
                  <p className="mt-4 font-body font-normal text-sm text-[var(--land-soft)] dark:text-[var(--land-soft)] leading-relaxed">
                    {channel.body}
                  </p>
                </>
              ) : (
              <div className="font-body font-normal text-lg sm:text-xl text-[var(--land-ink)] dark:text-[var(--land-soft)] leading-[1.5]">
                {channel.body.split("\n").filter((line) => line.trim().length > 0).map((line, i) => (
                  <p key={i} className={i > 0 ? "mt-4" : undefined}>
                    {line}
                  </p>
                ))}
              </div>
              )}
              <div
                className="h-[3px] rounded-full bg-black/[0.07] dark:bg-white/10 overflow-hidden mt-6 max-w-xs"
                role="img"
                aria-label={`Character usage ${channel.limit}`}
              >
                <motion.div
                  initial={reduce ? false : { scaleX: 0 }}
                  whileInView={{ scaleX: 1 }}
                  viewport={{ once: true }}
                  transition={{ duration: 1, ease: [0.16, 1, 0.3, 1], delay: 0.2 }}
                  className="h-full origin-left rounded-full bg-[var(--land-accent)]"
                  style={{ width: channel.meter }}
                />
              </div>
            </div>
          </motion.div>
        ))}
      </div>

      {/* ─── Approval: the handoff, made tangible ─── */}
      <motion.div
        initial={reduce ? false : { opacity: 0, y: 20 }}
        whileInView={{ opacity: 1, y: 0 }}
        viewport={{ once: true, amount: 0.15 }}
        transition={MOTION_TIERS.medium}
        className="max-w-5xl mx-auto w-full mt-16 sm:mt-24 border-t border-[#8A2E5E]/12 dark:border-white/10 pt-10 sm:pt-12"
      >
        <h3 className="font-body font-bold tracking-tight text-3xl sm:text-5xl text-[var(--land-ink)] dark:text-[var(--land-ink)] text-balance">
          {landingPublishing.approvalEyebrow}
        </h3>
        <p className="font-body text-base sm:text-lg font-normal text-[var(--land-soft)] dark:text-[var(--land-soft)] text-pretty max-w-xl mt-4">
          {landingPublishing.approvalSub}
        </p>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-8 mt-10 items-start">
          <div className="lg:col-span-7">
            <p className="mb-3">
              <span className="rounded-full border border-[var(--land-soft)] px-2 py-0.5 text-xs font-body font-bold text-[var(--land-soft)] dark:text-[var(--land-soft)]">
                {landingPublishing.exampleTag}
              </span>
            </p>
            <SociqPostPreview
              text={landingPublishing.channels[0].body}
              authorVoice={`${landingPublishing.channels[0].platform} post`}
            />
            <ol
              className="mt-6 flex flex-wrap items-center gap-x-3 gap-y-2 text-sm font-body font-normal text-[var(--land-soft)] dark:text-[var(--land-soft)]"
              aria-label="Approval steps"
            >
              {landingPublishing.approvalSteps.map((step, i) => (
                <li key={step} className="flex items-center gap-3">
                  {i > 0 && (
                    <span className="text-[var(--land-soft)] dark:text-[var(--land-accent)]" aria-hidden="true">
                      →
                    </span>
                  )}
                  <span>
                    <span className="text-[var(--land-soft)] dark:text-[var(--land-accent)] mr-1.5">
                      0{i + 1}
                    </span>
                    {step}
                  </span>
                </li>
              ))}
            </ol>
          </div>

          {/* The approval action */}
          <div
            className="lg:col-span-5 flex flex-col items-start gap-3"
            aria-live="polite"
          >
            {!approved ? (
              <button
                type="button"
                onClick={approve}
                disabled={working}
                className="inline-flex items-center justify-center gap-3 px-10 py-4 rounded-full font-body text-sm font-bold tracking-wide text-[var(--land-onaccent)] bg-[var(--land-accent)] dark:bg-white dark:text-[var(--land-deep)] shadow-lg shadow-[#8A2E5E]/25 dark:shadow-black/30 transition-all duration-200 hover:bg-[var(--land-ink)] dark:hover:bg-[var(--land-accent)] hover:scale-[1.03] active:scale-[0.98] disabled:opacity-70 cursor-pointer focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[var(--land-accent)] dark:focus-visible:ring-[var(--land-accent)]"
              >
                {working ? (
                  <>
                    <span className="w-4 h-4 rounded-full border-2 border-white/30 border-t-white dark:border-[var(--land-deep)]/30 dark:border-t-[var(--land-deep)] animate-spin" aria-hidden="true" />
                    <span>{landingPublishing.approvingCta}</span>
                  </>
                ) : (
                  <span>{landingPublishing.approveCta}</span>
                )}
              </button>
            ) : (
            <motion.p
              initial={reduce ? false : { opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
                className="inline-flex items-center gap-2 text-sm font-body font-bold text-emerald-600 dark:text-emerald-400"
              >
                <span className="w-5 h-5 rounded-full bg-emerald-500 text-white flex items-center justify-center">
                  <Check className="w-3 h-3" />
                </span>
                {landingPublishing.approvedLabel}
              </motion.p>
            )}
            <p className="text-xs font-body font-normal text-[var(--land-soft)] dark:text-[var(--land-soft)]">
              {approved
                ? landingPublishing.approvedCaption
                : landingPublishing.approveHint}
            </p>
          </div>
        </div>

        <p className="mt-8 text-xs font-body font-normal text-[var(--land-soft)] dark:text-[var(--land-soft)] text-pretty">
          {landingPublishing.apiNote}
        </p>
      </motion.div>
    </section>
  );
}
