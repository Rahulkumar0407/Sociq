"use client";

import { ArrowRight, Sparkles } from "lucide-react";
import { motion, useReducedMotion } from "motion/react";
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { sunsetHero, sunsetSocial } from "@/content/sunset";
import {
  clampPost,
  deckRoles,
  PLATFORM_ORDER,
  type DeckRole,
  type PlatformKey,
} from "./social/deck";
import {
  InstagramCard,
  LinkedInCard,
  XCard,
} from "./social/PlatformCards";
import ReactionField from "./social/ReactionField";
import NoiseToSignal from "./social/NoiseToSignal";
import StageDock, { type DockPanel } from "./social/StageDock";
import { useStudio } from "./studio-context";

/**
 * HeroSection — the social hero.
 *
 * A dark plum stage under the Solar Flare: on the left, the offer and the
 * live signal the deck is adapting from; on the right, three platform-native
 * posts (LinkedIn long-form, an X single post, an Instagram slide) carrying
 * one take in three grammars. The deck is a 2D stack — the active card sits
 * front and centre, its siblings peek behind — and switching platforms plays
 * a physical shuffle. Reactions fire one bounded burst; ambient reactions
 * drift behind the glass. No 3D, no canvas, no shaders.
 *
 * All identities, posts and counts are illustrative demo content for a
 * fictional creator account, labelled as such below the deck.
 */

const { headlineTop, headlineBottom, sub, primaryCta, secondaryCta, demoNote, platforms, spark, telemetry } =
  sunsetHero;

/** Resting pose per deck role. Percentages are of the card's own width. */
function posesFor(peek: number): Record<
  DeckRole,
  { x: string; y: number; rotate: number; scale: number; opacity: number; z: number }
> {
  return {
    active: { x: "0%", y: 0, rotate: 0, scale: 1, opacity: 1, z: 30 },
    left: { x: `-${peek}%`, y: 14, rotate: -4.5, scale: 0.9, opacity: 0.55, z: 12 },
    right: { x: `${peek}%`, y: 14, rotate: 4.5, scale: 0.9, opacity: 0.55, z: 12 },
  };
}

/** Peek travel: wide screens can afford a deeper fan than 1024–1359. */
function useWideStage(): boolean {
  return useSyncExternalStore(
    (onChange) => {
      const mq = window.matchMedia("(min-width: 1360px)");
      mq.addEventListener("change", onChange);
      return () => mq.removeEventListener("change", onChange);
    },
    () => window.matchMedia("(min-width: 1360px)").matches,
    () => true,
  );
}

const LABELS: Record<PlatformKey, string> = {
  linkedin: sunsetSocial.linkedin.label,
  twitter: sunsetSocial.twitter.label,
  instagram: sunsetSocial.instagram.label,
};

function truncate(text: string, max: number): string {
  if (text.length <= max) return text;
  const cut = text.slice(0, max);
  const lastSpace = cut.lastIndexOf(" ");
  return `${(lastSpace > max * 0.6 ? cut.slice(0, lastSpace) : cut).trimEnd()}\u2026`;
}

/** The exact text shown on the active card — also what the dock copies. */
function postTextFor(platform: PlatformKey, loadedText: string | null): string {
  if (platform === "linkedin") return loadedText ?? platforms.linkedin.body;
  if (platform === "twitter") {
    return loadedText
      ? clampPost(loadedText, sunsetSocial.twitter.limit)
      : platforms.twitter.body;
  }
  return loadedText ?? sunsetSocial.instagram.caption;
}

