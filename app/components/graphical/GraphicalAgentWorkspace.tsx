"use client";

import React, { useState, useEffect, useRef, useCallback } from "react";
import {
  Check,
  Cpu,
  Activity,
  Terminal,
  Sliders,
  Sparkles,
} from "lucide-react";

// Colors from the reference video
const COLOR_YELLOW = "#FDE047"; // conditioning (yellow)
const COLOR_PINK = "#F43F5E";   // noise (hot pink)
const COLOR_PURPLE = "#A855F7"; // sampler (purple)

function easeInOutCubic(x: number): number {
  return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
}

interface Point {
  x: number;
  y: number;
}

export default function GraphicalAgentWorkspace() {
  const sectionRef = useRef<HTMLElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const [isVisible, setIsVisible] = useState(false);
  const [isDesktop, setIsDesktop] = useState(false);
  const [prefersReducedMotion, setPrefersReducedMotion] = useState(false);

  useEffect(() => {
    const checkDesktop = () => setIsDesktop(window.innerWidth >= 1024);
    checkDesktop();
    window.addEventListener("resize", checkDesktop);
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    setPrefersReducedMotion(mq.matches);
    const onMq = (e: MediaQueryListEvent) => setPrefersReducedMotion(e.matches);
    mq.addEventListener("change", onMq);
    return () => {
      window.removeEventListener("resize", checkDesktop);
      mq.removeEventListener("change", onMq);
    };
  }, []);

  useEffect(() => {
    const el = sectionRef.current;
    if (!el) return;
    const observer = new IntersectionObserver(
      ([entry]) => setIsVisible(entry.isIntersecting),
      { rootMargin: "120px" },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  // Exact DOM port element references
  const sourcePortRef1 = useRef<HTMLDivElement>(null);
  const sourcePortRef2 = useRef<HTMLDivElement>(null);
  const sourcePortRef3 = useRef<HTMLDivElement>(null);
  const targetPortRef1 = useRef<HTMLDivElement>(null);
  const targetPortRef2 = useRef<HTMLDivElement>(null);
  const targetPortRef3 = useRef<HTMLDivElement>(null);

  // Measured coordinate points in container space
  const [portCoords, setPortCoords] = useState<{
    s1: Point;
    s2: Point;
    s3: Point;
    t1: Point;
    t2: Point;
    t3: Point;
  }>({
    s1: { x: 380, y: 195 },
    s2: { x: 270, y: 345 },
    s3: { x: 400, y: 480 },
    t1: { x: 610, y: 140 },
    t2: { x: 610, y: 220 },
    t3: { x: 610, y: 300 },
  });

  // Dynamically compute exact port center coordinates relative to container
  const updatePortPositions = useCallback(() => {
    if (!containerRef.current) return;
    const containerRect = containerRef.current.getBoundingClientRect();

    const getCenter = (el: HTMLElement | null, fallback: Point): Point => {
      if (!el) return fallback;
      const r = el.getBoundingClientRect();
      return {
        x: r.left + r.width / 2 - containerRect.left,
        y: r.top + r.height / 2 - containerRect.top,
      };
    };

    setPortCoords((prev) => ({
      s1: getCenter(sourcePortRef1.current, prev.s1),
      s2: getCenter(sourcePortRef2.current, prev.s2),
      s3: getCenter(sourcePortRef3.current, prev.s3),
      t1: getCenter(targetPortRef1.current, prev.t1),
      t2: getCenter(targetPortRef2.current, prev.t2),
      t3: getCenter(targetPortRef3.current, prev.t3),
    }));
  }, []);

  // Update on resize & mount
  useEffect(() => {
    updatePortPositions();
    const handleResize = () => updatePortPositions();
    window.addEventListener("resize", handleResize);

    // Initial check after paint
    const t = setTimeout(updatePortPositions, 100);
    return () => {
      window.removeEventListener("resize", handleResize);
      clearTimeout(t);
    };
  }, [updatePortPositions]);

  // Connection states
  const [connections, setConnections] = useState({
    c1: false,
    c2: false,
    c3: false,
  });

  // Current active wire being dragged by the cursor
  const [draggingWire, setDraggingWire] = useState<1 | 2 | 3 | null>(null);
  const [wireTip, setWireTip] = useState<Point>({ x: 0, y: 0 });
  const [sparkingTo, setSparkingTo] = useState<1 | 2 | 3 | null>(null);
  const [sparkTick, setSparkTick] = useState(0);

  // Virtual cursor position and opacity
  const [cursor, setCursor] = useState<{ x: number; y: number; opacity: number }>({
    x: 0,
    y: 0,
    opacity: 0,
  });

  // Continuous animation loop (8500ms cycle) — paused offscreen, on mobile, or reduced motion
  useEffect(() => {
    if (!isVisible || !isDesktop || prefersReducedMotion) {
      setConnections({ c1: true, c2: true, c3: true });
      setDraggingWire(null);
      setSparkingTo(null);
      return;
    }

    const start = performance.now();
    let animId: number;

    // Change-guards: the loop runs at rAF rate, but React state is only
    // written when a value actually changes (rounded to 1px for positions).
    // Without this, every frame re-renders the whole workspace subtree and
    // scroll janks while this section is on screen.
    let lastConnKey = "";
    let lastDrag: 1 | 2 | 3 | null = null;
    let lastSpark: 1 | 2 | 3 | null = null;
    let lastTipX = Number.NaN;
    let lastTipY = Number.NaN;
    let lastCurX = Number.NaN;
    let lastCurY = Number.NaN;
    let lastCurO = Number.NaN;

    const applyConnections = (c: { c1: boolean; c2: boolean; c3: boolean }) => {
      const key = `${c.c1 ? 1 : 0}${c.c2 ? 1 : 0}${c.c3 ? 1 : 0}`;
      if (key !== lastConnKey) {
        lastConnKey = key;
        setConnections(c);
      }
    };
    const applyDrag = (v: 1 | 2 | 3 | null) => {
      if (v !== lastDrag) {
        lastDrag = v;
        setDraggingWire(v);
      }
    };
    const applySpark = (v: 1 | 2 | 3 | null) => {
      if (v !== lastSpark) {
        lastSpark = v;
        setSparkingTo(v);
      }
    };
    const applyTip = (x: number, y: number) => {
      const rx = Math.round(x);
      const ry = Math.round(y);
      if (rx !== lastTipX || ry !== lastTipY) {
        lastTipX = rx;
        lastTipY = ry;
        setWireTip({ x: rx, y: ry });
      }
    };
    const applyCursor = (x: number, y: number, opacity: number) => {
      const rx = Math.round(x);
      const ry = Math.round(y);
      const ro = Math.round(opacity * 100) / 100;
      if (rx !== lastCurX || ry !== lastCurY || ro !== lastCurO) {
        lastCurX = rx;
        lastCurY = ry;
        lastCurO = ro;
        setCursor({ x: rx, y: ry, opacity: ro });
      }
    };

    const tickLoop = (now: number) => {
      const delta = (now - start) % 8500;

      const { s1, s2, s3, t1, t2, t3 } = portCoords;

      // PHASE 0 (0 - 300ms): Reset state, cursor moves to Port 1
      if (delta < 300) {
        applyConnections({ c1: false, c2: false, c3: false });
        applyDrag(null);
        applySpark(null);
        applyCursor(s1.x, s1.y, delta / 300);
      }
      // PHASE 1 (300 - 1600ms): Drag Wire 1 from s1 to t1
      else if (delta < 1600) {
        const t = (delta - 300) / 1300;
        const eased = easeInOutCubic(t);
        // wire tip moves from s1 toward t1 with slight offset
        const targetHoverX = t1.x - 22;
        const curX = s1.x + (targetHoverX - s1.x) * eased;
        const curY = s1.y + (t1.y - s1.y) * eased;

        applyDrag(1);
        applyTip(curX, curY);
        applyCursor(curX, curY, 1);

        // Spark in final 35% of trajectory
        applySpark(t > 0.65 ? 1 : null);
      }
      // PHASE 1 SNAP (1600 - 2000ms): Wire 1 locked! Cursor moves to Port 2
      else if (delta < 2000) {
        applyConnections({ c1: true, c2: false, c3: false });
        applyDrag(null);
        applySpark(null);
        const t = (delta - 1600) / 400;
        const curX = t1.x + (s2.x - t1.x) * t;
        const curY = t1.y + (s2.y - t1.y) * t;
        applyCursor(curX, curY, 1);
      }
      // PHASE 2 (2000 - 3300ms): Drag Wire 2 from s2 to t2
      else if (delta < 3300) {
        const t = (delta - 2000) / 1300;
        const eased = easeInOutCubic(t);
        const targetHoverX = t2.x - 22;
        const curX = s2.x + (targetHoverX - s2.x) * eased;
        const curY = s2.y + (t2.y - s2.y) * eased;

        applyDrag(2);
        applyTip(curX, curY);
        applyCursor(curX, curY, 1);

        applySpark(t > 0.65 ? 2 : null);
      }
      // PHASE 2 SNAP (3300 - 3700ms): Wire 2 locked! Cursor moves to Port 3
      else if (delta < 3700) {
        applyConnections({ c1: true, c2: true, c3: false });
        applyDrag(null);
        applySpark(null);
        const t = (delta - 3300) / 400;
        const curX = t2.x + (s3.x - t2.x) * t;
        const curY = t2.y + (s3.y - t2.y) * t;
        applyCursor(curX, curY, 1);
      }
      // PHASE 3 (3700 - 5000ms): Drag Wire 3 from s3 to t3
      else if (delta < 5000) {
        const t = (delta - 3700) / 1300;
        const eased = easeInOutCubic(t);
        const targetHoverX = t3.x - 22;
        const curX = s3.x + (targetHoverX - s3.x) * eased;
        const curY = s3.y + (t3.y - s3.y) * eased;

        applyDrag(3);
        applyTip(curX, curY);
        applyCursor(curX, curY, 1);

        applySpark(t > 0.65 ? 3 : null);
      }
      // PHASE 3 SNAP & ALL CONNECTED (5000 - 7600ms)
      else if (delta < 7600) {
        applyConnections({ c1: true, c2: true, c3: true });
        applyDrag(null);
        applySpark(null);
        const t = Math.min((delta - 5000) / 500, 1);
        applyCursor(t3.x + 35 * t, t3.y + 35 * t, 1 - t);
      }
      // PHASE 4 (7600 - 8500ms): Hold & Reset
      else {
        applyConnections({ c1: true, c2: true, c3: true });
        applyDrag(null);
        applySpark(null);
        applyCursor(s1.x, s1.y, 0);
      }

      animId = requestAnimationFrame(tickLoop);
    };

    animId = requestAnimationFrame(tickLoop);
    return () => cancelAnimationFrame(animId);
  }, [portCoords, isVisible, isDesktop, prefersReducedMotion]);

  // Jitter generator for high-voltage electric spark
  useEffect(() => {
    if (!sparkingTo) return;
    const interval = setInterval(() => {
      setSparkTick((t) => t + 1);
    }, 35);
    return () => clearInterval(interval);
  }, [sparkingTo]);

  // Generate jagged high-frequency lightning bolt path
  const getLightningPath = useCallback(
    (x1: number, y1: number, x2: number, y2: number) => {
      const segments = 6;
      const dx = (x2 - x1) / segments;
      const dy = (y2 - y1) / segments;
      const len = Math.hypot(x2 - x1, y2 - y1) || 1;
      const nx = -(y2 - y1) / len;
      const ny = (x2 - x1) / len;

      let d = `M ${x1.toFixed(1)} ${y1.toFixed(1)}`;
      for (let i = 1; i < segments; i++) {
        const seed = (sparkTick * 5 + i * 11) % 17;
        const offset = (seed / 17 - 0.5) * 16;
        const px = x1 + dx * i + nx * offset;
        const py = y1 + dy * i + ny * offset;
        d += ` L ${px.toFixed(1)} ${py.toFixed(1)}`;
      }
      d += ` L ${x2.toFixed(1)} ${y2.toFixed(1)}`;
      return d;
    },
    [sparkTick]
  );

  const { s1, s2, s3, t1, t2, t3 } = portCoords;
  const allConnected = connections.c1 && connections.c2 && connections.c3;

  return (
    <section
      id="workspace"
      ref={sectionRef}
      className="relative px-4 sm:px-8 py-16 sm:py-24 text-center overflow-hidden bg-white select-none"
    >
      <div className="max-w-[1240px] mx-auto">
        {/* Section Heading */}
        <h2 className="graphical-heading text-center text-[#171717] font-medium mb-3 text-2xl sm:text-4xl tracking-tight">
          From an idea to a ready-to-share post.
        </h2>
        <p className="text-sm sm:text-base text-[#737373] mb-8 sm:mb-12 max-w-[660px] mx-auto leading-relaxed">
          Pick a topic you care about, match your writing style, and create drafts formatted for LinkedIn (with X and Instagram coming soon).
        </p>

        {/* Mac Window Canvas Container */}
        <div className="rounded-2xl sm:rounded-3xl bg-[#0c0d12] border border-white/10 shadow-[0_24px_80px_rgba(0,0,0,0.5)] overflow-hidden text-left relative">
          {/* macOS Title Bar */}
          <div className="flex items-center justify-between px-4 sm:px-6 py-3 bg-[#13141a] border-b border-white/[0.08] select-none">
            {/* Window Controls */}
            <div className="flex items-center gap-2">
              <span className="w-3 h-3 rounded-full bg-[#FF5F56] border border-black/30" />
              <span className="w-3 h-3 rounded-full bg-[#FFBD2E] border border-black/30" />
              <span className="w-3 h-3 rounded-full bg-[#27C93F] border border-black/30" />
            </div>

            {/* Window Center Title */}
            <span className="text-xs sm:text-sm font-semibold text-zinc-300">
              SOCIQ Post Studio — Interactive Demo
            </span>

            {/* Live Pipeline Badge */}
            <div className="flex items-center gap-2">
              <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-mono bg-white/[0.06] text-zinc-400 border border-white/10">
                <span className="w-1.5 h-1.5 rounded-full bg-[#10B981] animate-pulse" />
                Demo Preview
              </span>
            </div>
          </div>

          {/* Mobile & Tablet Stacked Pipeline (< 1024px) */}
          <div
            className="lg:hidden p-4 sm:p-6 space-y-3 bg-[#0c0d12]"
            style={{
              backgroundImage: "radial-gradient(circle, #20232d 1.1px, transparent 1.1px)",
              backgroundSize: "24px 24px",
            }}
          >
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="rounded-2xl bg-[#15161c] border border-white/[0.08] p-4 text-white">
                <div className="flex items-center gap-2 mb-2">
                  <Terminal className="w-4 h-4 text-[#FDE047]" />
                  <span className="font-medium text-sm">1. Pick a Topic</span>
                </div>
                <p className="text-xs text-zinc-300 leading-relaxed">
                  Share an interesting project you worked on, a problem you solved, or a practical lesson you learned.
                </p>
              </div>
              <div className="rounded-2xl bg-[#15161c] border border-white/[0.08] p-4 text-white">
                <div className="flex items-center gap-2 mb-2">
                  <Activity className="w-4 h-4 text-[#F43F5E]" />
                  <span className="font-medium text-sm">2. Remove Clutter</span>
                </div>
                <p className="text-xs text-zinc-300 leading-relaxed">
                  Drops generic AI buzzwords and keeps the signal clear.
                </p>
              </div>
              <div className="rounded-2xl bg-[#15161c] border border-white/[0.08] p-4 text-white">
                <div className="flex items-center gap-2 mb-2">
                  <Sliders className="w-4 h-4 text-[#A855F7]" />
                  <span className="font-medium text-sm">3. Match Your Style</span>
                </div>
                <p className="text-xs text-zinc-300 leading-relaxed">
                  Writes how you actually speak, ready for your review.
                </p>
              </div>
            </div>

            <div className="rounded-2xl bg-[#15161c] border border-white/15 p-4 text-white flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <Cpu className="w-4 h-4 text-[#38BDF8]" />
                <span className="font-medium text-sm">Post Creator</span>
              </div>
              <div className="flex flex-wrap items-center gap-3 text-xs text-zinc-300 font-mono">
                <span className="inline-flex items-center gap-1.5">
                  <Check className="w-3.5 h-3.5 text-[#FDE047]" /> your idea
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <Check className="w-3.5 h-3.5 text-[#F43F5E]" /> clear words
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <Check className="w-3.5 h-3.5 text-[#A855F7]" /> your voice
                </span>
              </div>
            </div>
          </div>

          {/* Desktop Interactive Canvas Viewport (>= 1024px) */}
          <div
            ref={containerRef}
            className="hidden lg:block relative w-full h-[580px] bg-[#0c0d12] overflow-hidden select-none cursor-default"
            style={{
              backgroundImage: "radial-gradient(circle, #20232d 1.1px, transparent 1.1px)",
              backgroundSize: "24px 24px",
            }}
          >
            {/* SVG Wire Layer (Rendered in exact container pixel coordinate space) */}
            <svg
              className="absolute inset-0 w-full h-full pointer-events-none z-10"
              style={{ overflow: "visible" }}
            >
              <defs>
                <filter id="glow-y" x="-30%" y="-30%" width="160%" height="160%">
                  <feGaussianBlur stdDeviation="4" result="blur" />
                  <feMerge>
                    <feMergeNode in="blur" />
                    <feMergeNode in="SourceGraphic" />
                  </feMerge>
                </filter>
                <filter id="glow-p" x="-30%" y="-30%" width="160%" height="160%">
                  <feGaussianBlur stdDeviation="4" result="blur" />
                  <feMerge>
                    <feMergeNode in="blur" />
                    <feMergeNode in="SourceGraphic" />
                  </feMerge>
                </filter>
                <filter id="glow-v" x="-30%" y="-30%" width="160%" height="160%">
                  <feGaussianBlur stdDeviation="4" result="blur" />
                  <feMerge>
                    <feMergeNode in="blur" />
                    <feMergeNode in="SourceGraphic" />
                  </feMerge>
                </filter>
                <filter id="spark-filter" x="-40%" y="-40%" width="180%" height="180%">
                  <feGaussianBlur stdDeviation="2.5" result="blur" />
                  <feMerge>
                    <feMergeNode in="blur" />
                    <feMergeNode in="SourceGraphic" />
                  </feMerge>
                </filter>
              </defs>

              {/* WIRE 1: Good Ideas -> Conditioning (Yellow) */}
              {connections.c1 ? (
                <path
                  d={`M ${s1.x} ${s1.y} C ${s1.x + (t1.x - s1.x) * 0.45} ${s1.y}, ${t1.x - (t1.x - s1.x) * 0.45} ${t1.y}, ${t1.x} ${t1.y}`}
                  fill="none"
                  stroke={COLOR_YELLOW}
                  strokeWidth="3.4"
                  strokeLinecap="round"
                  filter="url(#glow-y)"
                />
              ) : draggingWire === 1 ? (
                <>
                  <path
                    d={`M ${s1.x} ${s1.y} C ${s1.x + (wireTip.x - s1.x) * 0.4} ${s1.y + 15}, ${wireTip.x - (wireTip.x - s1.x) * 0.4} ${wireTip.y}, ${wireTip.x} ${wireTip.y}`}
                    fill="none"
                    stroke="#FFFFFF"
                    strokeWidth="3.2"
                    strokeLinecap="round"
                  />
                  {sparkingTo === 1 && (
                    <path
                      d={getLightningPath(wireTip.x, wireTip.y, t1.x, t1.y)}
                      fill="none"
                      stroke={COLOR_YELLOW}
                      strokeWidth="2.8"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      filter="url(#spark-filter)"
                    />
                  )}
                </>
              ) : null}

              {/* WIRE 2: Filter Junk -> Noise (Pink) */}
              {connections.c2 ? (
                <path
                  d={`M ${s2.x} ${s2.y} C ${s2.x + (t2.x - s2.x) * 0.45} ${s2.y}, ${t2.x - (t2.x - s2.x) * 0.45} ${t2.y}, ${t2.x} ${t2.y}`}
                  fill="none"
                  stroke={COLOR_PINK}
                  strokeWidth="3.4"
                  strokeLinecap="round"
                  filter="url(#glow-p)"
                />
              ) : draggingWire === 2 ? (
                <>
                  <path
                    d={`M ${s2.x} ${s2.y} C ${s2.x + (wireTip.x - s2.x) * 0.4} ${s2.y + 15}, ${wireTip.x - (wireTip.x - s2.x) * 0.4} ${wireTip.y}, ${wireTip.x} ${wireTip.y}`}
                    fill="none"
                    stroke="#FFFFFF"
                    strokeWidth="3.2"
                    strokeLinecap="round"
                  />
                  {sparkingTo === 2 && (
                    <path
                      d={getLightningPath(wireTip.x, wireTip.y, t2.x, t2.y)}
                      fill="none"
                      stroke={COLOR_PINK}
                      strokeWidth="2.8"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      filter="url(#spark-filter)"
                    />
                  )}
                </>
              ) : null}

              {/* WIRE 3: Your Voice -> Sampler (Purple) */}
              {connections.c3 ? (
                <path
                  d={`M ${s3.x} ${s3.y} C ${s3.x + (t3.x - s3.x) * 0.45} ${s3.y}, ${t3.x - (t3.x - s3.x) * 0.45} ${t3.y}, ${t3.x} ${t3.y}`}
                  fill="none"
                  stroke={COLOR_PURPLE}
                  strokeWidth="3.4"
                  strokeLinecap="round"
                  filter="url(#glow-v)"
                />
              ) : draggingWire === 3 ? (
                <>
                  <path
                    d={`M ${s3.x} ${s3.y} C ${s3.x + (wireTip.x - s3.x) * 0.4} ${s3.y + 15}, ${wireTip.x - (wireTip.x - s3.x) * 0.4} ${wireTip.y}, ${wireTip.x} ${wireTip.y}`}
                    fill="none"
                    stroke="#FFFFFF"
                    strokeWidth="3.2"
                    strokeLinecap="round"
                  />
                  {sparkingTo === 3 && (
                    <path
                      d={getLightningPath(wireTip.x, wireTip.y, t3.x, t3.y)}
                      fill="none"
                      stroke={COLOR_PURPLE}
                      strokeWidth="2.8"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      filter="url(#spark-filter)"
                    />
                  )}
                </>
              ) : null}

              {/* Glowing Pulse Halo when sparking */}
              {sparkingTo === 1 && (
                <circle
                  cx={t1.x}
                  cy={t1.y}
                  r="14"
                  fill="none"
                  stroke={COLOR_YELLOW}
                  strokeWidth="1.8"
                  opacity="0.85"
                />
              )}
              {sparkingTo === 2 && (
                <circle
                  cx={t2.x}
                  cy={t2.y}
                  r="14"
                  fill="none"
                  stroke={COLOR_PINK}
                  strokeWidth="1.8"
                  opacity="0.85"
                />
              )}
              {sparkingTo === 3 && (
                <circle
                  cx={t3.x}
                  cy={t3.y}
                  r="14"
                  fill="none"
                  stroke={COLOR_PURPLE}
                  strokeWidth="1.8"
                  opacity="0.85"
                />
              )}
            </svg>

            {/* Virtual Cursor — Exact macOS Arrow Cursor */}
            <div
              className="absolute z-50 pointer-events-none transition-transform duration-75 ease-out"
              style={{
                left: `${cursor.x}px`,
                top: `${cursor.y}px`,
                opacity: cursor.opacity,
                transform: "translate(-2px, -2px)",
              }}
            >
              <svg
                className="w-5 h-5 drop-shadow-[0_2px_8px_rgba(0,0,0,0.9)] fill-white stroke-black stroke-[1.4]"
                viewBox="0 0 24 24"
              >
                <path d="M3 3l7 18 3-7 7-3L3 3z" />
              </svg>
            </div>

            {/* ========================================================= */}
            {/* NODE 1: FIND A TOPIC (Top-Left)                           */}
            {/* ========================================================= */}
            <div
              className="absolute rounded-[20px] bg-[#15161c] border border-white/[0.08] shadow-[0_16px_40px_rgba(0,0,0,0.6)] p-4 text-white z-20"
              style={{
                left: "40px",
                top: "40px",
                width: "320px",
                height: "175px",
              }}
            >
              {/* Header */}
              <div className="flex items-center justify-between mb-3 text-zinc-400">
                <div className="flex items-center gap-2">
                  <Terminal className="w-4 h-4 text-zinc-300" />
                  <span className="font-medium text-[13.5px] text-white">
                    1. Pick a Topic
                  </span>
                </div>
                {/* 6-dot drag icon */}
                <div className="grid grid-cols-2 gap-0.5 opacity-60">
                  <span className="w-1 h-1 rounded-full bg-zinc-400" />
                  <span className="w-1 h-1 rounded-full bg-zinc-400" />
                  <span className="w-1 h-1 rounded-full bg-zinc-400" />
                  <span className="w-1 h-1 rounded-full bg-zinc-400" />
                  <span className="w-1 h-1 rounded-full bg-zinc-400" />
                  <span className="w-1 h-1 rounded-full bg-zinc-400" />
                </div>
              </div>

              {/* Inset Text Container */}
              <div className="rounded-[12px] bg-[#0d0e13] border border-white/[0.06] p-3 text-[12px] text-zinc-300 leading-relaxed font-sans mb-3 h-[70px] overflow-hidden flex items-center">
                “Share an interesting project you worked on, a problem you solved, or a practical lesson you learned.”
              </div>

              {/* Output Port Row */}
              <div className="flex items-center justify-end gap-2.5 relative">
                <span className="text-[12px] text-zinc-400 font-mono">your idea</span>
                {/* Real DOM Port Dot */}
                <div
                  ref={sourcePortRef1}
                  className={`w-3.5 h-3.5 rounded-full ring-4 ring-[#15161c] transition-all ${
                    connections.c1
                      ? "bg-[#FDE047] shadow-[0_0_12px_#FDE047]"
                      : "bg-white"
                  }`}
                />
              </div>
            </div>

            {/* ========================================================= */}
            {/* NODE 2: REMOVE CLUTTER (Middle-Left)                      */}
            {/* ========================================================= */}
            <div
              className="absolute rounded-[20px] bg-[#15161c] border border-white/[0.08] shadow-[0_16px_40px_rgba(0,0,0,0.6)] p-4 text-white z-20"
              style={{
                left: "20px",
                top: "250px",
                width: "250px",
                height: "110px",
              }}
            >
              {/* Header */}
              <div className="flex items-center justify-between mb-2 text-zinc-400">
                <div className="flex items-center gap-2">
                  <Activity className="w-4 h-4 text-zinc-300" />
                  <span className="font-medium text-[13.5px] text-white">
                    2. Remove Clutter
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-0.5 opacity-60">
                  <span className="w-1 h-1 rounded-full bg-zinc-400" />
                  <span className="w-1 h-1 rounded-full bg-zinc-400" />
                  <span className="w-1 h-1 rounded-full bg-zinc-400" />
                  <span className="w-1 h-1 rounded-full bg-zinc-400" />
                  <span className="w-1 h-1 rounded-full bg-zinc-400" />
                  <span className="w-1 h-1 rounded-full bg-zinc-400" />
                </div>
              </div>

              {/* Inner value */}
              <div className="text-[12.5px] font-mono text-zinc-300 mb-2 pl-0.5">
                Drops generic AI buzzwords
              </div>

              {/* Output Port */}
              <div className="flex items-center justify-end gap-2.5 relative">
                <span className="text-[12px] text-zinc-400 font-mono">clear words</span>
                <div
                  ref={sourcePortRef2}
                  className={`w-3.5 h-3.5 rounded-full ring-4 ring-[#15161c] transition-all ${
                    connections.c2
                      ? "bg-[#F43F5E] shadow-[0_0_12px_#F43F5E]"
                      : "bg-white"
                  }`}
                />
              </div>
            </div>

            {/* ========================================================= */}
            {/* NODE 3: MATCH YOUR STYLE (Bottom-Left)                    */}
            {/* ========================================================= */}
            <div
              className="absolute rounded-[20px] bg-[#15161c] border border-white/[0.08] shadow-[0_16px_40px_rgba(0,0,0,0.6)] p-4 text-white z-20"
              style={{
                left: "110px",
                top: "400px",
                width: "280px",
                height: "110px",
              }}
            >
              {/* Header */}
              <div className="flex items-center justify-between mb-2 text-zinc-400">
                <div className="flex items-center gap-2">
                  <Sliders className="w-4 h-4 text-zinc-300" />
                  <span className="font-medium text-[13.5px] text-white">
                    3. Match Your Style
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-0.5 opacity-60">
                  <span className="w-1 h-1 rounded-full bg-zinc-400" />
                  <span className="w-1 h-1 rounded-full bg-zinc-400" />
                  <span className="w-1 h-1 rounded-full bg-zinc-400" />
                  <span className="w-1 h-1 rounded-full bg-zinc-400" />
                  <span className="w-1 h-1 rounded-full bg-zinc-400" />
                  <span className="w-1 h-1 rounded-full bg-zinc-400" />
                </div>
              </div>

              {/* Inner value */}
              <div className="text-[12.5px] font-mono text-zinc-300 mb-2 pl-0.5">
                Writes how you actually speak
              </div>

              {/* Output Port */}
              <div className="flex items-center justify-end gap-2.5 relative">
                <span className="text-[12px] text-zinc-400 font-mono">your voice</span>
                <div
                  ref={sourcePortRef3}
                  className={`w-3.5 h-3.5 rounded-full ring-4 ring-[#15161c] transition-all ${
                    connections.c3
                      ? "bg-[#A855F7] shadow-[0_0_12px_#A855F7]"
                      : "bg-white"
                  }`}
                />
              </div>
            </div>

            {/* ========================================================= */}
            {/* TARGET NODE: POST CREATOR (Right Side)                    */}
            {/* ========================================================= */}
            <div
              className={`absolute rounded-[20px] bg-[#15161c] border border-white/[0.08] shadow-[0_20px_50px_rgba(0,0,0,0.7)] text-white z-20 flex flex-col justify-between overflow-hidden transition-all duration-300 ${
                allConnected ? "ring-1 ring-white/20 shadow-[0_0_40px_rgba(56,189,248,0.15)]" : ""
              }`}
              style={{
                left: "600px",
                top: "40px",
                width: "330px",
                height: "440px",
              }}
            >
              {/* Left Edge Neon Glow Bloom matching connected ports */}
              <div className="absolute inset-y-0 left-0 w-24 pointer-events-none overflow-hidden">
                {connections.c1 && (
                  <div
                    className="absolute -left-6 top-[18%] w-20 h-24 rounded-full blur-xl pointer-events-none opacity-60"
                    style={{ backgroundColor: COLOR_YELLOW }}
                  />
                )}
                {connections.c2 && (
                  <div
                    className="absolute -left-6 top-[38%] w-20 h-24 rounded-full blur-xl pointer-events-none opacity-60"
                    style={{ backgroundColor: COLOR_PINK }}
                  />
                )}
                {connections.c3 && (
                  <div
                    className="absolute -left-6 top-[56%] w-20 h-24 rounded-full blur-xl pointer-events-none opacity-60"
                    style={{ backgroundColor: COLOR_PURPLE }}
                  />
                )}
              </div>

              {/* Processing Header */}
              <div className="p-4 pb-2 flex items-center justify-between text-zinc-400 relative z-10">
                <div className="flex items-center gap-2">
                  <Cpu className="w-4 h-4 text-zinc-300" />
                  <span className="font-medium text-[14px] text-white">
                    Post Creator
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-0.5 opacity-60">
                  <span className="w-1 h-1 rounded-full bg-zinc-400" />
                  <span className="w-1 h-1 rounded-full bg-zinc-400" />
                  <span className="w-1 h-1 rounded-full bg-zinc-400" />
                  <span className="w-1 h-1 rounded-full bg-zinc-400" />
                  <span className="w-1 h-1 rounded-full bg-zinc-400" />
                  <span className="w-1 h-1 rounded-full bg-zinc-400" />
                </div>
              </div>

              {/* Input Ports Vertical Stack */}
              <div className="px-4 py-4 space-y-9 relative z-10">
                {/* Port 1: Your Idea (Yellow) */}
                <div className="flex items-center justify-between text-xs">
                  <div className="flex items-center gap-3">
                    <div
                      ref={targetPortRef1}
                      className={`w-3.5 h-3.5 rounded-full ring-4 ring-[#15161c] transition-all ${
                        connections.c1
                          ? "bg-[#FDE047] shadow-[0_0_12px_#FDE047]"
                          : "bg-white"
                      }`}
                    />
                    <span className="text-[13px] text-zinc-200">your idea</span>
                  </div>
                  {connections.c1 && (
                    <Check className="w-4 h-4 font-bold" style={{ color: COLOR_YELLOW }} />
                  )}
                </div>

                {/* Port 2: Clear Words (Pink) */}
                <div className="flex items-center justify-between text-xs">
                  <div className="flex items-center gap-3">
                    <div
                      ref={targetPortRef2}
                      className={`w-3.5 h-3.5 rounded-full ring-4 ring-[#15161c] transition-all ${
                        connections.c2
                          ? "bg-[#F43F5E] shadow-[0_0_12px_#F43F5E]"
                          : "bg-white"
                      }`}
                    />
                    <span className="text-[13px] text-zinc-200">clear words</span>
                  </div>
                  {connections.c2 && (
                    <Check className="w-4 h-4 font-bold" style={{ color: COLOR_PINK }} />
                  )}
                </div>

                {/* Port 3: Your Voice (Purple) */}
                <div className="flex items-center justify-between text-xs">
                  <div className="flex items-center gap-3">
                    <div
                      ref={targetPortRef3}
                      className={`w-3.5 h-3.5 rounded-full ring-4 ring-[#15161c] transition-all ${
                        connections.c3
                          ? "bg-[#A855F7] shadow-[0_0_12px_#A855F7]"
                          : "bg-white"
                      }`}
                    />
                    <span className="text-[13px] text-zinc-200">your voice</span>
                  </div>
                  {connections.c3 && (
                    <Check className="w-4 h-4 font-bold" style={{ color: COLOR_PURPLE }} />
                  )}
                </div>
              </div>

              {/* Status Footer at Bottom of Processing Node */}
              <div className="p-4 pt-3 border-t border-white/[0.08] relative z-10">
                <div className="flex items-center gap-2 text-xs">
                  {allConnected ? (
                    <span className="flex items-center gap-2 text-[#38BDF8] font-medium">
                      <span className="w-2 h-2 rounded-full bg-[#38BDF8] shadow-[0_0_8px_#38BDF8] animate-pulse" />
                      <span>Ready to review & post</span>
                    </span>
                  ) : (
                    <span className="flex items-center gap-2 text-zinc-500 font-medium">
                      <span className="w-2 h-2 rounded-full bg-zinc-600" />
                      <span>Waiting for inputs...</span>
                    </span>
                  )}
                </div>
              </div>
            </div>

            {/* Bottom Status Ticker */}
            <div className="absolute bottom-3 inset-x-6 z-20 flex flex-col sm:flex-row items-center justify-between gap-2 p-2.5 rounded-xl bg-black/60 backdrop-blur-md border border-white/10 text-xs text-zinc-400">
              <div className="flex items-center gap-2 text-[11.5px]">
                <Sparkles className="w-3.5 h-3.5 text-[#FFC24B]" />
                <span>
                  {allConnected
                    ? "✨ Demo: One idea adapted into a ready-to-review LinkedIn draft."
                    : "Connecting your thoughts to ready-to-share posts..."}
                </span>
              </div>

              <div className="flex items-center gap-4 text-[11px] font-mono">
                <span className="flex items-center gap-1.5">
                  <span className={`w-1.5 h-1.5 rounded-full ${connections.c1 ? "bg-[#FDE047]" : "bg-zinc-600"}`} />
                  Idea
                </span>
                <span className="flex items-center gap-1.5">
                  <span className={`w-1.5 h-1.5 rounded-full ${connections.c2 ? "bg-[#F43F5E]" : "bg-zinc-600"}`} />
                  Clear
                </span>
                <span className="flex items-center gap-1.5">
                  <span className={`w-1.5 h-1.5 rounded-full ${connections.c3 ? "bg-[#A855F7]" : "bg-zinc-600"}`} />
                  Your Voice
                </span>
              </div>
            </div>
          </div>

          {/* Live Deliverables Output Drawer */}
          {allConnected && (
            <div className="p-5 sm:p-6 bg-[#101218] border-t border-white/10 text-white transition-opacity duration-300">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
                <div className="flex items-center gap-2">
                  <span className="px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider bg-[#10B981]/20 text-[#10B981] border border-[#10B981]/30">
                    Ready for Review
                  </span>
                  <h3 className="text-sm font-semibold text-zinc-200">
                    Sample Drafts: “Why fixing a bug in one line took an entire hour”
                  </h3>
                </div>
                <div className="flex items-center gap-2 text-xs text-zinc-400 font-mono">
                  <span>Drafting: <strong className="text-white">1 min</strong></span>
                  <span>•</span>
                  <span>Tone: <strong className="text-[#FFC24B]">Your own</strong></span>
                </div>
              </div>

              {/* Platform Outputs (LinkedIn Active; X & Instagram Coming Soon) */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                <div className="p-3 rounded-xl bg-white/[0.04] border border-white/15 hover:border-white/25 transition-colors">
                  <div className="flex items-center justify-between mb-1.5 text-xs">
                    <span className="font-bold text-[#5BA3EC]">LinkedIn Post</span>
                    <span className="text-[10px] font-mono text-emerald-400">Active today</span>
                  </div>
                  <p className="text-[11.5px] text-zinc-300 line-clamp-2 leading-relaxed">
                    “I spent an hour debugging an issue today. The fix was just one line of code. Understanding why it worked took much longer. Here is what I learned...”
                  </p>
                </div>

                <div className="p-3 rounded-xl bg-white/[0.03] border border-white/8 opacity-80">
                  <div className="flex items-center justify-between mb-1.5 text-xs">
                    <span className="font-bold text-white">X / Twitter</span>
                    <span className="text-[10px] font-mono text-zinc-400">Coming soon</span>
                  </div>
                  <p className="text-[11.5px] text-zinc-400 line-clamp-2 leading-relaxed">
                    “One line of code fixed my bug today, but took an hour to understand. The best lessons always come from fixing things that broke.”
                  </p>
                </div>

                <div className="p-3 rounded-xl bg-white/[0.03] border border-white/8 opacity-80">
                  <div className="flex items-center justify-between mb-1.5 text-xs">
                    <span className="font-bold text-[#FF9DBE]">Instagram Slide</span>
                    <span className="text-[10px] font-mono text-zinc-400">Coming soon</span>
                  </div>
                  <p className="text-[11.5px] text-zinc-400 line-clamp-2 leading-relaxed">
                    “Why the smallest code fixes often teach you the biggest lessons. Slide to read what happened.”
                  </p>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
