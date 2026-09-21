"use client";

import React from "react";
import Link from "next/link";
import { ArrowRight, Check } from "lucide-react";
import { motion, HTMLMotionProps, useReducedMotion } from "motion/react";
import { useId } from "react";

/* ─── Standard Motion Tiers ────────────────────────────────────────── */
export const MOTION_TIERS = {
  fast: { duration: 0.22, ease: [0.16, 1, 0.3, 1] },
  medium: { duration: 0.55, ease: [0.16, 1, 0.3, 1] },
  slow: { duration: 0.95, ease: [0.16, 1, 0.3, 1] },
} as const;

/* ─── 1. SociqButton ───────────────────────────────────────────────── */
interface SociqButtonProps {
  children: React.ReactNode;
  href?: string;
  onClick?: () => void;
  variant?: "primary" | "secondary" | "ghost";
  size?: "sm" | "md" | "lg";
  className?: string;
  icon?: boolean;
}

export function SociqButton({
  children,
  href,
  onClick,
  variant = "primary",
  size = "md",
  className = "",
  icon = true,
}: SociqButtonProps) {
  const sizeClasses = {
    sm: "px-5 py-2.5 text-xs",
    md: "px-7 py-3.5 text-sm",
    lg: "px-9 py-4 text-base",
  }[size];

  const variantClasses = {
    primary:
      "bg-gradient-to-r from-[#FFC24B] to-[#F4664D] dark:from-white dark:to-white text-[#2B0F20] dark:text-[#0B0D12] hover:opacity-95 shadow-[inset_0_1px_1px_rgba(255,255,255,0.55),0_6px_18px_rgba(244,102,77,0.22)] hover:scale-[1.01] active:scale-[0.98] border border-[#FFC24B]/30",
    secondary:
      "bg-[#FFFDF7]/65 dark:bg-white/5 hover:bg-[#FFFDF7]/85 dark:hover:bg-white/10 text-[#2B0F20] dark:text-white border border-[#8A2E5E]/12 dark:border-white/10 backdrop-blur-md shadow-[inset_0_1px_1px_rgba(255,255,255,0.7),0_4px_12px_rgba(138,46,94,0.04)] hover:scale-[1.01] active:scale-[0.98]",
    ghost:
      "bg-transparent hover:bg-black/5 dark:hover:bg-white/5 text-[#2B0F20] dark:text-white",
  }[variant];

  const baseClasses = `inline-flex items-center justify-center gap-2 rounded-full font-body font-semibold tracking-wide transition-all duration-200 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#FFC24B]/30 cursor-pointer ${sizeClasses} ${variantClasses} ${className}`;

  if (href) {
    return (
      <Link href={href} className={baseClasses} onClick={onClick}>
        <span>{children}</span>
        {icon && variant === "primary" && <ArrowRight className="w-4 h-4" />}
      </Link>
    );
  }

  return (
    <button onClick={onClick} className={baseClasses}>
      <span>{children}</span>
      {icon && variant === "primary" && <ArrowRight className="w-4 h-4" />}
    </button>
  );
}

/* ─── 2. SociqEyebrow ──────────────────────────────────────────────── */
interface SociqEyebrowProps {
  children: React.ReactNode;
  className?: string;
}

export function SociqEyebrow({ children, className = "" }: SociqEyebrowProps) {
  return (
    <div
      className={`inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-[#8A2E5E]/10 dark:bg-[#FFC24B]/15 text-[#8A2E5E] dark:text-[#FFC24B] border border-[#8A2E5E]/20 dark:border-[#FFC24B]/30 text-xs font-body font-bold tracking-widest uppercase mb-4 ${className}`}
    >
      <span>{children}</span>
    </div>
  );
}

/* ─── 3. SociqDisplayHeading ───────────────────────────────────────── */
interface SociqDisplayHeadingProps {
  primary: React.ReactNode;
  secondary?: React.ReactNode;
  as?: "h1" | "h2" | "h3";
  className?: string;
  size?: "hero" | "section" | "sub";
}

export function SociqDisplayHeading({
  primary,
  secondary,
  as: Tag = "h2",
  className = "",
  size = "section",
}: SociqDisplayHeadingProps) {
  const sizeClasses = {
    hero: "text-4xl sm:text-5xl md:text-6xl leading-[1.12]",
    section: "text-3xl sm:text-5xl lg:text-6xl leading-[1.12]",
    sub: "text-xl sm:text-3xl leading-[1.2]",
  }[size];

  return (
    <Tag
      className={`font-display tracking-tight font-semibold text-[#2B0F20] dark:text-white ${sizeClasses} ${className}`}
    >
      <span>{primary} </span>
      {secondary && (
        <span className="text-[#8A2E5E] dark:text-[#FFC24B] font-bold block sm:inline">
          {secondary}
        </span>
      )}
    </Tag>
  );
}

/* ─── 4. SociqFlowLine ─────────────────────────────────────────────── */
interface SociqFlowLineProps {
  direction?: "vertical" | "curved";
  height?: number;
  className?: string;
  pulse?: boolean;
}

