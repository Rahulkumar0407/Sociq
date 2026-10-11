"use client";

import { useEffect, useRef, useState } from "react";
import { motion, useInView, type Variants } from "motion/react";
import {
  Bell,
  Clock3,
  Heart,
  Image as ImageIcon,
  PenLine,
} from "lucide-react";
import { useStableReducedMotion } from "@/app/components/landing/product";

interface NotificationCenterProps {
  cardTitle?: string;
  cardDescription?: string;
  notificationTitle?: string;
  notificationDescription?: string;
  notificationTime?: string;
  className?: string;
}

/**
 * NotificationCenter — faithful ForgeUI phone mockup, SOCIQ-skinned.
 * A lock-screen phone: clock, status dot, and one approval banner that
 * drops down on hover/tap (also toggles on click for touch + keyboard).
 * Below the phone, the card title/description carry the SOCIQ promise:
 * notified BEFORE anything can post.
 */
export default function NotificationCenter({
  cardTitle = "Approval first — always",
  cardDescription = "SOCIQ prepares each post, then notifies you. Nothing reaches LinkedIn, X or Instagram without your review.",
  notificationTitle = "SOCIQ",
  notificationDescription = "LinkedIn draft is ready for approval",
  notificationTime = "now",
  className = "",
}: NotificationCenterProps) {
  const reduced = useStableReducedMotion();
  const [open, setOpen] = useState(false);
  const [played, setPlayed] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const inView = useInView(rootRef, { once: true, amount: 0.3 });

  // First-run courtesy: drop the banner once when scrolled into view.
  // Afterwards the visitor owns it (hover / tap / keyboard).
  useEffect(() => {
    if (inView && !played) {
      setPlayed(true);
      setOpen(true);
    }
  }, [inView, played]);

  const state = reduced || open ? "open" : "close";

  const parent: Variants = {
    open: { transition: { staggerChildren: 0.08, delayChildren: 0.15 } },
    close: { transition: { staggerChildren: 0.075, delayChildren: 0.15 } },
  };
  const phone: Variants = {
    open: { y: -18, transition: { duration: 0.3, ease: "easeInOut" } },
    close: { y: 0, transition: { duration: 0.2, ease: "easeInOut" } },
  };
  const banner: Variants = {
    open: {
      y: 48,
      scale: 1,
      filter: "blur(0px)",
      transition: { duration: 0.3, ease: "easeInOut", delay: reduced ? 0 : 0.1 },
    },
    close: {
      y: -72,
      scale: 0.75,
      filter: "blur(10px)",
      transition: { duration: 0.3, ease: "easeInOut" },
    },
  };
  const dot: Variants = {
    open: { backgroundColor: "#F4664D", transition: { duration: 0.1 } },
    close: { backgroundColor: "#B08B9E", transition: { duration: 0.1 } },
  };

  const apps: { icon?: typeof Bell; label: string }[] = [
    { label: "in" },
    { label: "X" },
    { label: "ig" },
    { icon: Bell, label: "Alerts" },
    { icon: PenLine, label: "Drafts" },
    { icon: Clock3, label: "Schedule" },
    { icon: Heart, label: "Voice" },
    { icon: ImageIcon, label: "Media" },
  ];

  return (
    <motion.div
      ref={rootRef}
      role="button"
      tabIndex={0}
      aria-expanded={open}
      aria-label={`${cardTitle}. Activate to preview the approval notification.`}
      onClick={() => setOpen((v) => !v)}
      onMouseEnter={() => setOpen(true)}
      onMouseLeave={() => setOpen(false)}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          setOpen((v) => !v);
        }
      }}
      initial="close"
      animate={state}
      variants={parent}
      className={`relative mx-auto w-full max-w-[350px] rounded-[12px] bg-[#FFFDF7] p-6 text-left shadow-[0_1px_2px_rgba(43,15,32,0.06)] ring-1 ring-[#8A2E5E]/15 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#F4664D]/30 ${className}`}
    >
      <motion.div
        variants={phone}
        className="relative mx-auto w-[264px] rounded-[44px] bg-[#E4D9C8] p-1.5"
      >
        <div className="relative h-[258px] overflow-hidden rounded-[38px] bg-[#FBF6EA]">
          <div className="absolute left-8 top-3.5 font-mono-tech text-[9px] text-[#966981]">
            12:42
          </div>
          <motion.div
            variants={dot}
            aria-hidden="true"
            className="absolute left-28 top-2 flex h-6 w-6 items-center justify-center rounded-full"
          >
            <span className="h-1.5 w-1.5 rounded-full bg-[#FFF6DE]" />
          </motion.div>
          <motion.div
            variants={banner}
            role="status"
            className="absolute left-3.5 top-0 z-10 flex w-[236px] items-center gap-2.5 rounded-[8px] border border-[#8A2E5E]/20 bg-[#FFFDF7]/90 p-2 shadow-[0_12px_30px_-18px_rgba(43,15,32,0.5)] backdrop-blur-md"
          >
            <span
              aria-hidden="true"
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[8px] bg-[#0077B5] font-mono-tech text-[11px] font-bold text-white"
            >
              in
            </span>
            <span className="min-w-0 flex-1">
              <span className="flex items-baseline justify-between gap-2">
                <span className="truncate text-[12px] font-bold text-[#2B0F20]">
                  {notificationTitle}
                </span>
                <span className="shrink-0 font-mono-tech text-[9px] text-[#966981]">
                  {notificationTime}
                </span>
              </span>
              <span className="block truncate text-[10px] text-[#6E3855]">
                {notificationDescription}
              </span>
            </span>
          </motion.div>
          <div aria-hidden="true" className="absolute top-[120px] grid w-full grid-cols-4 gap-3 px-4">
            {apps.map((app) => (
              <span
                key={app.label}
                className="flex h-10 items-center justify-center rounded-[10px] border border-[#8A2E5E]/12 bg-gradient-to-br from-[#F9EED4] to-[#FFFDF7] text-[#8A2E5E]"
              >
                {app.icon ? (
                  <app.icon className="h-4 w-4" />
                ) : (
                  <span className="font-mono-tech text-[11px] font-bold">{app.label}</span>
                )}
              </span>
            ))}
          </div>
        </div>
      </motion.div>

      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-6 bottom-24 top-auto h-[90px] rounded-b-[12px] bg-gradient-to-t from-[#FFFDF7] to-transparent"
      />
      <div className="relative mt-2">
        <h3 className="text-sm font-bold text-[#2B0F20]">{cardTitle}</h3>
        <p className="mt-1 text-[12px] leading-[1.55] text-[#6E3855]">{cardDescription}</p>
      </div>
    </motion.div>
  );
}
