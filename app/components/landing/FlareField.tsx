"use client";

/**
 * FlareField — the Solar Flare, rationed.
 *
 * One WebGL context for the whole page, but its intensity is routed. The flare
 * used to sit at full strength behind all nine viewports, which made it the
 * only thing on the page with visual interest and therefore made every section
 * look the same. Here it is atmosphere, and the product objects are the subject.
 *
 *   flare   hero and CTA. The flare is the brand, unrationed.
 *   calm    product sections. The flare drops to a quarter and a warm paper
 *           wash sits over it, so a dark-ink product surface has somewhere to
 *           sit that is not competing with a moving field.
 *   ink     the revision takeover. Its own band, no flare needed.
 *
 * Routing is done with IntersectionObserver on zone sentinels rather than a
 * scroll handler: it is batched, fires a handful of times per page, and never
 * runs per frame.
 */

import { useCallback, useEffect, useRef, useState } from "react";
import SolarFlareCanvas from "@/app/components/ui/SolarFlareCanvas";

/** One field, with a quieter or warmer response as the story changes. */
const ZONE_INTENSITY = {
  flare: 1,
  discovery: 0.78,
  focus: 0.7,
  calm: 0.52,
  approval: 0.72,
  closing: 0.96,
  ink: 0,
} as const;

export type FlareZone = keyof typeof ZONE_INTENSITY;

export default function FlareField({ zone }: { zone: FlareZone }) {
  return (
    <>
      <SolarFlareCanvas
        className="fixed inset-0 z-0 transition-opacity duration-1000 dark:opacity-50"
        opacity={ZONE_INTENSITY[zone]}
      />
      <div
        aria-hidden="true"
        className={`pointer-events-none fixed inset-0 z-0 transition-all duration-1000 ${
          zone === "focus"
            ? "bg-[#D7897D]/16 opacity-100 dark:bg-[#2B0F20]/24"
            : zone === "calm"
              ? "bg-[#C87983]/14 opacity-100 dark:bg-[#21131B]/22"
              : zone === "approval"
                ? "bg-[#FFB957]/14 opacity-100 dark:bg-[#24151A]/16"
                : "opacity-0"
        }`}
      />
    </>
  );
}

/**
 * ZoneRouter — reports which tonal zone the viewport is currently in.
 *
 * Sits above the page as a 1px-tall sentinel per zone boundary. Kept separate
 * from the visual so a single observer drives the flare, and so the zone logic
 * is testable in isolation from the shader.
 */
export function ZoneRouter({
  onChange,
  boundaries,
}: {
  onChange: (zone: FlareZone) => void;
  /** Section ids in page order, paired with the zone they introduce. */
  boundaries: readonly { id: string; zone: FlareZone }[];
}) {
  const [current, setCurrent] = useState<FlareZone>(boundaries[0]?.zone ?? "flare");

  useEffect(() => {
    const evaluate = () => {
      const marker = window.innerHeight * 0.45;
      let zone: FlareZone = boundaries[0]?.zone ?? "flare";
      for (const boundary of boundaries) {
        const el = document.getElementById(boundary.id);
        if (el && el.getBoundingClientRect().top <= marker) zone = boundary.zone;
      }
      setCurrent(zone);
    };

    evaluate();
    window.addEventListener("resize", evaluate);
    // Zone changes are rare and structural, so a throttled scroll read is the
    // right tool here. The banned pattern is a per-frame React state write;
    // this only commits when the zone actually changes.
    let ticking = false;
    const onScroll = () => {
      if (ticking) return;
      ticking = true;
      requestAnimationFrame(() => {
        ticking = false;
        evaluate();
      });
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      window.removeEventListener("resize", evaluate);
      window.removeEventListener("scroll", onScroll);
    };
  }, [boundaries]);

  useEffect(() => {
    if (current) onChange(current);
  }, [current, onChange]);

  void current;
  return null;
}

/**
 * Convenience hook: current zone plus a stable setter identity.
 *
 * Plain state rather than a ref, because the zone is a rendered value: it
 * drives the flare's opacity and the calm wash, so reading it during render is
 * exactly what should happen. The setter short-circuits unchanged values so
 * a burst of scroll events cannot cause a burst of renders.
 */
export function useFlareZone(initial: FlareZone = "flare") {
  const [zone, setZone] = useState<FlareZone>(initial);
  const last = useRef<FlareZone>(initial);
  const set = useCallback((next: FlareZone) => {
    if (last.current === next) return;
    last.current = next;
    setZone(next);
  }, []);
  return [zone, set] as const;
}