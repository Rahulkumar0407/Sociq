"use client";

/**
 * The landing page's visual system.
 *
 * Rules this file enforces, because they are the ones that stop a landing page
 * from turning back into a document:
 *
 *   - TYPE IS THE CAPTION. A serif statement labels the object below it. It
 *     never carries the meaning on its own.
 *   - ONE FRAMING MOVE PER SECTION. `Surface` is the only container. Sections
 *     are open compositions; there are no boxed wrappers around boxes.
 *   - ONE RADIUS SCALE. 24px for objects, 12px for controls, 999px only for
 *     things that are genuinely pill-shaped. Nothing in between.
 *   - MONO IS STATUS ONLY. A feed name, a score, a budget, a verdict. Never
 *     prose, never a decorative label, never an eyebrow.
 *   - NO SECTION NUMBERING. The page is a product, not a document. There are
 *     two plain-language eyebrows on the entire page.
 *   - SHADOWS ARE TINTED. Deep plum on cream, near-black-warm on obsidian.
 *     Never a pure black drop shadow on a light background.
 */

import type { ReactNode } from "react";
import { useSyncExternalStore } from "react";
import { motion, useReducedMotion } from "motion/react";

const subscribeToNothing = () => () => {};
const getClientSnapshot = () => true;
const getServerSnapshot = () => false;

/**
 * Reduced motion, resolved after mount.
 *
 * `useReducedMotion()` is not knowable during SSR, so branching on it inside
 * `initial` produces different markup on the server and the client. Under
 * `prefers-reduced-motion: reduce` that surfaced as a full hydration mismatch
 * across the page: the server emitted `initial={{ opacity: 0 }}` and the
 * client emitted no initial at all, and phase-derived text differed too
 * ("Draft" vs "Cleared").
 *
 * This hook returns false for the first render on both sides, then the real
 * preference. The consequence is that a reduced-motion visitor sees one frame
 * of the starting state, which is the correct thing to show them anyway.
 */
export function useStableReducedMotion(): boolean {
  const prefers = useReducedMotion();
  const hydrated = useSyncExternalStore(
    subscribeToNothing,
    getClientSnapshot,
    getServerSnapshot,
  );
  return hydrated && !!prefers;
}

/* ─── Type ──────────────────────────────────────────────────────────── */

/**
 * Mono, for real metadata only. This is the single most overused element on
 * landing pages and the easiest to abuse: every extra mono label costs the
 * reader a stop. If the string is not a feed name, a number, a status or a
 * verdict, it does not belong here.
 */
export function Meta({
  children,
  tone = "accent",
  className = "",
}: {
  children: ReactNode;
  tone?: "accent" | "quiet" | "pass" | "fail";
  className?: string;
}) {
  const tones = {
    accent: "text-[#8A2E5E] dark:text-[#FFC24B]",
    quiet: "text-[#966981] dark:text-[#8A91A4]",
    pass: "text-[#047857] dark:text-[#34D399]",
    fail: "text-[#A03050] dark:text-[#F4664D]",
  };
  return (
    <span
      className={`font-mono-tech text-[10px] font-semibold uppercase tracking-[0.2em] ${tones[tone]} ${className}`}
    >
      {children}
    </span>
  );
}

/** A numeral that must not jitter when it changes. */
export function Figure({
  children,
  className = "",
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <span
      className={`sociq-figure tabular-nums lining-nums ${className}`}
    >
      {children}
    </span>
  );
}

/* ─── The single container ──────────────────────────────────────────── */

export function Surface({
  children,
  className = "",
  tone = "paper",
}: {
  children: ReactNode;
  className?: string;
  tone?: "paper" | "dark" | "flush";
}) {
  const tones = {
    // The product object on calm paper. A hairline edge, one ambient shadow
    // tinted to the page's own plum, and an inner highlight for the top edge.
    paper:
      "border-[rgba(43,15,32,0.13)] bg-[rgba(255,253,247,0.82)] shadow-[0_28px_70px_-44px_rgba(67,33,50,0.6),inset_0_1px_0_rgba(255,255,255,0.75)] dark:border-white/12 dark:bg-white/[0.05] dark:shadow-[0_28px_70px_-44px_rgba(0,0,0,0.8),inset_0_1px_0_rgba(255,255,255,0.06)]",
    // The only dark solid surface on the page: a threshold, not a form.
    dark:
      "border-[rgba(255,246,222,0.14)] bg-[#2B0F20] shadow-[0_34px_80px_-44px_rgba(67,33,50,0.75),inset_0_1px_0_rgba(255,246,222,0.08)]",
    // A divider between two states of one object. No fill, no shadow.
    flush: "border-transparent bg-transparent shadow-none",
  };
  return (
    <div className={`relative rounded-[24px] border ${tones[tone]} ${className}`}>{children}</div>
  );
}

