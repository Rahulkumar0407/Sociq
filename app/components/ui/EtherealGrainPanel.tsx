"use client";

import React, { useEffect, useRef } from "react";

interface EtherealGrainPanelProps {
  className?: string;
}

/**
 * Replicates the authentic corner-bloom grain gradient from path.cv/login,
 * filled with the Ethereal palette:
 * - EGGSHELL: #FFF1CF
 * - KERRIA GOLD: #F8B500
 * - VERMILION: #EB6101
 * - AUBERGINE: #824880
 */
export default function EtherealGrainPanel({ className = "" }: EtherealGrainPanelProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    const container = containerRef.current;
    if (!canvas || !container) return;

    const ctx = canvas.getContext("2d", { alpha: false });
    if (!ctx) return;

    let animId: number;
    let isVisible = true;
    let width = 0;
    let height = 0;
    let time = 0;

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

    const io = new IntersectionObserver(([entry]) => {
      isVisible = entry.isIntersecting;
    });
    io.observe(container);

    // Ethereal corner blooms definition
    const blooms = [
      // 1. Top-Left: Kerria Gold
      {
        baseX: 0.18,
        baseY: 0.22,
        baseR: 0.55,
        freqX: 0.42,
        freqY: 0.55,
        ampX: 0.12,
        ampY: 0.1,
        colorInner: "rgba(248, 181, 0, 0.65)",
        colorMid: "rgba(248, 181, 0, 0.25)",
        colorOuter: "rgba(248, 181, 0, 0)",
      },
      // 2. Top-Right: Eggshell Cream
      {
        baseX: 0.82,
        baseY: 0.28,
        baseR: 0.5,
        freqX: -0.38,
        freqY: 0.48,
        ampX: 0.1,
        ampY: 0.12,
        colorInner: "rgba(255, 241, 207, 0.58)",
        colorMid: "rgba(255, 241, 207, 0.2)",
        colorOuter: "rgba(255, 241, 207, 0)",
      },
      // 3. Bottom-Left / Center-Left: Vermilion
      {
        baseX: 0.28,
        baseY: 0.78,
        baseR: 0.62,
        freqX: 0.5,
        freqY: -0.4,
        ampX: 0.14,
        ampY: 0.12,
        colorInner: "rgba(235, 97, 1, 0.68)",
        colorMid: "rgba(235, 97, 1, 0.28)",
        colorOuter: "rgba(235, 97, 1, 0)",
      },
      // 4. Bottom-Right: Aubergine
      {
        baseX: 0.85,
        baseY: 0.82,
        baseR: 0.68,
        freqX: -0.45,
        freqY: -0.52,
        ampX: 0.12,
        ampY: 0.14,
        colorInner: "rgba(130, 72, 128, 0.75)",
        colorMid: "rgba(130, 72, 128, 0.3)",
        colorOuter: "rgba(130, 72, 128, 0)",
      },
      // 5. Center Glow: Ambient warmth
      {
        baseX: 0.5,
        baseY: 0.48,
        baseR: 0.45,
        freqX: 0.3,
        freqY: 0.35,
        ampX: 0.08,
        ampY: 0.08,
        colorInner: "rgba(248, 181, 0, 0.35)",
        colorMid: "rgba(235, 97, 1, 0.15)",
        colorOuter: "rgba(235, 97, 1, 0)",
      },
    ];

    let lastTime = performance.now();

    const render = (now: number) => {
      const dt = Math.min(0.08, (now - lastTime) / 1000);
      lastTime = now;

      if (!isVisible || width <= 0 || height <= 0) {
        animId = requestAnimationFrame(render);
        return;
      }

      time += dt * 0.7;

      // 1. Sleek Charcoal Background matching path.cv dark mode
      ctx.fillStyle = "#121215";
      ctx.fillRect(0, 0, width, height);

      // 2. Add subtle base gradient in deep dark Aubergine/charcoal
      const baseGrad = ctx.createLinearGradient(0, 0, 0, height);
      baseGrad.addColorStop(0, "#15151a");
      baseGrad.addColorStop(0.5, "#18141c");
      baseGrad.addColorStop(1, "#120e16");
      ctx.fillStyle = baseGrad;
      ctx.fillRect(0, 0, width, height);

      // 3. Render breathing, morphing corner color blooms
      ctx.save();
      ctx.globalCompositeOperation = "screen";

      const maxDim = Math.max(width, height);

      for (let i = 0; i < blooms.length; i++) {
        const b = blooms[i];
        const cx = (b.baseX + Math.sin(time * b.freqX + i * 1.3) * b.ampX) * width;
        const cy = (b.baseY + Math.cos(time * b.freqY + i * 1.7) * b.ampY) * height;
        const r = b.baseR * maxDim * (0.88 + Math.sin(time * 0.75 + i * 2.1) * 0.16);

        const grad = ctx.createRadialGradient(cx, cy, 0, cx, cy, r);
        grad.addColorStop(0, b.colorInner);
        grad.addColorStop(0.45, b.colorMid);
        grad.addColorStop(1, b.colorOuter);

        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(cx, cy, r, 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.restore();

      animId = requestAnimationFrame(render);
    };

    animId = requestAnimationFrame(render);

    return () => {
      cancelAnimationFrame(animId);
      ro.disconnect();
      io.disconnect();
    };
  }, []);

  return (
    <div ref={containerRef} className={`relative w-full h-full overflow-hidden ${className}`}>
      {/* 1. 60fps Corner Bloom Canvas */}
      <canvas ref={canvasRef} className="w-full h-full block pointer-events-none" aria-hidden="true" />

      {/* 2. Soft Dark Scrim matching path.cv */}
      <div
        className="absolute inset-0 pointer-events-none"
        style={{
          background:
            "radial-gradient(circle at 50% 50%, rgba(18, 18, 22, 0.25) 0%, rgba(12, 12, 15, 0.6) 80%, #0d0d10 100%)",
        }}
      />

      {/* 3. Authentic Paper Grain Noise from path.cv */}
      <div
        className="absolute inset-0 pointer-events-none opacity-40 mix-blend-overlay"
        style={{
          backgroundImage: "url(/noise.png)",
          backgroundRepeat: "repeat",
          backgroundSize: "128px 128px",
        }}
      />
    </div>
  );
}
