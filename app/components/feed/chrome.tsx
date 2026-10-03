"use client";

/**
 * SOCIQ social feed — post chrome.
 *
 * The post is the fundamental landing component. One consistent language:
 * avatar + name + type tag, then content, then product controls. No likes,
 * no follower counts, no engagement numbers — controls are things SOCIQ
 * actually does (inspect, replay, compare, run, approve).
 */

import type { ReactNode } from "react";
import { motion } from "motion/react";
import { useStableReducedMotion } from "../landing/product";

/* ─── Avatar ─────────────────────────────────────────────────────────── */

export function Avatar({ size = 36, label = "S" }: { size?: number; label?: string }) {
  return (
    <span
      aria-hidden="true"
      className="sociq-editorial inline-flex shrink-0 items-center justify-center overflow-hidden rounded-[10px] bg-[#2B0F20] text-[#FFC24B] dark:bg-[#FFC24B] dark:text-[#2B0F20]"
      style={{ width: size, height: size, fontSize: Math.round(size * 0.52), lineHeight: 1 }}
    >
      {label.charAt(0).toUpperCase()}
    </span>
  );
}

/* ─── Type tag ───────────────────────────────────────────────────────── */

export function PostTag({ children }: { children: ReactNode }) {
  return (
    <span className="font-mono-tech text-[10px] font-semibold uppercase tracking-[0.18em] text-[#8A2E5E] dark:text-[#FFC24B]">
      {children}
    </span>
  );
}

/* ─── Post shell ─────────────────────────────────────────────────────── */

export function Post({
  id,
  tag,
  meta,
  children,
  dark = false,
  wide = false,
  className = "",
}: {
  id: string;
  tag: ReactNode;
  meta?: ReactNode;
  children: ReactNode;
  dark?: boolean;
  wide?: boolean;
  className?: string;
}) {
  return (
    <Reveal>
      <article
        id={id}
        aria-label={typeof tag === "string" ? tag : undefined}
        className={`scroll-mt-24 overflow-hidden rounded-[20px] border ${
          dark
            ? "border-[rgba(255,246,222,0.14)] bg-[#2B0F20] text-[#FFF6DE] shadow-[0_34px_80px_-44px_rgba(67,33,50,0.75)]"
            : "border-[rgba(43,15,32,0.12)] bg-[rgba(255,253,247,0.88)] shadow-[0_28px_70px_-46px_rgba(67,33,50,0.55),inset_0_1px_0_rgba(255,255,255,0.7)] backdrop-blur-md dark:border-white/12 dark:bg-white/[0.05] dark:shadow-[0_28px_70px_-46px_rgba(0,0,0,0.8)]"
        } ${wide ? "" : ""} ${className}`}
      >
        <header className="flex items-center gap-3 px-5 pt-5 sm:px-6">
          <Avatar />
          <span className="min-w-0 flex-1 leading-tight">
            <span className="block font-body text-[14px] font-bold">SOCIQ</span>
            <PostTag>{tag}</PostTag>
          </span>
          {meta ? (
            <span className="shrink-0 font-mono-tech text-[10px] uppercase tracking-[0.14em] text-[#966981] dark:text-[#8A91A4]">
              {meta}
            </span>
          ) : null}
        </header>
        <div className="px-5 pb-6 pt-4 sm:px-6">{children}</div>
      </article>
    </Reveal>
  );
}

/* ─── Scroll reveal — once, subtle, transform + opacity only ──────────── */

export function Reveal({
  children,
  delay = 0,
  className = "",
}: {
  children: ReactNode;
  delay?: number;
  className?: string;
}) {
  const reduced = useStableReducedMotion();
  return (
    <motion.div
      initial={reduced ? false : { opacity: 0, y: 18 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, amount: 0.12 }}
      transition={{ duration: reduced ? 0 : 0.6, delay: reduced ? 0 : delay, ease: [0.16, 1, 0.3, 1] }}
      className={className}
    >
      {children}
    </motion.div>
  );
}

/* ─── Small product button (control, not decoration) ────────────────── */

export function MiniButton({
  children,
  onClick,
  primary = false,
  ariaLabel,
}: {
  children: ReactNode;
  onClick?: () => void;
  primary?: boolean;
  ariaLabel?: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={ariaLabel}
      className={`inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-[12px] px-4 font-body text-[13px] font-semibold transition-[transform,background-color,color] duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F4664D] active:translate-y-0 ${
        primary
          ? "bg-[#2B0F20] text-[#FFF6DE] hover:-translate-y-0.5 hover:bg-[#8A2E5E] dark:bg-[#FFC24B] dark:text-[#2B0F20] dark:hover:bg-[#ffcd6b]"
          : "border border-[rgba(43,15,32,0.18)] text-[#2B0F20] hover:bg-black/[0.04] dark:border-white/20 dark:text-[#FFF6DE] dark:hover:bg-white/10"
      }`}
    >
      {children}
    </button>
  );
}

/* ─── Text-button (quiet action) ─────────────────────────────────────── */

export function QuietButton({
  children,
  onClick,
  ariaLabel,
}: {
  children: ReactNode;
  onClick?: () => void;
  ariaLabel?: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={ariaLabel}
      className="inline-flex min-h-[40px] items-center rounded-[12px] px-2 font-body text-[13px] font-semibold text-[#8A2E5E] underline decoration-[rgba(138,46,94,0.4)] underline-offset-4 transition-colors hover:text-[#2B0F20] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F4664D] dark:text-[#FFC24B] dark:hover:text-[#FFF6DE]"
    >
      {children}
    </button>
  );
}
