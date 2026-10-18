"use client";

import { Heart, MessageCircle, Repeat2, Send, ThumbsUp } from "lucide-react";
import { useEffect, useState, type CSSProperties } from "react";
import { sunsetSocial } from "@/content/sunset";
import SociqLogo from "../ui/SociqLogo";
import "./sociq-entry-loader.css";

/**
 * SociqEntryLoader — the branded landing-entry transition (v2).
 *
 * Video motion, SOCIQ skin. The stage is the full viewport and every move
 * is a long transform glide, mirroring the reference:
 *   logo    solitary SOCIQ card settles centre.
 *   scatter LinkedIn / X / Instagram minis glide in from off-canvas edges
 *           (70vw+ travel, staggered) and settle into an overlapping collage;
 *           the brand card drifts with the set.
 *   gather  every card glides back to centre and tucks behind the brand
 *           card — the reference's stack beat: one logo card.
 *   alive   one bounded 6-piece reaction burst off the stack.
 *   exit    the stack lifts, the plum overlay fades into the hero (same
 *           #170812 base — no flash).
 *
 * Integration contract (see `SunsetLanding`):
 * - Renders the overlay on the server too, so the page never flashes through
 *   before the transition begins. First client render matches SSR; effects
 *   only advance phases afterwards — no hydration mismatch.
 * - Plays once per session (`sessionStorage`); rerenders and client-side
 *   route transitions never replay it.
 * - Purely time-based with a hard safety timeout, so a loading error can
 *   never trap the user behind the animation.
 * - Strictly 2D (transform/opacity), decorative for AT (single polite
 *   status), pointer-events released on exit via unmount.
 */

const SEEN_KEY = "sociq-entry-loader-seen-v1";

type Phase = "logo" | "scatter" | "gather" | "alive" | "exit";

/* Choreography resolves ~1.6s in; overlay gone ~2.4s. Once per session. */
const T_SCATTER = 300;
const T_GATHER = 1150;
const T_ALIVE = 1660;
const T_EXIT = 2000;
const T_DONE = 2420;
const SAFETY_MS = 3000;

/* Reduced-motion schedule: brief fade, immediate reveal. */
const T_EXIT_REDUCED = 220;
const T_DONE_REDUCED = 520;

const creator = sunsetSocial.creator;

interface BurstPiece {
  key: string;
  left: string;
  top: string;
  dx: number;
  dy: number;
  size: number;
  color: string;
  glyph: "heart" | "like" | "repost" | "dot";
}

/** Six deliberate pieces bursting off the centre stack — never random. */
const BURST: readonly BurstPiece[] = [
  { key: "heart", left: "47%", top: "40%", dx: -30, dy: -80, size: 16, color: "#F4664D", glyph: "heart" },
  { key: "heart-2", left: "53%", top: "42%", dx: 30, dy: -66, size: 12, color: "#FFC24B", glyph: "heart" },
  { key: "like", left: "42%", top: "48%", dx: -44, dy: -30, size: 14, color: "#FFC24B", glyph: "like" },
  { key: "repost", left: "58%", top: "48%", dx: 46, dy: -34, size: 15, color: "#8b8af8", glyph: "repost" },
  { key: "dot-1", left: "50%", top: "38%", dx: -8, dy: -70, size: 6, color: "#FFC24B", glyph: "dot" },
  { key: "dot-2", left: "50%", top: "38%", dx: 14, dy: -78, size: 5, color: "#DF8A97", glyph: "dot" },
];