export function SociqFlowLine({
  direction = "vertical",
  height = 80,
  className = "",
  pulse = true,
}: SociqFlowLineProps) {
  if (direction === "curved") {
    return (
      <div className={`relative w-16 pointer-events-none ${className}`} style={{ height }}>
        <svg
          className="w-full h-full overflow-visible"
          viewBox="0 0 60 100"
          fill="none"
          preserveAspectRatio="none"
        >
          <path
            d="M30,0 C45,30 15,70 30,100"
            stroke="url(#sociq-flow-grad)"
            strokeWidth="1.5"
            strokeDasharray="4 4"
            className="opacity-40"
          />
          <defs>
            <linearGradient id="sociq-flow-grad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#FFC24B" />
              <stop offset="50%" stopColor="#F4664D" />
              <stop offset="100%" stopColor="#8A2E5E" />
            </linearGradient>
          </defs>
          {pulse && (
            <motion.circle
              r="3.5"
              fill="#FFC24B"
              filter="drop-shadow(0 0 5px #F4664D)"
              animate={{ cy: [5, 95] }}
              transition={{ repeat: Infinity, duration: 2.2, ease: "easeInOut" }}
              cx="30"
            />
          )}
        </svg>
      </div>
    );
  }

  return (
    <div
      className={`w-px bg-gradient-to-b from-[#8A2E5E]/25 via-[#F4664D]/30 to-transparent dark:from-white/25 dark:via-white/10 dark:to-transparent relative overflow-hidden ${className}`}
      style={{ height }}
    >
      {pulse && (
        <motion.div
          animate={{ y: ["-100%", "100%"] }}
          transition={{ repeat: Infinity, duration: 2.4, ease: "easeInOut" }}
          className="w-full h-1/2 bg-[#F4664D]"
        />
      )}
    </div>
  );
}

/* ─── 4b. SociqFlowPath ────────────────────────────────────────────────
   Signature scene connector: a single S-curve drawn from the logo's ribbon
   geometry. The path draws itself on scroll while a pulse travels it —
   a visual thread stitching the product story together. */
interface SociqFlowPathProps {
  height?: number;
  flip?: boolean;
  className?: string;
}

export function SociqFlowPath({ height = 140, flip = false, className = "" }: SociqFlowPathProps) {
  const reduce = useReducedMotion();
  const uid = useId();
  const gradId = `sociq-flowpath-${uid.replace(/:/g, "")}`;
  const d = flip
    ? "M90,4 C90,44 30,52 30,84 C30,112 62,116 62,136"
    : "M30,4 C30,44 90,52 90,84 C90,112 58,116 58,136";
  return (
    <div className={`w-full flex justify-center ${className}`} aria-hidden="true">
      <svg
        width="120"
        height={height}
        viewBox="0 0 120 140"
        fill="none"
        preserveAspectRatio="xMidYMid meet"
        className="overflow-visible"
      >
        <defs>
          <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#FFC24B" />
            <stop offset="55%" stopColor="#F4664D" />
            <stop offset="100%" stopColor="#8A2E5E" stopOpacity="0.25" />
          </linearGradient>
        </defs>
        <motion.path
          d={d}
          stroke={`url(#${gradId})`}
          strokeWidth="2.5"
          strokeLinecap="round"
          initial={reduce ? false : { pathLength: 0 }}
          whileInView={{ pathLength: 1 }}
          viewport={{ once: true, amount: 0.15 }}
          transition={{ duration: 1.6, ease: [0.16, 1, 0.3, 1] }}
        />
        {/* Traveling pulse — always rendered so SSR and client match;
            hidden (not unmounted) under prefers-reduced-motion. */}
        <circle r="4" fill="#F4664D" className="motion-reduce:hidden">
          <animateMotion dur="5s" repeatCount="indefinite" path={d} />
        </circle>
      </svg>
    </div>
  );
}

/* ─── 5. SociqPlatformMark ─────────────────────────────────────────── */
interface SociqPlatformMarkProps {
  platform: "linkedin" | "instagram" | "x";
  active?: boolean;
  className?: string;
  size?: "sm" | "md";
}

export function SociqPlatformMark({
  platform,
  active = false,
  className = "",
  size = "md",
}: SociqPlatformMarkProps) {
  const configs = {
    linkedin: { label: "LinkedIn", letter: "in", color: "#0A66C2" },
    instagram: { label: "Instagram", letter: "ig", color: "#E1306C" },
    x: { label: "X", letter: "×", color: "#0F1115" },
  }[platform];

  return (
    <div
      className={`flex items-center gap-2 px-3.5 py-1.5 rounded-full font-body text-xs font-semibold transition-all duration-300 ${
        active
          ? "bg-[#FFFDF7] dark:bg-white/15 text-[#2B0F20] dark:text-white shadow-2xs border border-[#8A2E5E]/25 dark:border-white/25 scale-[1.02]"
          : "bg-transparent text-[#8A2E5E]/70 dark:text-slate-400 border border-[#8A2E5E]/10 dark:border-white/10"
      } ${className}`}
    >
      <span
        className="w-5 h-5 rounded-md text-white font-display font-bold text-[11px] flex items-center justify-center flex-shrink-0"
        style={{ backgroundColor: configs.color }}
      >
        {configs.letter}
      </span>
      <span>{configs.label}</span>
    </div>
  );
}

