"use client";

import React, { useEffect, useRef, useState } from "react";
import { FOUNDER_IMAGE_SRC } from "./founderImage";

/*
 * Dream section motion — rebuilt around CSS offset-path.
 *
 * Purpose (animate gate): Explanation + Delight on a rare/first-view
 * marketing surface — hearts pour in from the left, likes/stars pour out
 * to the right, i.e. raw reactions become a post that sounds like you.
 *
 * Implementation choices:
 * - Tiles ride the hidden SVG paths via JS arc-length motion
 *   (getPointAtLength): uniform speed in every browser (CSS offset-path
 *   animation breaks mid-path in Safari/Firefox), no trough bunching.
 * - Transform/opacity animate; tile colour is keyframed by offset-distance
 *   so the spatial gradient stays fixed while tiles flow through it.
 * - Entrance starts at scale(0.98), never 0.
 * - Strong ease-out cubic-bezier(0.23, 1, 0.32, 1) for entrances.
 * - Reduced motion: flow/bobs stop, tiles rest spread along the path.
 * - Offscreen: animation-play-state paused via [data-dream-visible].
 * - If offset-path is unsupported, tiles fall back to static spline-less
 *   positions along the path ends (left/top inline styles, overridden
 *   under @supports) so the section still reads correctly.
 */

// Control points (stage coords are derived: stage is 1280x640, x' = x + 640).
const leftPoints = [
  { x: -630, y: 235 },
  { x: -565, y: 315 },
  { x: -505, y: 410 },
  { x: -455, y: 495 },
  { x: -400, y: 540 },
  { x: -345, y: 530 },
  { x: -305, y: 455 },
  { x: -278, y: 350 },
  { x: -258, y: 240 },
  { x: -232, y: 172 },
  { x: -198, y: 196 },
];

const rightPoints = [
  { x: 195, y: 200 },
  { x: 255, y: 160 },
  { x: 340, y: 165 },
  { x: 425, y: 205 },
  { x: 495, y: 275 },
  { x: 545, y: 365 },
  { x: 575, y: 460 },
  { x: 595, y: 550 },
  { x: 610, y: 625 },
];

/** Catmull-Rom -> cubic bezier path string in stage coordinates. */
function smoothStagePath(points: { x: number; y: number }[]) {
  const pts = points.map((p) => ({ x: p.x + 640, y: p.y }));
  let d = `M ${pts[0].x} ${pts[0].y}`;
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[Math.max(0, i - 1)];
    const p1 = pts[i];
    const p2 = pts[i + 1];
    const p3 = pts[Math.min(pts.length - 1, i + 2)];
    const c1x = p1.x + (p2.x - p0.x) / 6;
    const c1y = p1.y + (p2.y - p0.y) / 6;
    const c2x = p2.x - (p3.x - p1.x) / 6;
    const c2y = p2.y - (p3.y - p1.y) / 6;
    d += ` C ${c1x.toFixed(1)} ${c1y.toFixed(1)}, ${c2x.toFixed(1)} ${c2y.toFixed(1)}, ${p2.x} ${p2.y}`;
  }
  return d;
}

const LEFT_PATH = smoothStagePath(leftPoints);
const RIGHT_PATH = smoothStagePath(rightPoints);

// ~35-39px spacing along the curved paths with 42px tiles: a continuous
// overlapping chain with no daylight gaps.
const LEFT_COUNT = 27;
const RIGHT_COUNT = 21;
// Constant flow speed ~55px/s (path lengths ≈ 950px / 820px).
const LEFT_DURATION = 17;
const RIGHT_DURATION = 15;

function leftColor(frac: number, i: number) {
  const wave = Math.sin((i / 7) * Math.PI * 2) * 4;
  const hue = Math.round(262 + frac * 78);
  const lightness = Math.round(66 - frac * 14 + wave);
  return `hsl(${hue}, 88%, ${lightness}%)`;
}

