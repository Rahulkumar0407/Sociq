"use client";

import { useEffect, useRef, useState } from "react";
import { motion, useInView } from "motion/react";
import { Check } from "lucide-react";
import { useStableReducedMotion } from "@/app/components/landing/product";

interface AnimatedFormProps {
  name?: string;
}

/**
 * AnimatedForm — faithful ForgeUI animated setup card, SOCIQ-skinned.
 * The account form types itself: name letters stagger in with a drawing
 * checkmark ring, channel row follows, social strip fades up. Plays once
 * when scrolled into view (never a blank loop timer); tap replays.
 * Reduced motion renders the finished state.
 */
export default function AnimatedForm({ name = "Alex Morgan" }: AnimatedFormProps) {
  const reduced = useStableReducedMotion();
  const [started, setStarted] = useState(false);
  const [key, setKey] = useState(0);
  const ref = useRef<HTMLDivElement>(null);
  const inView = useInView(ref, { amount: 0.5 });

  useEffect(() => {
    if (inView && !started) setStarted(true);
  }, [inView, started]);

  const play = reduced || started;

  return (
    <div
      ref={ref}
      role="button"
      tabIndex={0}
      title={started ? "Replay setup" : "Watch setup"}
      aria-label={started ? "Replay the setup animation" : "Setup animation"}
      onClick={() => started && setKey((k) => k + 1)}
      onKeyDown={(e) => {
        if (started && (e.key === "Enter" || e.key === " ")) {
          e.preventDefault();
          setKey((k) => k + 1);
        }
      }}
      className="cursor-pointer focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#F4664D]/30 rounded-[14px]"
    >
      <AnimatedFormCard key={key} name={name} play={play} instant={reduced} />
    </div>
  );
}

