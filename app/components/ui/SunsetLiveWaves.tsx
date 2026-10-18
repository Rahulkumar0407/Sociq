"use client";

import React, { useEffect, useRef } from "react";

interface SunsetLiveWavesProps {
  className?: string;
  style?: React.CSSProperties;
  mode?: "waves" | "bubbles" | "both";
  intensity?: "subtle" | "vibrant" | "hero";
  speed?: number;
}

export default function SunsetLiveWaves({
  className = "",
  style = {},
  mode = "both",
  intensity = "vibrant",
  speed = 1.0,
}: SunsetLiveWavesProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    const container = containerRef.current;
    if (!canvas || !container) return;

    const ctx = canvas.getContext("2d", { alpha: false });
    if (!ctx) return;

    let animationFrameId: number;
    let isVisible = true;
    let width = 0;
    let height = 0;
    let time = 0;

    // Handle high-DPI retina screens and resizing
    const resize = () => {
      const rect = container.getBoundingClientRect();
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      width = Math.round(rect.width);
      height = Math.round(rect.height);

      if (width <= 0 || height <= 0) return;

      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(container);

    // Pause when scrolled out of view
    const io = new IntersectionObserver(([entry]) => {
      isVisible = entry.isIntersecting;
    });
    io.observe(container);

    // Color definitions from Sunset Bands palette
    // Stops: #FFF1CF (Cream), #F8B500 (Gold), #EB6101 (Orange), #824880 (Plum), #1C0A19 (Deep Obsidian Plum)
    const baseGradStops = [
      { offset: 0.0, color: "#2B0F24" }, // Rich Sunset Plum
      { offset: 0.35, color: "#481636" }, // Deep Wine
      { offset: 0.65, color: "#6A1F45" }, // Radiant Velvet Crimson
      { offset: 0.85, color: "#3B1028" }, // Deep Sunset
      { offset: 1.0, color: "#180614" },  // Deep Obsidian Plum
    ];

    // Bubbles definition
    const bubbles = [
      { x: 0.2, y: 0.3, r: 160, vx: 0.25, vy: 0.35, color: "rgba(248, 181, 0, 0.45)", blurColor: "rgba(248, 181, 0, 0)" }, // Gold
      { x: 0.75, y: 0.25, r: 210, vx: -0.2, vy: 0.3, color: "rgba(235, 97, 1, 0.48)", blurColor: "rgba(235, 97, 1, 0)" },  // Solar Orange
      { x: 0.45, y: 0.65, r: 240, vx: 0.3, vy: -0.22, color: "rgba(130, 72, 128, 0.55)", blurColor: "rgba(130, 72, 128, 0)" }, // Sunset Plum
      { x: 0.85, y: 0.7, r: 180, vx: -0.28, vy: -0.32, color: "rgba(255, 241, 207, 0.38)", blurColor: "rgba(255, 241, 207, 0)" }, // Cream Ivory
      { x: 0.15, y: 0.8, r: 190, vx: 0.22, vy: -0.28, color: "rgba(248, 181, 0, 0.4)", blurColor: "rgba(248, 181, 0, 0)" },   // Gold
      { x: 0.6, y: 0.45, r: 150, vx: -0.18, vy: 0.25, color: "rgba(235, 97, 1, 0.42)", blurColor: "rgba(235, 97, 1, 0)" },    // Orange
    ];

    const opacityMult = intensity === "vibrant" ? 1.0 : intensity === "hero" ? 1.25 : 0.65;

    let lastTimestamp = performance.now();

    const render = (timestamp: number) => {
      const dt = Math.min(0.1, (timestamp - lastTimestamp) / 1000);
      lastTimestamp = timestamp;

      if (!isVisible || width <= 0 || height <= 0) {
        animationFrameId = requestAnimationFrame(render);
        return;
      }

      time += dt * speed;

      // 1. Draw Rich Radiant Sunset Base Gradient
      const baseGrad = ctx.createLinearGradient(0, 0, width * 0.8, height);
      for (const stop of baseGradStops) {
        baseGrad.addColorStop(stop.offset, stop.color);
      }
      ctx.fillStyle = baseGrad;
      ctx.fillRect(0, 0, width, height);

      // 2. Draw Floating Glowing Ambient Bubbles
      if (mode === "bubbles" || mode === "both") {
        ctx.save();
        ctx.globalCompositeOperation = "screen";

        for (let i = 0; i < bubbles.length; i++) {
          const b = bubbles[i];
          const curX = ((b.x * width + Math.sin(time * b.vx + i * 1.5) * (width * 0.18)) % width + width) % width;
          const curY = ((b.y * height + Math.cos(time * b.vy + i * 2.1) * (height * 0.18)) % height + height) % height;
          const curR = b.r * (0.85 + Math.sin(time * 0.8 + i) * 0.18);

          const radGrad = ctx.createRadialGradient(curX, curY, 0, curX, curY, curR);
          radGrad.addColorStop(0, b.color);
          radGrad.addColorStop(0.5, b.color.replace(/[\d\.]+\)$/, `${(0.25 * opacityMult).toFixed(2)})`));
          radGrad.addColorStop(1, b.blurColor);

          ctx.fillStyle = radGrad;
          ctx.beginPath();
          ctx.arc(curX, curY, curR, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }

      // 3. Draw Undulating Continuous Sunset Color Waves
      if (mode === "waves" || mode === "both") {
        ctx.save();
        ctx.globalCompositeOperation = "screen";

        // Wave Configuration: 4 dynamic harmonic waves
        const waves = [
          // Wave 1: Deep Sunset Plum & Crimson
          {
            colorStart: "rgba(130, 72, 128, 0.7)",
            colorEnd: "rgba(75, 20, 60, 0.1)",
            baseY: height * 0.65,
            amp: height * 0.18,
            freq: 0.0035,
            speed: 1.1,
            phase: 0,
          },
          // Wave 2: Vibrant Solar Fire Orange
          {
            colorStart: "rgba(235, 97, 1, 0.75)",
            colorEnd: "rgba(235, 97, 1, 0.05)",
            baseY: height * 0.52,
            amp: height * 0.22,
            freq: 0.0028,
            speed: 0.85,
            phase: 2.2,
          },
          // Wave 3: Sunlit Amber Gold
          {
            colorStart: "rgba(248, 181, 0, 0.7)",
            colorEnd: "rgba(248, 181, 0, 0.05)",
            baseY: height * 0.42,
            amp: height * 0.16,
            freq: 0.0042,
            speed: 1.35,
            phase: 4.1,
          },
          // Wave 4: Glistening Cream Ivory Crests
          {
            colorStart: "rgba(255, 241, 207, 0.55)",
            colorEnd: "rgba(255, 241, 207, 0.0)",
            baseY: height * 0.35,
            amp: height * 0.12,
            freq: 0.005,
            speed: 1.6,
            phase: 1.4,
          },
        ];

        for (const w of waves) {
          ctx.beginPath();
          ctx.moveTo(0, height);

          // Trace wave path using multi-harmonic sine waves
          const step = Math.max(8, Math.round(width / 60));
          for (let x = 0; x <= width + step; x += step) {
            const harmonic1 = Math.sin(x * w.freq + time * w.speed + w.phase) * w.amp;
            const harmonic2 = Math.cos(x * w.freq * 0.65 - time * w.speed * 0.75) * (w.amp * 0.45);
            const y = w.baseY + harmonic1 + harmonic2;

            if (x === 0) {
              ctx.lineTo(x, y);
            } else {
              ctx.lineTo(x, y);
            }
          }

          ctx.lineTo(width, height);
          ctx.closePath();

          const grad = ctx.createLinearGradient(0, w.baseY - w.amp, 0, height);
          grad.addColorStop(0, w.colorStart);
          grad.addColorStop(1, w.colorEnd);

          ctx.fillStyle = grad;
          ctx.fill();
        }

        ctx.restore();
      }

      animationFrameId = requestAnimationFrame(render);
    };

    animationFrameId = requestAnimationFrame(render);

    return () => {
      cancelAnimationFrame(animationFrameId);
      ro.disconnect();
      io.disconnect();
    };
  }, [mode, intensity, speed]);

  return (
    <div
      ref={containerRef}
      className={`relative w-full h-full overflow-hidden ${className}`}
      style={style}
    >
      <canvas
        ref={canvasRef}
        className="w-full h-full block pointer-events-none"
        aria-hidden="true"
      />
    </div>
  );
}