function rightColor(frac: number, i: number) {
  const wave = Math.sin((i / 7) * Math.PI * 2 + 1) * 3.5;
  const hue = Math.round(148 - frac * 108);
  const lightness = Math.round(47 + frac * 7 + wave);
  return `hsl(${hue}, ${Math.round(84 + frac * 10)}%, ${lightness}%)`;
}

/** Spatial gradient: colour is a function of path position u (0..1), so the
 * gradient stays fixed in space while tiles flow through it. */
function leftSpatialColor(u: number) {
  return `hsl(${Math.round(262 + u * 78)}, ${Math.round(88 + u * 7)}%, ${Math.round(68 - u * 13)}%)`;
}
function rightSpatialColor(u: number) {
  return `hsl(${Math.round(148 - u * 108)}, ${Math.round(84 + u * 11)}%, ${Math.round(47 + u * 7)}%)`;
}

function HeartIcon() {
  return (
    <svg className="h-5 w-5 fill-white drop-shadow-[0_1.5px_2px_rgba(0,0,0,0.25)]" viewBox="0 0 24 24">
      <path d="M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z" />
    </svg>
  );
}

function ThumbIcon() {
  return (
    <svg className="h-5 w-5 fill-white drop-shadow-[0_1.5px_2px_rgba(0,0,0,0.25)]" viewBox="0 0 24 24">
      <path d="M1 21h4V9H1v12zm22-11c0-1.1-.9-2-2-2h-6.31l.95-4.57.03-.32c0-.41-.17-.79-.44-1.06L14.17 1 7.59 7.59C7.22 7.95 7 8.45 7 9v10c0 1.1.9 2 2 2h9c.83 0 1.54-.5 1.84-1.22l3.02-7.05c.09-.23.14-.47.14-.73v-2z" />
    </svg>
  );
}

function StarIcon() {
  return (
    <svg className="h-5 w-5 fill-white drop-shadow-[0_1.5px_2px_rgba(0,0,0,0.25)]" viewBox="0 0 24 24">
      <path d="M12 17.27L18.18 21l-1.64-7.03L22 9.24l-7.19-.61L12 2 9.19 8.63 2 9.24l5.46 4.73L5.82 21z" />
    </svg>
  );
}

