"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { sunsetManifesto } from "@/content/sunset";

const REDUCE_QUERY = "(prefers-reduced-motion: reduce)";

function subscribeToMotionPreference(onChange: () => void) {
  const query = window.matchMedia(REDUCE_QUERY);
  query.addEventListener("change", onChange);
  return () => query.removeEventListener("change", onChange);
}

/**
 * NoiseToSignal — the band under the hero deck, inside the same plum stage.
 *
 * Five illustrative noise fragments and one real conversation sit in one
 * field. When the band scrolls into view it resolves once: the chatter dims
 * and blurs away, the signal lifts and keeps its author. The toggle replays
 * the moment in either direction; under `prefers-reduced-motion: reduce` the
 * resolved state is the resting state and the replay control is not offered.
 * No canvas, no rAF loop — a state flip and CSS transitions on
 * transform/opacity/filter.
 */
export default function NoiseToSignal() {
  const { line, signal, noise, signalLabel, noiseLabel, fieldNote } =
    sunsetManifesto;
  const [resolvedInView, setResolvedInView] = useState(false);
  const [replayed, setReplayed] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const prefersReduced = useSyncExternalStore(
    subscribeToMotionPreference,
    () => window.matchMedia(REDUCE_QUERY).matches,
    () => false,
  );

  useEffect(() => {
    if (prefersReduced) return;
    const el = ref.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            setResolvedInView(true);
            setReplayed(false);
            io.disconnect();
          }
        }
      },
      { threshold: 0.5 },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [prefersReduced]);

  const resolved = prefersReduced || (resolvedInView !== replayed);

  const [lineA, lineB] = line.split("\n");

  return (
    <div
      ref={ref}
      className="sh-manifesto"
      data-resolved={resolved ? "" : undefined}
    >
      <div className="sh-manifesto-head">
        <p className="sh-manifesto-line">
          {lineA}
          <br />
          <span className="sh-manifesto-line-em">{lineB}</span>
        </p>
      </div>

      <div className="sh-noise">
        {noise.map((text, index) => (
          <span
            key={text}
            aria-hidden="true"
            className={`sh-noise-chip sh-noise-chip--${index}`}
          >
            {text}
          </span>
        ))}
        <span className="sh-noise-chip sh-noise-chip--signal">
          <span className="sh-noise-author">
            {signal.author} · {signal.handle}
          </span>
          {signal.text}
        </span>
      </div>

      <div className="sh-manifesto-foot">
        {!prefersReduced && (
          <button
            type="button"
            aria-pressed={resolved}
            onClick={() => setReplayed((value) => !value)}
            className="sh-manifesto-toggle"
          >
            {resolved ? noiseLabel : signalLabel}
          </button>
        )}
        <p className="sh-manifesto-note">{fieldNote}</p>
      </div>
    </div>
  );
}