export default function HeroSection() {
  const reduce = useReducedMotion() ?? false;
  const { loadedTake, clearTake } = useStudio();
  const loadedText = loadedTake?.text ?? null;

  const [platform, setPlatform] = useState<PlatformKey>("linkedin");
  const [panel, setPanel] = useState<DockPanel | null>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const spotRef = useRef<HTMLDivElement>(null);
  const wide = useWideStage();

  const roles = deckRoles(platform);
  const poses = posesFor(wide ? 56 : 32);
  const postText = postTextFor(platform, loadedText);

  /* Escape closes the dock ------------------------------------------------- */
  useEffect(() => {
    if (!panel) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setPanel(null);
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [panel]);

  /* Platform tabs — roving arrow-key navigation ---------------------------- */
  const onTabKeyDown = useCallback(
    (event: React.KeyboardEvent<HTMLDivElement>) => {
      const index = PLATFORM_ORDER.indexOf(platform);
      let next = index;
      if (event.key === "ArrowRight") next = (index + 1) % PLATFORM_ORDER.length;
      else if (event.key === "ArrowLeft")
        next = (index - 1 + PLATFORM_ORDER.length) % PLATFORM_ORDER.length;
      else if (event.key === "Home") next = 0;
      else if (event.key === "End") next = PLATFORM_ORDER.length - 1;
      else return;
      event.preventDefault();
      setPlatform(PLATFORM_ORDER[next]);
      /* Selection follows focus — move focus to the newly selected tab. */
      document.getElementById(`hero-tab-${PLATFORM_ORDER[next]}`)?.focus();
    },
    [platform],
  );

  /* Cursor spotlight — one composited layer, pointer-fine and motion only -- */
  useEffect(() => {
    if (reduce) return;
    if (!window.matchMedia("(pointer: fine)").matches) return;
    const stage = stageRef.current;
    const spot = spotRef.current;
    if (!stage || !spot) return;

    let raf = 0;
    let lit = false;
    const onMove = (event: PointerEvent) => {
      if (raf) return;
      raf = window.requestAnimationFrame(() => {
        raf = 0;
        if (!lit) {
          lit = true;
          spot.dataset.on = "";
        }
        const rect = stage.getBoundingClientRect();
        spot.style.transform = `translate3d(${event.clientX - rect.left - 170}px, ${
          event.clientY - rect.top - 170
        }px, 0)`;
      });
    };
    const onLeave = () => {
      lit = false;
      delete spot.dataset.on;
    };
    stage.addEventListener("pointermove", onMove);
    stage.addEventListener("pointerleave", onLeave);
    return () => {
      stage.removeEventListener("pointermove", onMove);
      stage.removeEventListener("pointerleave", onLeave);
      if (raf) window.cancelAnimationFrame(raf);
    };
  }, [reduce]);

  const togglePanel = useCallback((next: DockPanel) => {
    setPanel((current) => (current === next ? null : next));
  }, []);

  return (
    <section id="hero" className="sh-hero">
      <div aria-hidden="true" className="sh-sky" />
      <div aria-hidden="true" className="sh-grain" />

      <div className="sh-hero-inner relative mx-auto w-full max-w-[1440px] px-6 lg:px-12">
        <div className="grid items-start gap-14 lg:grid-cols-12 lg:gap-8">
          {/* ------------------------------------------------------------ */}
          {/* Left — the offer and the signal behind the deck               */}
          {/* ------------------------------------------------------------ */}
          <div className="lg:col-span-5 lg:pt-6">
            <h1 className="sh-title">
              {headlineTop}
              <br />
              <em className="sh-title-em">{headlineBottom}</em>
            </h1>

            <p className="sh-sub">{sub}</p>

            <div className="mt-9 flex flex-wrap items-center gap-3.5">
              <a href={primaryCta.href} className="sh-cta sh-cta--primary">
                {primaryCta.label}
                <ArrowRight aria-hidden="true" className="h-4 w-4" />
              </a>
              <a href={secondaryCta.href} className="sh-cta sh-cta--ghost">
                {secondaryCta.label}
              </a>
            </div>

            {/* The live signal the deck is adapting from */}
            <div className="sh-source">
              <span
                aria-hidden="true"
                className={`sh-source-dot ${loadedTake ? "sh-source-dot--loaded" : ""}`}
              />
              <div className="min-w-0">
                <p className="sh-source-label">
                  {loadedTake
                    ? sunsetSocial.live.loadedLabel
                    : sunsetSocial.live.label}{" "}
                  · {loadedTake ? loadedTake.handle : telemetry.subtitle}
                </p>
                {loadedTake ? (
                  <p className="sh-source-quote">
                    {loadedTake.source} — “{truncate(loadedText ?? "", 118)}”{" "}
                    <button
                      type="button"
                      onClick={clearTake}
                      className="sh-source-clear"
                    >
                      {sunsetSocial.live.clear}
                    </button>
                  </p>
                ) : (
                  <p className="sh-source-quote">
                    {spark.name} — “{truncate(spark.body, 128)}”
                  </p>
                )}
                <p className="sh-source-cadence">{telemetry.pill} · scored for relevance</p>
              </div>
            </div>
          </div>

          {/* ------------------------------------------------------------ */}
          {/* Right — the platform deck                                     */}
          {/* ------------------------------------------------------------ */}
          <div className="lg:col-span-7">
            <div
              role="tablist"
              aria-label="Platform previews"
              className="sh-tabs"
              onKeyDown={onTabKeyDown}
            >
              {PLATFORM_ORDER.map((key) => {
                const selected = key === platform;
                return (
                  <button
                    key={key}
                    type="button"
                    role="tab"
                    id={`hero-tab-${key}`}
                    aria-selected={selected}
                    aria-controls={`hero-panel-${key}`}
                    tabIndex={selected ? 0 : -1}
                    onClick={() => setPlatform(key)}
                    className={`sh-tab ${selected ? "sh-tab--on" : ""}`}
                  >
                    {LABELS[key]}
                  </button>
                );
              })}
            </div>

            <div ref={stageRef} className="sh-stage">
              <ReactionField className="sh-stage-field" />
              <div ref={spotRef} aria-hidden="true" className="sh-spotlight" />

              {PLATFORM_ORDER.map((key, index) => {
                const role = roles[key];
                const pose = poses[role];
                const lift = panel ? (role === "active" ? -104 : -56) : 0;
                return (
                  <div
                    key={key}
                    className={`sh-slot ${role === "active" ? "" : "sh-slot--peek"}`}
                    style={{ "--sh-entrance-delay": `${0.18 + index * 0.09}s` } as React.CSSProperties}
                  >
                    <motion.div
                      className="sh-slot-motion"
                      initial={false}
                      style={{ zIndex: pose.z }}
                      animate={{
                        x: pose.x,
                        y: pose.y + lift,
                        rotate: pose.rotate,
                        scale: pose.scale,
                        opacity: pose.opacity,
                      }}
                      transition={
                        reduce
                          ? { duration: 0 }
                          : { type: "spring", stiffness: 240, damping: 28, mass: 0.9 }
                      }
                    >
                      <div
                        id={`hero-panel-${key}`}
                        role={role === "active" ? "tabpanel" : undefined}
                        aria-labelledby={role === "active" ? `hero-tab-${key}` : undefined}
                        aria-hidden={role === "active" ? undefined : true}
                        className="sh-slot-card"
                      >
                        {key === "linkedin" && (
                          <LinkedInCard
                            interactive={role === "active"}
                            body={postTextFor("linkedin", loadedText)}
                            onComment={() => togglePanel("comments")}
                            onShare={() => togglePanel("share")}
                            commentOpen={panel === "comments"}
                            shareOpen={panel === "share"}
                          />
                        )}
                        {key === "twitter" && (
                          <XCard
                            interactive={role === "active"}
                            body={postTextFor("twitter", loadedText)}
                            onComment={() => togglePanel("comments")}
                            onShare={() => togglePanel("share")}
                            commentOpen={panel === "comments"}
                            shareOpen={panel === "share"}
                          />
                        )}
                        {key === "instagram" && (
                          <InstagramCard
                            interactive={role === "active"}
                            caption={postTextFor("instagram", loadedText)}
                            onComment={() => togglePanel("comments")}
                            onShare={() => togglePanel("share")}
                            commentOpen={panel === "comments"}
                            shareOpen={panel === "share"}
                          />
                        )}
                      </div>
                      {role !== "active" && (
                        <button
                          type="button"
                          tabIndex={-1}
                          aria-label={`Bring the ${LABELS[key]} post forward`}
                          onClick={() => setPlatform(key)}
                          className="sh-peek-hit"
                        />
                      )}
                    </motion.div>
                  </div>
                );
              })}

              {panel && (
                <StageDock
                  panel={panel}
                  platformLabel={LABELS[platform]}
                  postText={postText}
                  onClose={() => setPanel(null)}
                />
              )}
            </div>

            <p className="sh-adapt">
              <Sparkles aria-hidden="true" className="h-3.5 w-3.5 shrink-0" />
              <span>
                Adapted for {LABELS[platform]} —{" "}
                {platform === "twitter"
                  ? `${postText.length} of ${sunsetSocial.twitter.limit} characters, ${sunsetSocial.twitter.format}`
                  : platform === "linkedin"
                    ? sunsetSocial.linkedin.format
                    : sunsetSocial.instagram.format}
                .
              </span>
            </p>
            <p className="sh-demo">{demoNote}</p>
          </div>
        </div>
      </div>

      <NoiseToSignal />

      <div aria-hidden="true" className="sh-horizon" />
    </section>
  );
}
