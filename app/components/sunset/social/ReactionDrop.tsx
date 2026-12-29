"use client";

import {
  Heart,
  Repeat2,
  Send,
  ThumbsUp,
} from "@/app/components/graphical/GraphicalIcons";
import {
  useEffect,
  useRef,
  useState,
  type ComponentType,
  type CSSProperties,
  type SVGProps,
} from "react";

/**
 * ReactionDrop — the bounded post-load shower.
 *
 * Category route (design-intelligence): Animation & Motion → "Animated
 * Components" / "Entrance & Exit Animations". Shortlist: Fancy Components
 * "Gravity" (`CMP-fancy-componen-012`), the Motion "Transitions" stagger
 * pattern (`CMP-motion-028`), Smooth UI "Ripple Transition" (fails the
 * strict-2D / no-shader gate outright). Gravity passes the framework and
 * license gates but is rejected on selection rules 8–9: it pulls Matter.js
 * in as a new runtime dependency for a continuous simulation, while this is
 * a twelve-glyph one-shot that must clean itself up. Per the catalog's
 * "build from the project's own patterns" fallback, this is bespoke: the
 * entry loader's burst vocabulary (heart / like / repost / share), the
 * ReactionField tone system, and bounded transform/opacity CSS keyframes.
 *
 * Contract:
 * - Mounted only after the branded entry transition releases the page
 *   (`entryDone` in `SunsetLanding`), then waits one brief settling beat
 *   before the shower. One shower per document.
 * - A module flag makes rerenders, section changes and client-side returns
 *   no-ops; a `pageshow` guard purges a bfcache-restored mid-flight frame
 *   and never respawns.
 * - Reduced motion: never spawned (runtime check) and the layer is hidden
 *   by CSS. The page is fully usable while the shower plays — every piece
 *   is px-small, `pointer-events: none`, `aria-hidden`, and painted below
 *   the navigation.
 * - Every piece unmounts ~1.8s after the shower starts.
 */

let dropHasPlayed = false;

const REDUCE_QUERY = "(prefers-reduced-motion: reduce)";
const SMALL_SCREEN_QUERY = "(max-width: 767px)";
const SMALL_SCREEN_COUNT = 8;
const SETTLE_MS = 720;
const EXIT_BUFFER_MS = 240;

type DropGlyph = "heart" | "like" | "repost" | "share";
type DropTone = "cream" | "coral" | "amber" | "plum";

interface DropPiece {
  id: number;
  glyph: DropGlyph;
  tone: DropTone;
  /** Horizontal position, viewport %. */
  left: number;
  /** The impact line, vh — deliberately varied so no two land together. */
  fall: number;
  delay: number;
  duration: number;
  /** Rotation gained across the fall, degrees. */
  spin: number;
  size: number;
  opacity: number;
}

type GlyphComponent = ComponentType<SVGProps<SVGSVGElement>>;

const GLYPHS: Record<DropGlyph, GlyphComponent> = {
  heart: Heart,
  like: ThumbsUp,
  repost: Repeat2,
  share: Send,
};

