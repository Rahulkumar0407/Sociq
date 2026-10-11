"use client";

import { useEffect, useRef, useState } from "react";
import { useInView } from "motion/react";

/**
 * CountUp — animated number increment for telemetry figures. Ease-out over a
 * short duration, triggered once on entry. Reduced motion (or SSR first
 * paint) shows the final value with no animation.
 */
export default function CountUp({
  to,
  duration = 1.1,
  className = "",
}: {
  to: number;
  duration?: number;
  className?: string;
}) {
  const ref = useRef<HTMLSpanElement>(null);
  const inView = useInView(ref, { once: true, margin: "-40px" });
  const [value, setValue] = useState(0);

  useEffect(() => {
    if (!inView) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setValue(to);
      return;
    }
    let raf = 0;
    const start = performance.now();
    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / (duration * 1000));
      const eased = 1 - Math.pow(2, -10 * t);
      setValue(Math.round((t === 1 ? 1 : eased) * to));
      if (t < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [inView, to, duration]);

  return (
    <span ref={ref} className={`tabular-nums ${className}`}>
      {value.toLocaleString()}
    </span>
  );
}
