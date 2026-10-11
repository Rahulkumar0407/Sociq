"use client";

import { useEffect, useRef } from "react";
import { useScroll, useVelocity } from "motion/react";

const ITEMS = [
  "Finds what matters",
  "Writes like you",
  "One idea, everywhere",
  "You stay in control",
  "It remembers",
  "Never wonder what to post",
] as const;

/**
 * TelemetryMarquee — the product story as a high-contrast tracer ribbon
 * that breathes with scroll velocity (Magic UI Scroll Velocity pattern,
 * SOCIQ-paced): a calm base drift that surges as you scroll and settles
 * back when you stop. rAF-driven transform, hover pauses, reduced motion
 * renders a static readable row with no loop at all.
 */
export default function TelemetryMarquee() {
  const outerRef = useRef<HTMLDivElement>(null);
  const trackRef = useRef<HTMLDivElement>(null);
  const { scrollY } = useScroll();
  const velocity = useVelocity(scrollY);
  const velRef = useRef(0);

  useEffect(() => velocity.on("change", (v) => (velRef.current = v)), [velocity]);

  useEffect(() => {
    const track = trackRef.current;
    const outer = outerRef.current;
    if (!track || !outer) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    let x = 0;
    let raf = 0;
    let last = performance.now();
    let hovering = false;
    const onEnter = () => (hovering = true);
    const onLeave = () => (hovering = false);
    outer.addEventListener("mouseenter", onEnter);
    outer.addEventListener("mouseleave", onLeave);

    const loop = (now: number) => {
      raf = requestAnimationFrame(loop);
      if (document.hidden) {
        last = now;
        return;
      }
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      const half = track.scrollWidth / 2;
      if (half <= 0) return;
      if (!hovering) {
        const boost = Math.min(Math.abs(velRef.current) * 0.02, 4.5);
        x -= (34 + 34 * boost) * dt;
        if (x <= -half) x += half;
        track.style.transform = `translate3d(${x.toFixed(1)}px,0,0)`;
      }
    };
    raf = requestAnimationFrame(loop);

    return () => {
      cancelAnimationFrame(raf);
      outer.removeEventListener("mouseenter", onEnter);
      outer.removeEventListener("mouseleave", onLeave);
    };
  }, []);

  return (
    <div
      ref={outerRef}
      aria-label="What SOCIQ does"
      className="relative overflow-hidden border-y border-[#2B0F20] bg-[#2B0F20] py-4 dark:border-white/10 dark:bg-[#140B12]"
    >
      <div ref={trackRef} className="flex w-max items-center will-change-transform">
        {[0, 1].map((copy) => (
          <div
            key={copy}
            aria-hidden={copy === 1}
            className="flex items-center gap-10 pr-10"
          >
            {ITEMS.map((item) => (
              <span key={`${copy}-${item}`} className="flex items-center gap-10">
                <span className="whitespace-nowrap font-mono-tech text-[12px] font-bold uppercase tracking-[0.18em] text-[#FFF6DE]">
                  {item}
                </span>
                <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-[#FFC24B]" />
              </span>
            ))}
          </div>
        ))}
      </div>
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-[linear-gradient(90deg,#2B0F20_0%,transparent_12%,transparent_88%,#2B0F20_100%)] dark:bg-[linear-gradient(90deg,#140B12_0%,transparent_12%,transparent_88%,#140B12_100%)]"
      />
    </div>
  );
}