/* ─── 6. SociqPersona ──────────────────────────────────────────────── */
interface SociqPersonaProps {
  name?: string;
  voice?: string;
  topics?: string;
  variant?: "floating" | "chip";
  className?: string;
}

export function SociqPersona({
  name = "Rahul Kumar",
  voice = "Curious · Clear · Direct",
  topics = "AI · Technology · Startups",
  variant = "floating",
  className = "",
}: SociqPersonaProps) {
  if (variant === "chip") {
    return (
      <div
        className={`inline-flex items-center gap-3 px-3.5 py-1.5 rounded-full bg-[#FFF6DE]/90 dark:bg-white/5 border border-[#8A2E5E]/15 dark:border-white/10 backdrop-blur-md ${className}`}
      >
        <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
        <span className="text-xs font-body font-bold text-[#2B0F20] dark:text-white">
          {name}
        </span>
        <span className="text-[11px] font-body text-[#8A2E5E] dark:text-[#FFC24B] font-medium">
          {voice}
        </span>
      </div>
    );
  }

  // Digital Identity Object: Floating in space, typography + subtle line work + logo geometry
  return (
    <div
      className={`relative flex flex-col items-center text-center p-6 transition-all duration-300 ${className}`}
    >
      {/* Subtle Hairline Frame & Background Glow */}
      <div className="absolute inset-0 rounded-3xl bg-gradient-to-b from-[#FFFDF7]/70 to-[#FFF6DE]/40 dark:from-white/5 dark:to-white/[0.01] border border-[#8A2E5E]/10 dark:border-white/8 backdrop-blur-md -z-10" />

      {/* Top Status & Brand Identifier */}
      <div className="flex items-center justify-between w-full pb-4 mb-4 border-b border-[#8A2E5E]/10 dark:border-white/8 text-[11px] font-body">
        <span className="font-bold tracking-widest text-[#8A2E5E] dark:text-[#FFC24B] uppercase">
          SOCIQ &bull; IDENTITY
        </span>
        <span className="flex items-center gap-1.5 text-emerald-600 dark:text-emerald-400 font-semibold">
          <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
          Autonomous
        </span>
      </div>

      {/* Identity Geometric Mark */}
      <div className="relative mb-3">
        <div className="w-14 h-14 rounded-2xl bg-gradient-to-br from-[#FFC24B] via-[#F4664D] to-[#8A2E5E] text-white flex items-center justify-center font-display font-bold text-lg shadow-sm">
          RK
        </div>
        <div className="absolute -inset-1 rounded-2xl border border-[#FFC24B]/30 pointer-events-none" />
      </div>

      {/* Persona Name & Voice */}
      <h3 className="font-display text-lg font-bold text-[#2B0F20] dark:text-white leading-tight">
        {name}
      </h3>
      <span className="text-xs font-body font-semibold text-[#8A2E5E] dark:text-[#FFC24B] mt-1">
        {voice}
      </span>

      {/* Topics / Focus Areas */}
      <div className="mt-4 pt-3 border-t border-[#8A2E5E]/10 dark:border-white/8 flex items-center gap-2 text-[11px] font-body text-[#522541] dark:text-slate-300">
        <span>{topics}</span>
      </div>
    </div>
  );
}

/* ─── 7. SociqPostPreview ──────────────────────────────────────────── */
interface SociqPostPreviewProps {
  text: string;
  authorVoice?: string;
  className?: string;
}

export function SociqPostPreview({
  text,
  authorVoice = "Written in Your Voice",
  className = "",
}: SociqPostPreviewProps) {
  return (
    <div
      className={`p-6 rounded-2xl bg-[#FFFDF7]/95 dark:bg-white/8 border border-[#8A2E5E]/20 dark:border-white/15 shadow-sm text-left ${className}`}
    >
      <div className="flex items-center justify-between pb-3 mb-3 border-b border-[#8A2E5E]/10 dark:border-white/8 text-xs font-body">
        <span className="font-bold text-[var(--land-soft)] text-[10px] flex items-center gap-1.5">
          <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
          <span>{authorVoice}</span>
        </span>
        <span className="text-emerald-600 dark:text-emerald-400 font-bold text-[10px]">
          Ready to Publish
        </span>
      </div>
      <p className="font-body text-sm sm:text-base text-[var(--land-ink)] leading-relaxed whitespace-pre-line font-normal">
        {text}
      </p>
    </div>
  );
}

/* ─── 8. SociqReveal ───────────────────────────────────────────────── */
interface SociqRevealProps extends HTMLMotionProps<"div"> {
  children: React.ReactNode;
  delay?: number;
  className?: string;
}

export function SociqReveal({
  children,
  delay = 0,
  className = "",
  ...props
}: SociqRevealProps) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 14 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, margin: "-40px" }}
      transition={{ ...MOTION_TIERS.medium, delay }}
      className={className}
      {...props}
    >
      {children}
    </motion.div>
  );
}