function AnimatedFormCard({
  name,
  play,
  instant,
}: {
  name: string;
  play: boolean;
  instant: boolean;
}) {
  const channels = "in · X · ig";
  const nameDuration = Math.ceil(name.length / 5);
  const channelsDuration = 2;
  const nameStagger = nameDuration / name.length;
  const channelsStagger = channelsDuration / channels.length;
  const anim = (delay: number) => ({
    initial: { opacity: 0 },
    animate: play ? { opacity: 1 } : { opacity: 0 },
    transition: { duration: instant ? 0 : 0.1, delay: instant ? 0 : delay },
  });

  return (
    <div className="relative mx-auto w-full max-w-[340px]">
      <div className="w-full rounded-[14px] border border-[#8A2E5E]/18 bg-[#FFFDF7] p-1.5 shadow-[0_28px_70px_-44px_rgba(67,33,50,0.6)] dark:border-white/12 dark:bg-[#140B12] dark:shadow-[0_28px_70px_-44px_rgba(0,0,0,0.8)]">
        <div className="rounded-[9px] bg-white shadow-[inset_0_0_0_1px_rgba(43,15,32,0.08)] dark:bg-white/[0.03] dark:shadow-[inset_0_0_0_1px_rgba(255,255,255,0.08)]">
          <div className="border-b border-[rgba(43,15,32,0.08)] px-3 pb-2 pt-3 text-[13px] font-bold tracking-wide text-[#8A2E5E] dark:border-white/10 dark:text-[#FFC24B]">
            Your first minute
          </div>
          <div className="flex flex-col gap-2 p-2">
            <div className="flex items-center justify-between gap-4 rounded-[7px] bg-[#FFFDF7] p-2 shadow-[inset_0_0_0_1px_rgba(43,15,32,0.1)] dark:bg-white/[0.07] dark:shadow-[inset_0_0_0_1px_rgba(255,255,255,0.1)]">
              <span className="text-[12px] font-semibold text-[#2B0F20] dark:text-[#FFF6DE]">
                {name.split("").map((ch, i) => (
                  <motion.span key={`n-${i}`} className="inline-block" {...anim(i * nameStagger)}>
                    {ch === " " ? " " : ch}
                  </motion.span>
                ))}
              </span>
              <CheckRing delay={nameDuration + 0.2} duration={nameDuration * 2 + 1} play={play} instant={instant} />
            </div>
            <div className="flex items-center justify-between gap-4 rounded-[7px] bg-[#FFFDF7] p-2 shadow-[inset_0_0_0_1px_rgba(43,15,32,0.1)] dark:bg-white/[0.07] dark:shadow-[inset_0_0_0_1px_rgba(255,255,255,0.1)]">
              <span className="font-mono-tech pt-0.5 text-[12px] text-[#6E3855] dark:text-[#F4DDBB]">
                {channels.split("").map((ch, i) => (
                  <motion.span
                    key={`c-${i}`}
                    className="inline-block"
                    {...anim(nameDuration + 0.5 + i * channelsStagger)}
                  >
                    {ch === " " ? " " : ch}
                  </motion.span>
                ))}
              </span>
              <CheckRing
                delay={nameDuration + channelsDuration + 0.7}
                duration={5}
                play={play}
                instant={instant}
              />
            </div>
            <div
              aria-hidden="true"
              className="h-[33px] w-full rounded-[7px] bg-[#FFFDF7] opacity-45 shadow-[inset_0_0_0_1px_rgba(43,15,32,0.1)] dark:bg-white/[0.04]"
            />
          </div>
        </div>
      </div>
      <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 bottom-0 h-10 bg-gradient-to-t from-[#FFF6DE] to-transparent dark:from-[#0B0D12]" />
      <div className="flex items-center justify-around px-6 pt-1">
        {["in", "X", "ig", "✓"].map((label, i) => (
          <motion.span
            key={label}
            className="flex h-[34px] w-[34px] items-center justify-center rounded-full border border-[#8A2E5E]/15 bg-gradient-to-b from-[#F9EED4] to-[#FFFDF7] font-mono-tech text-[10px] font-bold text-[#8A2E5E] dark:border-white/15 dark:from-white/10 dark:to-white/[0.04] dark:text-[#F4DDBB]"
            initial={{ opacity: 0, y: 6 }}
            animate={play ? { opacity: 1, y: 0 } : { opacity: 0, y: 6 }}
            transition={{
              duration: instant ? 0 : 0.4,
              delay: instant ? 0 : nameDuration + channelsDuration + 0.9 + i * 0.06,
            }}
          >
            {label}
          </motion.span>
        ))}
      </div>
    </div>
  );
}

function CheckRing({
  delay,
  duration,
  play,
  instant,
}: {
  delay: number;
  duration: number;
  play: boolean;
  instant: boolean;
}) {
  const C = 2 * Math.PI * 7;
  const d = instant ? 0 : delay;
  const dur = instant ? 0 : duration;
  return (
    <span className="relative inline-flex h-5 w-5 shrink-0" aria-hidden="true">
      <svg width="20" height="20" viewBox="0 0 20 20" className="-rotate-90">
        <motion.circle
          cx="10"
          cy="10"
          r="7"
          stroke="#10B981"
          strokeWidth="2"
          fill="transparent"
          strokeDasharray={C}
          initial={{ strokeDashoffset: C }}
          animate={{ strokeDashoffset: play ? 0 : C }}
          transition={{ duration: Math.max(dur, 0.01), delay: d, ease: "easeInOut" }}
        />
        <motion.circle
          cx="10"
          cy="10"
          r="7"
          fill="#10B981"
          initial={{ opacity: 0 }}
          animate={{ opacity: play ? 1 : 0 }}
          transition={{ duration: 0.2, delay: d }}
        />
      </svg>
      <motion.span
        className="absolute inset-0 flex items-center justify-center text-white"
        initial={{ opacity: 0, scale: 0 }}
        animate={play ? { opacity: 1, scale: 1 } : { opacity: 0, scale: 0 }}
        transition={{ duration: 0.2, delay: d }}
      >
        <Check className="h-2.5 w-2.5" strokeWidth={4} />
      </motion.span>
    </span>
  );
}