export default function SociqEntryLoader({ onDone }: { onDone: () => void }) {
  const [phase, setPhase] = useState<Phase>("logo");

  useEffect(() => {
    let active = true;
    const timers: number[] = [];
    const later = (fn: () => void, ms: number) => {
      timers.push(window.setTimeout(() => active && fn(), ms));
    };

    // Replay guard: once per session. Still rendered one SSR-matched frame,
    // then released immediately — no flash, no replay.
    if (window.sessionStorage.getItem(SEEN_KEY) === "1") {
      onDone();
      return;
    }

    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    // Lock scroll behind the overlay; restored on cleanup.
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    if (reduced) {
      later(() => setPhase("exit"), T_EXIT_REDUCED);
      later(() => {
        window.sessionStorage.setItem(SEEN_KEY, "1");
        onDone();
      }, T_DONE_REDUCED);
    } else {
      later(() => setPhase("scatter"), T_SCATTER);
      later(() => setPhase("gather"), T_GATHER);
      later(() => setPhase("alive"), T_ALIVE);
      later(() => {
        setPhase("exit");
        window.sessionStorage.setItem(SEEN_KEY, "1");
      }, T_EXIT);
      later(onDone, T_DONE);
    }

    // Hard safety: never trap the user behind animation.
    const safety = window.setTimeout(() => {
      if (!active) return;
      active = false;
      try {
        window.sessionStorage.setItem(SEEN_KEY, "1");
      } catch {
        /* storage unavailable — still release */
      }
      onDone();
    }, SAFETY_MS);
    timers.push(safety);

    return () => {
      active = false;
      timers.forEach((t) => window.clearTimeout(t));
      document.body.style.overflow = prevOverflow;
    };
  }, [onDone]);

  const showBurst = phase === "alive";

  return (
    <div className="sq-overlay" data-phase={phase} role="status" aria-label="Loading SOCIQ">
      <span className="sr-only">Loading SOCIQ…</span>
      <div aria-hidden="true" className="sq-flare" />
      <div aria-hidden="true" className="sq-stage">
        {/* LinkedIn mini — professional text post, enters from the left */}
        <article className="sq-card sq-card--li">
          <div className="sq-li-head">
            <span className="sq-avatar-sq">{creator.initials}</span>
            <div>
              <p className="sq-li-name">{creator.name}</p>
              <p className="sq-li-sub">{creator.time} · Professional network</p>
            </div>
          </div>
          <p className="sq-li-body">
            Consistency isn&rsquo;t about filling a calendar — it&rsquo;s about having something
            worth someone&rsquo;s time.
          </p>
          <p className="sq-li-tags">{sunsetSocial.linkedin.hashtags}</p>
          <p className="sq-li-counts">
            {sunsetSocial.linkedin.likes} · {sunsetSocial.linkedin.comments} comments ·{" "}
            {sunsetSocial.linkedin.reposts} reposts
          </p>
          <div className="sq-li-actions">
            <span>Like</span>
            <span>Comment</span>
            <span>Repost</span>
            <span>Send</span>
          </div>
        </article>

        {/* X mini — compact conversational post, enters from the right */}
        <article className="sq-card sq-card--x">
          <div className="sq-x-head">
            <span className="sq-avatar-ci">{creator.initials}</span>
            <p className="sq-x-name">
              {creator.name} <span className="sq-x-handle">@{creator.handle} · {creator.time}</span>
            </p>
          </div>
          <p className="sq-x-body">
            Stop asking for permission to have an opinion. If you built it, you own the thesis.
          </p>
          <div className="sq-x-actions">
            <span>
              <MessageCircle aria-hidden="true" style={{ width: 11, height: 11 }} />
              {sunsetSocial.twitter.replies}
            </span>
            <span>
              <Repeat2 aria-hidden="true" style={{ width: 11, height: 11 }} />
              {sunsetSocial.twitter.reposts}
            </span>
            <span>
              <Heart aria-hidden="true" style={{ width: 11, height: 11 }} />
              {sunsetSocial.twitter.likes}
            </span>
            <span>{sunsetSocial.twitter.views}</span>
          </div>
        </article>

        {/* Instagram mini — visual-led portrait card, rises from below */}
        <article className="sq-card sq-card--ig">
          <div className="sq-ig-head">
            <span className="sq-ig-ring">
              <span className="sq-ig-ring-inner">{creator.initials}</span>
            </span>
            <span className="sq-ig-user">{creator.igHandle}</span>
            <span className="sq-ig-follow">{sunsetSocial.instagram.follow}</span>
          </div>
          <div className="sq-ig-media">
            <p className="sq-ig-kicker">Slide 01 · thesis</p>
            <p className="sq-ig-title">WORTH SOMEONE&rsquo;S TIME.</p>
            <p className="sq-ig-sub">Algorithms vs. authority.</p>
          </div>
          <div className="sq-ig-foot">
            <div className="sq-ig-icons">
              <Heart aria-hidden="true" style={{ width: 13, height: 13 }} />
              <MessageCircle aria-hidden="true" style={{ width: 13, height: 13 }} />
              <Send aria-hidden="true" style={{ width: 13, height: 13 }} />
            </div>
            <p className="sq-ig-likes">
              {sunsetSocial.instagram.likes.toLocaleString("en-US")} likes
            </p>
            <p className="sq-ig-caption">
              {creator.igHandle} {sunsetSocial.instagram.caption}
            </p>
          </div>
        </article>

        {/* The brand origin — opens solo, closes the stack front and centre */}
        <div className="sq-card sq-card--brand">
          <SociqLogo variant="full" size="lg" theme="dark" />
          <svg viewBox="0 0 44 44" className="sq-ring" aria-hidden="true">
            <circle
              cx="22"
              cy="22"
              r="19"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.5"
              strokeDasharray="1 5"
              strokeLinecap="round"
            />
          </svg>
        </div>

        {/* One bounded burst off the stack — mounted only for the alive beat */}
        {showBurst && (
          <div className="sq-burst">
            {BURST.map((piece) => (
              <span
                key={piece.key}
                className="sq-bit"
                style={
                  {
                    left: piece.left,
                    top: piece.top,
                    width: piece.size,
                    height: piece.size,
                    color: piece.color,
                    "--sq-bx": `${piece.dx}px`,
                    "--sq-by": `${piece.dy}px`,
                  } as CSSProperties
                }
              >
                {piece.glyph === "heart" && (
                  <Heart aria-hidden="true" style={{ width: "100%", height: "100%", fill: "currentColor" }} strokeWidth={1.5} />
                )}
                {piece.glyph === "like" && (
                  <ThumbsUp aria-hidden="true" style={{ width: "100%", height: "100%", fill: "currentColor" }} strokeWidth={1.5} />
                )}
                {piece.glyph === "repost" && (
                  <Repeat2 aria-hidden="true" style={{ width: "100%", height: "100%" }} strokeWidth={2.25} />
                )}
                {piece.glyph === "dot" && (
                  <span
                    aria-hidden="true"
                    style={{ width: "100%", height: "100%", borderRadius: 9999, backgroundColor: "currentColor" }}
                  />
                )}
              </span>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