/** Twelve deliberate stones — hand-placed, never random. */
const PIECES: readonly DropPiece[] = [
  { id: 1, glyph: "heart", tone: "coral", left: 6, fall: 84, delay: 0, duration: 1150, spin: -14, size: 20, opacity: 0.95 },
  { id: 2, glyph: "heart", tone: "amber", left: 13, fall: 96, delay: 70, duration: 1220, spin: 16, size: 14, opacity: 0.9 },
  { id: 3, glyph: "repost", tone: "plum", left: 27, fall: 72, delay: 150, duration: 1120, spin: -9, size: 16, opacity: 0.85 },
  { id: 4, glyph: "heart", tone: "cream", left: 40, fall: 92, delay: 240, duration: 1300, spin: 12, size: 13, opacity: 0.9 },
  { id: 5, glyph: "like", tone: "amber", left: 88, fall: 68, delay: 30, duration: 1080, spin: -18, size: 15, opacity: 0.9 },
  { id: 6, glyph: "heart", tone: "coral", left: 93, fall: 90, delay: 110, duration: 1240, spin: 10, size: 18, opacity: 0.95 },
  { id: 7, glyph: "heart", tone: "amber", left: 8, fall: 66, delay: 190, duration: 1100, spin: -12, size: 15, opacity: 0.9 },
  { id: 8, glyph: "share", tone: "cream", left: 85, fall: 98, delay: 90, duration: 1330, spin: 8, size: 15, opacity: 0.85 },
  { id: 9, glyph: "heart", tone: "coral", left: 33, fall: 78, delay: 260, duration: 1180, spin: 20, size: 13, opacity: 0.95 },
  { id: 10, glyph: "heart", tone: "plum", left: 57, fall: 74, delay: 40, duration: 1090, spin: -16, size: 14, opacity: 0.9 },
  { id: 11, glyph: "repost", tone: "amber", left: 69, fall: 88, delay: 200, duration: 1250, spin: 14, size: 14, opacity: 0.85 },
  { id: 12, glyph: "heart", tone: "cream", left: 79, fall: 70, delay: 130, duration: 1140, spin: -10, size: 12, opacity: 0.9 },
];

export default function ReactionDrop() {
  const [pieces, setPieces] = useState<readonly DropPiece[]>([]);
  const spawnedRef = useRef(false);

  useEffect(() => {
    if (dropHasPlayed) return;
    if (window.matchMedia(REDUCE_QUERY).matches) return;

    let cleanupTimer = 0;
    const spawnTimer = window.setTimeout(() => {
      if (spawnedRef.current) return;
      spawnedRef.current = true;
      dropHasPlayed = true;
      const list = window.matchMedia(SMALL_SCREEN_QUERY).matches
        ? PIECES.slice(0, SMALL_SCREEN_COUNT)
        : PIECES;
      setPieces(list);
      const last =
        list.reduce(
          (max, piece) => Math.max(max, piece.delay + piece.duration),
          0,
        ) + EXIT_BUFFER_MS;
      cleanupTimer = window.setTimeout(() => setPieces([]), last);
    }, SETTLE_MS);

    /* bfcache: a frozen frame may restore mid-flight — purge, never respawn. */
    const onPageShow = (event: PageTransitionEvent) => {
      if (!event.persisted) return;
      window.clearTimeout(spawnTimer);
      window.clearTimeout(cleanupTimer);
      spawnedRef.current = true;
      setPieces([]);
    };
    window.addEventListener("pageshow", onPageShow);

    return () => {
      window.clearTimeout(spawnTimer);
      window.clearTimeout(cleanupTimer);
      window.removeEventListener("pageshow", onPageShow);
    };
  }, []);

  if (pieces.length === 0) return null;

  return (
    <div className="sx-drop" aria-hidden="true" data-sx-drop>
      {pieces.map((piece) => {
        const Glyph = GLYPHS[piece.glyph];
        return (
          <span
            key={piece.id}
            className={`sx-drop-piece sx-drop-piece--${piece.tone}`}
            style={
              {
                left: `${piece.left}%`,
                width: piece.size,
                height: piece.size,
                "--sx-fall": `${piece.fall}vh`,
                "--sx-delay": `${piece.delay}ms`,
                "--sx-dur": `${piece.duration}ms`,
                "--sx-spin": `${piece.spin}deg`,
                "--sx-o": piece.opacity,
              } as CSSProperties
            }
          >
            <Glyph
              aria-hidden="true"
              strokeWidth={2}
              className={`h-full w-full ${
                piece.glyph === "heart" || piece.glyph === "like"
                  ? "fill-current"
                  : ""
              }`}
            />
          </span>
        );
      })}
    </div>
  );
}
