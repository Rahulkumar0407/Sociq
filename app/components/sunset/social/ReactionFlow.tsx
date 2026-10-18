"use client";

import {
  Bookmark,
  Heart,
  MessageCircle,
  Plus,
  Repeat2,
  Send,
} from "lucide-react";
import { useReducedMotion } from "motion/react";
import {
  useEffect,
  useRef,
  useState,
  type CSSProperties,
} from "react";

/**
 * ReactionFlow — the shared social-energy primitive for the sections below
 * the hero. One bounded flight of reaction glyphs, configured per section:
 * where each piece starts and lands (percent of the flow's container), so a
 * reaction always travels between real visual anchors instead of appearing
 * from nowhere.
 *
 * Controlled like `ReactionBurst`: the parent holds a counter and every
 * increment fires exactly one flight. Pieces are capped at four, animate on
 * transform/opacity only, and unmount after ~1.3s. Under
 * `prefers-reduced-motion: reduce` nothing renders — the underlying state
 * change still happens.
 *
 *   <ReactionFlow fire={n} pieces={[{ glyph: "like", from: [30, 40], to: [78, 52] }]} />
 */

export type FlowGlyph =
  | "like"
  | "repost"
  | "reply"
  | "share"
  | "save"
  | "follow";

const GLYPHS = {
  like: Heart,
  repost: Repeat2,
  reply: MessageCircle,
  share: Send,
  save: Bookmark,
  follow: Plus,
} as const;

export interface FlowPiece {
  glyph: FlowGlyph;
  /** Start anchor as [x, y] percentages of the flow container. */
  from: readonly [number, number];
  /** Landing anchor as [x, y] percentages of the flow container. */
  to: readonly [number, number];
  /** Stagger in seconds. */
  delay?: number;
}

export default function ReactionFlow({
  fire,
  pieces,
  className = "",
}: {
  /** 0 = idle; every increment fires one flight. */
  fire: number;
  pieces: readonly FlowPiece[];
  className?: string;
}) {
  const reduced = useReducedMotion();
  const ref = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState<{ w: number; h: number } | null>(null);
  const [alive, setAlive] = useState(false);

  useEffect(() => {
    if (!fire || reduced) return;
    const box = ref.current?.getBoundingClientRect();
    setSize({ w: box?.width ?? 0, h: box?.height ?? 0 });
    setAlive(true);
    const timer = window.setTimeout(() => setAlive(false), 1300);
    return () => window.clearTimeout(timer);
  }, [fire, reduced]);

  return (
    <div
      ref={ref}
      aria-hidden="true"
      className={`sx-flow ${className}`}
      data-on={alive && size ? "" : undefined}
    >
      {alive &&
        size &&
        !reduced &&
        pieces.slice(0, 4).map((piece, index) => {
          const Icon = GLYPHS[piece.glyph];
          const dx = ((piece.to[0] - piece.from[0]) / 100) * size.w;
          const dy = ((piece.to[1] - piece.from[1]) / 100) * size.h;
          return (
            <span
              key={`${fire}-${index}`}
              className="sx-flow-piece"
              style={
                {
                  left: `${piece.from[0]}%`,
                  top: `${piece.from[1]}%`,
                  "--sx-dx": `${dx.toFixed(1)}px`,
                  "--sx-dy": `${dy.toFixed(1)}px`,
                  "--sx-delay": `${piece.delay ?? 0}s`,
                } as CSSProperties
              }
            >
              <span className="sx-flow-x">
                <span className="sx-flow-y">
                  <Icon
                    aria-hidden="true"
                    className={`h-full w-full ${piece.glyph === "like" ? "fill-current" : ""}`}
                    strokeWidth={piece.glyph === "like" ? 1.5 : 2.25}
                  />
                </span>
              </span>
            </span>
          );
        })}
    </div>
  );
}