/* ─── Score bars ────────────────────────────────────────────────────── */

/**
 * A weighted axis, 0 to 4. Bar HEIGHT encodes the weight, so a x3 axis reads
 * heavier than a x1 axis. Six identical bars would be decoration; the visitor
 * has to be able to see why one axis matters more.
 */
export function AxisBar({
  label,
  weight,
  value,
  active = false,
  max = 4,
}: {
  label: string;
  weight: number;
  value: number;
  active?: boolean;
  max?: number;
}) {
  return (
    <div className="flex items-center gap-3">
      <span className="w-[5rem] shrink-0 font-body text-[13px] text-[#3D1529] dark:text-[#F4DDBB]">
        {label}
      </span>
      <span className="flex flex-1 items-center gap-1" aria-hidden="true">
        {Array.from({ length: max }).map((_, index) => (
          <span
            key={index}
            className={`flex-1 rounded-[3px] transition-all duration-500 ${
              index < value
                ? active
                  ? "bg-[#8A2E5E] dark:bg-[#FFC24B]"
                  : "bg-[#8A2E5E]/35 dark:bg-[#FFC24B]/35"
                : "bg-[rgba(43,15,32,0.1)] dark:bg-white/10"
            }`}
            style={{ height: `${3 + weight * 1.5}px` }}
          />
        ))}
      </span>
      <span
        className={`w-8 shrink-0 text-right font-mono-tech text-[11px] ${
          active ? "text-[#8A2E5E] dark:text-[#FFC24B]" : "text-[#966981] dark:text-[#8A91A4]"
        }`}
      >
        ×{weight}
      </span>
      <span className="sr-only">
        {label}: {value} of {max}, weight {weight}
      </span>
    </div>
  );
}

/* ─── Character budget ──────────────────────────────────────────────── */

/**
 * A live character budget against a real platform limit. This is the part a
 * prose paragraph about "platform adaptation" can never carry: the number
 * moves as you change platform, and the warning state is visible.
 */
export function Budget({
  used,
  limit,
  warnAt,
  label,
}: {
  used: number;
  limit: number;
  warnAt: number;
  label: string;
}) {
  const pct = Math.min(100, (used / limit) * 100);
  const over = used > warnAt;
  return (
    <div className="flex items-center gap-4">
      <span className="relative h-[3px] flex-1 overflow-hidden rounded-full bg-[rgba(43,15,32,0.12)] dark:bg-white/12">
        <motion.span
          className={`absolute inset-y-0 left-0 rounded-full ${
            over ? "bg-[#A03050] dark:bg-[#F4664D]" : "bg-[#8A2E5E] dark:bg-[#FFC24B]"
          }`}
          initial={{ width: 0 }}
          animate={{ width: `${pct}%` }}
          transition={{ duration: 0.55, ease: [0.16, 1, 0.3, 1] }}
        />
      </span>
      <span className="font-mono-tech text-[10px] tabular-nums text-[#966981] dark:text-[#8A91A4]">
        {used.toLocaleString()} / {limit.toLocaleString()}
      </span>
      <span className="sr-only">{label}</span>
    </div>
  );
}

/* ─── Tab rail ──────────────────────────────────────────────────────── */

/**
 * An underline tab rail, keyboard complete. The indicator is a 2px rule, not a
 * pill: a pill behind a 11px mono label is a badge pretending to be
 * navigation, and it is the single most common tell on an AI landing page.
 */
