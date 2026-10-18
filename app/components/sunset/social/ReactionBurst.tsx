"use client";

import { Heart, Repeat2 } from "lucide-react";
import { useEffect, useState, type CSSProperties } from "react";
import { useReducedMotion } from "motion/react";

/**
 * ReactionBurst — the one signature reaction effect, reusable and controlled.
 *
 * The parent keeps a counter; bumping it fires one burst. Spans are bounded
 * (≤ 10), animate on transform/opacity only via CSS keyframes, and are
 * removed from the DOM once the animation ends. Under
 * `prefers-reduced-motion: reduce` the component renders nothing — the state
 * change itself still happens.
 *
 *   <ReactionBurst burstId={n} kind="heart" direction="up" />
 *   <ReactionBurst burstId={n} kind="repost" direction="right" />
 */

export type BurstKind = "heart" | "repost";
export type BurstDirection = "up" | "right";

interface Piece {
  key: number;
  dx: number;
  dy: number;
  rot: number;
  delay: number;
  size: number;
  tone: 0 | 1 | 2;
}

/** Deterministic spread — a golden-ratio scatter, no RNG needed. */
function buildPieces(count: number, kind: BurstKind, direction: BurstDirection): Piece[] {
  return Array.from({ length: count }, (_, index) => {
    const r = (index * 0.618034) % 1; // 0..1 stable scatter
    const r2 = (index * 0.381966 + 0.23) % 1;
    const centred = r * 2 - 1; // -1..1
    if (direction === "up") {
      return {
        key: index,
        dx: centred * (kind === "heart" ? 40 : 26),
        dy: -(54 + r2 * 44),
        rot: centred * 26,
        delay: index * 0.022,
        size: 11 + r2 * 6,
        tone: (index % 3) as 0 | 1 | 2,
      };
    }
    // "right" — reposts leaving the card, drifting outward and slightly up.
    return {
      key: index,
      dx: 34 + r * 58,
      dy: -(4 + r2 * 26),
      rot: 8 + centred * 10,
      delay: index * 0.024,
      size: 12 + r2 * 5,
      tone: (index % 3) as 0 | 1 | 2,
    };
  });
}

export default function ReactionBurst({
  burstId,
  kind = "heart",
  direction = "up",
  count = 8,
  className = "",
}: {
  /** 0 = never fired; every increment fires exactly one burst. */
  burstId: number;
  kind?: BurstKind;
  direction?: BurstDirection;
  count?: number;
  className?: string;
}) {
  const reduced = useReducedMotion();
  /** The burst id that has already finished flying; derived at render time. */
  const [finishedFor, setFinishedFor] = useState(0);

  useEffect(() => {
    if (!burstId || reduced) return;
    const timer = window.setTimeout(() => {
      setFinishedFor(burstId);
    }, 1200);
    return () => window.clearTimeout(timer);
  }, [burstId, reduced]);

  if (!burstId || reduced || finishedFor === burstId) return null;

  const Glyph = kind === "heart" ? Heart : Repeat2;
  const pieces = buildPieces(Math.min(count, 10), kind, direction);

  return (
    <span aria-hidden="true" data-kind={kind} className={`sh-burst ${className}`}>
      {pieces.map((piece) => (
        <span
          key={`${burstId}-${piece.key}`}
          className={`sh-burst-piece sh-burst-piece--t${piece.tone}`}
          style={
            {
              "--sh-bx": `${piece.dx}px`,
              "--sh-by": `${piece.dy}px`,
              "--sh-br": `${piece.rot}deg`,
              "--sh-bd": `${piece.delay}s`,
              "--sh-bs": `${piece.size}px`,
            } as CSSProperties
          }
        >
          <Glyph
            aria-hidden="true"
            className={`h-full w-full ${kind === "heart" ? "fill-current" : ""}`}
            strokeWidth={kind === "heart" ? 1.5 : 2.25}
          />
        </span>
      ))}
    </span>
  );
}