export default function GraphicalDreamSection() {
  const sectionRef = useRef<HTMLElement>(null);
  const parallaxRef = useRef<HTMLDivElement>(null);
  const parallaxRafRef = useRef<number | null>(null);
  const leftPathRef = useRef<SVGPathElement>(null);
  const rightPathRef = useRef<SVGPathElement>(null);
  const leftTilesRef = useRef<HTMLDivElement>(null);
  const rightTilesRef = useRef<HTMLDivElement>(null);
  const flowProgressRef = useRef({ left: 0, right: 0 });
  const [isVisible, setIsVisible] = useState(false);
  const [hasEntered, setHasEntered] = useState(false);

  // Enable entrance styling only after mount (content stays visible if JS fails),
  // and pause the CSS flow while the section is offscreen.
  useEffect(() => {
    const el = sectionRef.current;
    if (!el) return;
    el.dataset.dreamAnim = "true";
    const observer = new IntersectionObserver(
      ([entry]) => {
        setIsVisible(entry.isIntersecting);
        if (entry.isIntersecting) setHasEntered(true);
      },
      { rootMargin: "100px" },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  // Ribbon flow: JS arc-length motion along the hidden SVG paths.
  // (CSS offset-path animation breaks mid-path in Safari/Firefox, so tiles
  // are positioned per-frame with transform + background-color only —
  // uniform speed via getPointAtLength, no bunching, works everywhere.)
  useEffect(() => {
    const leftPath = leftPathRef.current;
    const rightPath = rightPathRef.current;
    const leftNodes = leftTilesRef.current?.children;
    const rightNodes = rightTilesRef.current?.children;
    if (!leftPath || !rightPath || !leftNodes || !rightNodes) return;

    const leftLen = leftPath.getTotalLength();
    const rightLen = rightPath.getTotalLength();

    // Quantized write caches: background-color forces paint, so only write
    // it when the colour step (1/200 of the path) actually changes, and
    // opacity only when it moves by >= 0.02. Transform stays per-frame.
    const lastColorStep = { left: new Int16Array(LEFT_COUNT).fill(-1), right: new Int16Array(RIGHT_COUNT).fill(-1) };
    const lastOpacity = { left: new Float32Array(LEFT_COUNT).fill(-1), right: new Float32Array(RIGHT_COUNT).fill(-1) };

    const placeArc = (
      path: SVGPathElement,
      len: number,
      nodes: HTMLCollection,
      count: number,
      progress: number,
      colorFor: (u: number) => string,
      cache: { steps: Int16Array; opacities: Float32Array },
    ) => {
      for (let i = 0; i < count; i++) {
        const node = nodes[i] as HTMLElement | undefined;
        if (!node) continue;
        const u = (i / count + progress) % 1;
        const pt = path.getPointAtLength(u * len);
        node.style.transform = `translate3d(${pt.x.toFixed(1)}px, ${pt.y.toFixed(1)}px, 0)`;
        const step = Math.round(u * 200);
        if (step !== cache.steps[i]) {
          cache.steps[i] = step;
          node.style.backgroundColor = colorFor(step / 200);
        }
        const fade = u < 0.08 ? u / 0.08 : u > 0.92 ? (1 - u) / 0.08 : 1;
        if (Math.abs(fade - cache.opacities[i]) >= 0.02) {
          cache.opacities[i] = fade;
          node.style.opacity = fade.toFixed(3);
        }
      }
    };

    const placeAll = () => {
      placeArc(leftPath, leftLen, leftNodes, LEFT_COUNT, flowProgressRef.current.left, leftSpatialColor, {
        steps: lastColorStep.left,
        opacities: lastOpacity.left,
      });
      placeArc(rightPath, rightLen, rightNodes, RIGHT_COUNT, flowProgressRef.current.right, rightSpatialColor, {
        steps: lastColorStep.right,
        opacities: lastOpacity.right,
      });
    };

    // Correct static spread immediately (also the reduced-motion end state).
    placeAll();

    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (!isVisible || reduced || window.innerWidth < 640) return;

    let rafId = 0;
    let last: number | null = null;
    const tick = (ts: number) => {
      if (last === null) last = ts;
      const dt = Math.min(0.05, (ts - last) / 1000);
      last = ts;
      flowProgressRef.current.left = (flowProgressRef.current.left + dt / LEFT_DURATION) % 1;
      flowProgressRef.current.right = (flowProgressRef.current.right + dt / RIGHT_DURATION) % 1;
      placeAll();
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [isVisible]);

  // Subtle pointer parallax on the ribbons (marketing surface, fine pointers
  // only), rAF-throttled so style writes happen at most once per frame.
  const handlePointerMove = (event: React.MouseEvent) => {
    if (parallaxRafRef.current !== null) return;
    const { clientX, clientY } = event;
    parallaxRafRef.current = requestAnimationFrame(() => {
      parallaxRafRef.current = null;
      const wrap = parallaxRef.current;
      if (!wrap || !sectionRef.current) return;
      if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
      if (!window.matchMedia("(hover: hover) and (pointer: fine)").matches) return;
      const rect = sectionRef.current.getBoundingClientRect();
      const nx = ((clientX - rect.left) / rect.width - 0.5) * 2;
      const ny = ((clientY - rect.top) / rect.height - 0.5) * 2;
      wrap.style.transform = `translate3d(${(nx * 7).toFixed(1)}px, ${(ny * 5).toFixed(1)}px, 0)`;
    });
  };

  const renderTiles = (
    points: { x: number; y: number }[],
    count: number,
    colorFor: (frac: number, i: number) => string,
    kind: "heart" | "like",
  ) =>
    Array.from({ length: count }).map((_, i) => {
      const frac = i / (count - 1);
      const size = 42;
      const half = size / 2;
      // Subtle per-tile brightness wave so the stream's motion stays readable
      // without oversized "hero" tiles.
      const brightness = 1 + 0.07 * Math.sin((i / 7) * Math.PI * 2);
      // Initial (pre-JS / SSR) position near the path; the flow effect
      // repositions every tile along the real SVG path on mount.
      const pt = points[Math.min(points.length - 1, Math.round(frac * (points.length - 1)))];
      return (
        <div
          key={`${kind}-${i}`}
          aria-hidden="true"
          className="dream-tile flex items-center justify-center rounded-[10px] border border-white/50"
          style={
            {
              left: 0,
              top: 0,
              width: `${size}px`,
              height: `${size}px`,
              marginLeft: `${-half}px`,
              marginTop: `${-half}px`,
              zIndex: i + 1,
              transform: `translate3d(${pt.x + 640}px, ${pt.y}px, 0)`,
              boxShadow:
                "0 7px 16px -2px rgba(0,0,0,0.20), 0 2px 4px rgba(0,0,0,0.10)",
              backgroundColor: colorFor(frac, i),
              filter: `brightness(${brightness.toFixed(3)})`,
            } as React.CSSProperties
          }
        >
          {kind === "heart" ? <HeartIcon /> : i % 2 === 0 ? <ThumbIcon /> : <StarIcon />}
        </div>
      );
    });

  return (
    <section
      ref={sectionRef}
      data-dream-entered={hasEntered}
      data-dream-visible={isVisible}
      onMouseMove={handlePointerMove}
      className="relative w-full pt-12 sm:pt-16 pb-16 sm:pb-24 px-4 sm:px-8 overflow-hidden select-none bg-white"
    >
      {/* 1. Pill Badge: "THE DREAM" */}
      <div className="flex justify-center mb-8 sm:mb-12 relative z-20">
        <div className="inline-flex items-center px-4 py-1.5 rounded-full border border-black/15 bg-white/90 backdrop-blur-md shadow-[0_2px_8px_rgba(0,0,0,0.04)] text-xs font-mono tracking-[0.2em] uppercase text-zinc-600 font-semibold">
          THE DREAM
        </div>
      </div>

      {/* Mobile reaction ticker (<640px the arcs are hidden; the flow still reads) */}
      <div className="sm:hidden relative z-10 mb-8 overflow-hidden" aria-hidden="true">
        <div className="dream-marquee-track flex w-max items-center gap-2.5 pr-2.5">
          {[0, 1].map((copy) => (
            <div key={copy} className="flex items-center gap-2.5">
              {Array.from({ length: 12 }).map((_, i) => {
                const heart = i % 2 === 0;
                return (
                  <span
                    key={i}
                    className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-[9px] border border-white/50 shadow-[0_6px_14px_-2px_rgba(0,0,0,0.22)] ${i % 7 === 3 ? "scale-125 ring-2 ring-white/80" : ""}`}
                    style={{
                      backgroundColor: heart ? leftColor(i / 11, i) : rightColor(i / 11, i),
                    }}
                  >
                    {heart ? <HeartIcon /> : <ThumbIcon />}
                  </span>
                );
              })}
            </div>
          ))}
        </div>
      </div>

      {/* 2. Main Visual Canvas */}
      <div className="relative max-w-[1360px] mx-auto min-h-0 sm:min-h-[720px] flex items-center justify-center">
        {/* =================================================================== */}
        {/* SERPENTINE RIBBONS: JS ARC-LENGTH FLOW ALONG SVG PATHS (hearts in, likes out) */}
        {/* =================================================================== */}
        <div
          className="dream-stage hidden sm:block absolute inset-0 z-10 pointer-events-none overflow-visible"
          aria-hidden="true"
        >
          <div className="absolute left-1/2 top-1/2 h-[640px] w-[1280px] -translate-x-1/2 -translate-y-1/2">
            <div
              ref={parallaxRef}
              className="absolute inset-0 transition-transform duration-300 ease-out"
            >
              {/* Hidden measuring paths (arc-length motion source of truth). */}
              <svg
                className="absolute inset-0 h-[640px] w-[1280px] overflow-visible"
                viewBox="0 0 1280 640"
                aria-hidden="true"
              >
                <path ref={leftPathRef} d={LEFT_PATH} fill="none" stroke="none" />
                <path ref={rightPathRef} d={RIGHT_PATH} fill="none" stroke="none" />
              </svg>
              <div ref={leftTilesRef} className="absolute inset-0">
                {renderTiles(leftPoints, LEFT_COUNT, leftColor, "heart")}
              </div>
              <div ref={rightTilesRef} className="absolute inset-0">
                {renderTiles(rightPoints, RIGHT_COUNT, rightColor, "like")}
              </div>
            </div>
          </div>
        </div>

        {/* =================================================================== */}
        {/* RETRO CULTURE STICKERS (AOL, Among Us, Macintosh, Cat) — CSS bob    */}
        {/* =================================================================== */}

        <div
          className="hidden sm:block absolute z-40"
          style={{ left: "calc(50% - 252px)", top: "36px" }}
          aria-hidden="true"
        >
          <div className="dream-sticker-inner h-16 w-16 rounded-xl border border-black/10 bg-white p-1 shadow-[0_12px_28px_rgba(0,0,0,0.18)] sm:h-18 sm:w-18">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/dream/cat_crop.png" alt="" className="h-full w-full rounded-lg object-cover" />
          </div>
        </div>

        <div
          className="hidden sm:block absolute z-40"
          style={{ left: "calc(50% - 430px)", top: "460px" }}
          aria-hidden="true"
        >
          <div className="dream-sticker-inner h-18 w-14 drop-shadow-[0_12px_24px_rgba(0,0,0,0.25)]">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/dream/amongus_alpha.png" alt="" className="h-full w-full object-contain" />
          </div>
        </div>

        <div
          className="hidden sm:block absolute z-40"
          style={{ left: "calc(50% + 240px)", top: "95px" }}
          aria-hidden="true"
        >
          <div className="dream-sticker-inner flex items-center gap-2.5 rounded-lg border-2 border-white bg-[#0A1A78] px-3.5 py-2.5 text-white shadow-[0_18px_40px_rgba(10,26,120,0.35)]">
            <div className="flex h-6 w-6 items-center justify-center rounded bg-yellow-400 text-xs font-bold text-black shadow-xs">
              📬
            </div>
            <div className="text-left font-sans">
              <p className="text-[11.5px] font-bold leading-tight tracking-tight text-white">
                Ready to share!
              </p>
              <p className="font-mono text-[9px] text-zinc-300">LinkedIn Ready</p>
            </div>
            <span className="ml-1 text-xs text-white drop-shadow-xs">↖</span>
          </div>
        </div>

        <div
          className="hidden sm:block absolute z-40"
          style={{ left: "calc(50% + 340px)", top: "510px" }}
          aria-hidden="true"
        >
          <div className="dream-sticker-inner h-22 w-20 drop-shadow-[0_16px_30px_rgba(0,0,0,0.22)]">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/dream/mac_alpha.png" alt="" className="h-full w-full object-contain" />
          </div>
        </div>

        {/* =================================================================== */}
        {/* CENTERPIECE: EXACT MACOS RETRO NOTES WINDOW (z-30 IN FRONT)         */}
        {/* =================================================================== */}
        <div className="dream-note relative z-30 w-full max-w-[450px] mx-auto px-3 sm:px-0">
          <div className="relative rounded-2xl overflow-hidden bg-white border border-black/15 shadow-[0_30px_90px_-10px_rgba(0,0,0,0.22),0_12px_30px_-5px_rgba(0,0,0,0.1)] text-left transition-transform duration-300 hover:scale-[1.01]">
            {/* Retro macOS Notes Header Bar */}
            <div className="px-4 py-3 bg-[#EAE4BD] border-b border-[#D6CF9C] flex items-center justify-between">
              {/* Traffic Lights */}
              <div className="flex items-center gap-2">
                <span className="w-3 h-3 rounded-full bg-[#FF5F56] border border-[#E0443E] shadow-inner" />
                <span className="w-3 h-3 rounded-full bg-[#FFBD2E] border border-[#DEA123] shadow-inner" />
                <span className="w-3 h-3 rounded-full bg-[#27C93F] border border-[#1AAB29] shadow-inner" />
              </div>

              {/* Title with yellow folder icon */}
              <div className="flex items-center gap-1.5 text-xs text-[#5A5640] font-medium tracking-tight">
                <span className="text-sm">📁</span>
                <span>notes</span>
              </div>

              <div className="w-12" />
            </div>

            {/* Document Body: Crisp paper with founder manifesto */}
            <div className="p-6 sm:p-7 space-y-4 bg-[#FFFFFF] text-[#292929] text-[14px] sm:text-[15px] leading-relaxed font-sans">
              <p className="font-normal">
                Everyone has good ideas and interesting stories from their work, but turning them into social posts takes too much time.
              </p>

              <p className="font-normal">
                Most AI tools give you generic, robot-sounding text that nobody wants to read.
              </p>

              <p className="font-normal">
                We built SOCIQ to take what you actually worked on, learned, or built today, and help you{" "}
                <mark className="dream-highlight text-black px-1.5 py-0.5 rounded-[2px] font-medium leading-none not-italic">
                  turn it into clear posts that sound genuinely like you.
                </mark>
              </p>

              <p className="font-normal">
                One good idea, ready to share on LinkedIn in minutes — with X and Instagram coming soon.
              </p>

              <p className="font-normal">
                Try it out and see what you think.
                <span className="inline-block w-[1.5px] h-[16px] bg-zinc-900 ml-1 animate-pulse motion-reduce:animate-none align-middle" />
              </p>

              {/* Founder Sign-off (Rahul Kumar, founder + handcrafted signature) */}
              <div className="pt-5 mt-4 border-t border-black/8 flex items-end justify-between">
                {/* Founder Info */}
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-full overflow-hidden border border-black/10 shadow-xs bg-zinc-100 shrink-0">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={FOUNDER_IMAGE_SRC}
                      alt="Rahul Kumar"
                      className="w-full h-full object-cover"
                    />
                  </div>
                  <div className="text-left leading-tight">
                    <p className="font-bold text-[14px] text-zinc-900 tracking-tight">Rahul Kumar,</p>
                    <p className="text-xs text-zinc-500 font-mono">founder</p>
                  </div>
                </div>

                {/* Hand-drawn marker logo signature "sociq" with dynamic underline */}
                <div className="text-right">
                  <svg
                    viewBox="0 0 140 48"
                    className="w-28 sm:w-32 h-auto select-none inline-block transform -rotate-2"
                  >
                    <text
                      x="8"
                      y="26"
                      fontFamily="var(--font-plus-jakarta), cursive, sans-serif"
                      fontSize="24"
                      fontWeight="900"
                      fontStyle="italic"
                      fill="#18181B"
                      letterSpacing="-0.04em"
                    >
                      sociq
                    </text>
                    <path
                      className="dream-sig"
                      pathLength={100}
                      d="M 6 34 Q 45 32, 85 35 T 132 33"
                      stroke="#18181B"
                      strokeWidth="3.2"
                      strokeLinecap="round"
                      fill="none"
                    />
                  </svg>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