export function Tabs({
  items,
  activeIndex,
  onSelect,
  label,
  idPrefix,
}: {
  items: readonly { id: string; label: string }[];
  activeIndex: number;
  onSelect: (index: number) => void;
  label: string;
  idPrefix: string;
}) {
  const reduced = useStableReducedMotion();
  return (
    <div
      role="tablist"
      aria-label={label}
      className="flex items-center gap-1 border-b border-[rgba(43,15,32,0.16)] dark:border-white/16"
    >
      {items.map((item, index) => {
        const on = index === activeIndex;
        return (
          <button
            key={item.id}
            type="button"
            role="tab"
            id={`${idPrefix}-tab-${item.id}`}
            aria-selected={on}
            aria-controls={`${idPrefix}-panel-${item.id}`}
            tabIndex={on ? 0 : -1}
            onClick={() => onSelect(index)}
            onKeyDown={(event) => {
              if (event.key !== "ArrowRight" && event.key !== "ArrowLeft") return;
              event.preventDefault();
              const delta = event.key === "ArrowRight" ? 1 : -1;
              onSelect((index + delta + items.length) % items.length);
            }}
            className={`relative min-h-[46px] px-3 font-body text-[13px] font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F4664D] ${
              on
                ? "text-[#2B0F20] dark:text-[#FFF6DE]"
                : "text-[#966981] hover:text-[#2B0F20] dark:hover:text-[#FFF6DE]"
            }`}
          >
            {item.label}
            {on ? (
              <motion.span
                layoutId={`${idPrefix}-indicator`}
                className="absolute inset-x-1 -bottom-px h-[2px] bg-[#8A2E5E] dark:bg-[#FFC24B]"
                transition={{ duration: reduced ? 0 : 0.3, ease: [0.16, 1, 0.3, 1] }}
              />
            ) : null}
          </button>
        );
      })}
    </div>
  );
}

/* ─── Section shell ─────────────────────────────────────────────────── */

/**
 * The shell is deliberately thin. It owns the max width, the gutters and the
 * vertical rhythm, and nothing else. Composition is each act's own job, which
 * is the only way eight sections stop looking like eight chapters.
 *
 * `label` is opt-in and capped page-wide. It exists for the two places a
 * plain-language category genuinely helps, and it is not a numbering system.
 */
export function Zone({
  id,
  children,
  className = "",
  label,
  labelTone = "accent",
}: {
  id: string;
  children: ReactNode;
  className?: string;
  label?: string;
  labelTone?: "accent" | "quiet";
}) {
  return (
    <section id={id} className={`relative mx-auto w-full max-w-[1280px] px-5 sm:px-8 ${className}`}>
      {label ? (
        <Meta tone={labelTone} className="mb-6 block">
          {label}
        </Meta>
      ) : null}
      {children}
    </section>
  );
}

/**
 * The serif statement. Big, balanced, and always the caption to an object
 * rather than the object itself.
 */
export function Statement({
  children,
  className = "",
  size = "section",
}: {
  children: ReactNode;
  className?: string;
  size?: "hero" | "section" | "moment";
}) {
  const sizes = {
    hero: "text-[clamp(2.75rem,7.2vw,5.5rem)] leading-[0.92]",
    section: "text-[clamp(2.25rem,5.2vw,4rem)] leading-[0.98]",
    moment: "text-[clamp(2rem,6vw,4.75rem)] leading-[0.95]",
  };
  return (
    <h2
      className={`sociq-editorial text-balance text-[#2B0F20] dark:text-[#FFF6DE] ${sizes[size]} ${className}`}
    >
      {children}
    </h2>
  );
}

/** One supporting sentence. There is no two-paragraph variant. */
export function Support({ children, className = "" }: { children: ReactNode; className?: string }) {
  return (
    <p
      className={`text-pretty max-w-[38ch] font-body text-[1.0625rem] leading-[1.55] text-[#3D1529] dark:text-[#F4DDBB] ${className}`}
    >
      {children}
    </p>
  );
}

/**
 * Scroll reveal. Only used where an object's arrival genuinely reads as it
 * being assembled. Transform and opacity only.
 */
export function Arrive({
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
      initial={reduced ? false : { opacity: 0, y: 20 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, amount: 0.12 }}
      transition={{ duration: reduced ? 0 : 0.7, delay: reduced ? 0 : delay, ease: [0.16, 1, 0.3, 1] }}
      className={className}
    >
      {children}
    </motion.div>
  );
}