"use client";

import { motion } from "motion/react";
import { useCallback, useEffect, useState, type RefObject } from "react";
import { useStableReducedMotion } from "@/app/components/landing/product";

interface SociqBeamProps {
  containerRef: RefObject<HTMLDivElement | null>;
  fromRef: RefObject<HTMLDivElement | null>;
  toRef: RefObject<HTMLDivElement | null>;
  /** Vertical bow of the curve in px. Positive lifts the middle upward. */
  curvature?: number;
  duration?: number;
  delay?: number;
  /** Non-active paths fade so the eye follows the live one. */
  dimmed?: boolean;
}

/**
 * SociqBeam — energy traveling along a curve between two nodes, adapted
 * from Magic UI's Animated Beam pattern and restyled for SOCIQ: plum base
 * path, amber traveling pulse, 12px mono world.
 *
 * Recomputes its path on resize via ResizeObserver. Under reduced motion
 * the pulse parks and only the faint static path remains.
 */
export default function SociqBeam({
  containerRef,
  fromRef,
  toRef,
  curvature = 0,
  duration = 2.2,
  delay = 0,
  dimmed = false,
}: SociqBeamProps) {
  const reduced = useStableReducedMotion();
  const [pathD, setPathD] = useState("");
  const [size, setSize] = useState({ w: 0, h: 0 });

  const update = useCallback(() => {
    const c = containerRef.current;
    const f = fromRef.current;
    const t = toRef.current;
    if (!c || !f || !t) return;
    const cr = c.getBoundingClientRect();
    const fr = f.getBoundingClientRect();
    const tr = t.getBoundingClientRect();
    if (cr.width === 0 || cr.height === 0) return;
    const sx = fr.left - cr.left + fr.width / 2;
    const sy = fr.top - cr.top + fr.height / 2;
    const ex = tr.left - cr.left + tr.width / 2;
    const ey = tr.top - cr.top + tr.height / 2;
    const mx = (sx + ex) / 2;
    const my = (sy + ey) / 2 - curvature;
    setPathD(`M ${sx},${sy} Q ${mx},${my} ${ex},${ey}`);
    setSize({ w: cr.width, h: cr.height });
  }, [containerRef, fromRef, toRef, curvature]);

  useEffect(() => {
    update();
    const ro = new ResizeObserver(update);
    if (containerRef.current) ro.observe(containerRef.current);
    window.addEventListener("resize", update);
    // Layout settles after fonts/paint; re-measure once shortly after mount.
    const timer = window.setTimeout(update, 400);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("resize", update);
      ro.disconnect();
    };
  }, [update, containerRef]);

  if (!pathD) return null;

  return (
    <svg
      aria-hidden="true"
      className="pointer-events-none absolute left-0 top-0 overflow-visible"
      width={size.w}
      height={size.h}
      viewBox={`0 0 ${size.w} ${size.h}`}
    >
      <path
        d={pathD}
        fill="none"
        stroke="rgba(138,46,94,0.22)"
        strokeWidth={1.5}
        className="dark:stroke-white/15"
      />
      <motion.path
        d={pathD}
        fill="none"
        stroke="#FFC24B"
        strokeWidth={2}
        strokeLinecap="round"
        strokeDasharray="3 9"
        opacity={dimmed ? 0.22 : 0.95}
        initial={false}
        animate={reduced ? { strokeDashoffset: 0 } : { strokeDashoffset: [0, -48] }}
        transition={
          reduced
            ? { duration: 0 }
            : { duration, delay, ease: "linear", repeat: Infinity }
        }
      />
    </svg>
  );
}
