"use client";

import {
  Heart,
  MessageCircle,
  Plus,
  Repeat2,
  Share2,
  type LucideIcon,
} from "lucide-react";
import { useEffect, useRef, useState, type CSSProperties } from "react";

/**
 * ReactionField — the restrained ambient layer behind the deck.
 *
 * A bounded set of small reaction motifs (8 nodes, never more) drifts down
 * through the stage like editorial confetti: hearts, reposts, replies, a plus
 * for follows. It is decoration for the scene, never a control.
 *
 * Performance contract: transform/opacity keyframes only, paused whenever the
 * stage is off-screen or the tab is hidden, and hidden entirely by CSS under
 * `prefers-reduced-motion: reduce` (never branched in render — that would
 * desync hydration, since the server cannot know the preference).
 */

type FieldGlyph = "heart" | "repost" | "comment" | "share" | "plus";
type FieldTone = "amber" | "coral" | "rose" | "violet" | "indigo";

interface FieldItem {
  id: number;
  glyph: FieldGlyph;
  tone: FieldTone;
  x: string;
  size: number;
  duration: number;
  delay: number;
  sway: number;
  swayBack: number;
  rotate: number;
  opacity: number;
}

const GLYPHS: Record<FieldGlyph, LucideIcon> = {
  heart: Heart,
  repost: Repeat2,
  comment: MessageCircle,
  share: Share2,
  plus: Plus,
};

const ITEMS: readonly FieldItem[] = [
  { id: 1, glyph: "heart", tone: "amber", x: "5%", size: 13, duration: 19, delay: -3, sway: 16, swayBack: 8, rotate: 14, opacity: 0.32 },
  { id: 2, glyph: "repost", tone: "indigo", x: "13%", size: 12, duration: 26, delay: -11, sway: -14, swayBack: -6, rotate: -10, opacity: 0.26 },
  { id: 3, glyph: "heart", tone: "coral", x: "25%", size: 10, duration: 22, delay: -7, sway: 12, swayBack: 18, rotate: 10, opacity: 0.30 },
  { id: 4, glyph: "comment", tone: "rose", x: "37%", size: 11, duration: 30, delay: -17, sway: -18, swayBack: -10, rotate: -12, opacity: 0.24 },
  { id: 5, glyph: "plus", tone: "amber", x: "55%", size: 12, duration: 24, delay: -5, sway: 14, swayBack: 6, rotate: 45, opacity: 0.26 },
  { id: 6, glyph: "heart", tone: "violet", x: "69%", size: 15, duration: 21, delay: -13, sway: -16, swayBack: -8, rotate: -16, opacity: 0.30 },
  { id: 7, glyph: "repost", tone: "coral", x: "81%", size: 11, duration: 28, delay: -9, sway: 10, swayBack: 14, rotate: 9, opacity: 0.26 },
  { id: 8, glyph: "share", tone: "indigo", x: "91%", size: 12, duration: 23, delay: -1, sway: -12, swayBack: -16, rotate: -9, opacity: 0.24 },
];

export default function ReactionField({ className = "" }: { className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const [offscreen, setOffscreen] = useState(false);
  const [hidden, setHidden] = useState(false);

  useEffect(() => {
    const el = ref.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver(
      ([entry]) => setOffscreen(!entry.isIntersecting),
      { rootMargin: "160px 0px" },
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);

  useEffect(() => {
    const onVisibility = () => setHidden(document.visibilityState === "hidden");
    onVisibility();
    document.addEventListener("visibilitychange", onVisibility);
    return () => document.removeEventListener("visibilitychange", onVisibility);
  }, []);

  return (
    <div
      ref={ref}
      aria-hidden="true"
      data-paused={offscreen || hidden ? "" : undefined}
      className={`sh-field ${className}`}
    >
      {ITEMS.map((item) => {
        const Glyph = GLYPHS[item.glyph];
        return (
          <span
            key={item.id}
            className={`sh-field-item sh-field-item--${item.tone}`}
            style={
              {
                left: item.x,
                width: item.size,
                height: item.size,
                "--sh-fdur": `${item.duration}s`,
                "--sh-fdelay": `${item.delay}s`,
                "--sh-sway": `${item.sway}px`,
                "--sh-sway-back": `${item.swayBack}px`,
                "--sh-frot": `${item.rotate}deg`,
                "--sh-fop": item.opacity,
              } as CSSProperties
            }
          >
            <Glyph
              aria-hidden="true"
              strokeWidth={2}
              className={`h-full w-full ${item.glyph === "heart" ? "fill-current" : ""}`}
            />
          </span>
        );
      })}
    </div>
  );
}
