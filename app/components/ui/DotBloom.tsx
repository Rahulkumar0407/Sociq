"use client";

import { useEffect, useRef } from "react";

const GAP = 20;
const BASE: [number, number, number] = [244, 102, 77];
const HOT: [number, number, number] = [255, 194, 75];

/**
 * DotBloom — Clerk-style canvas reveal for cards: a faint dot matrix that
 * blooms into amber around the cursor (Aceternity Canvas Reveal pattern,
 * SOCIQ palette). One cheap 2D loop per card, DPR-capped, visibility-gated.
 * Reduced motion paints the faint matrix once and never loops.
 */
export default function DotBloom({ className = "" }: { className?: string }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !canvas.parentElement) return;
    const parent = canvas.parentElement;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    let dots: { x: number; y: number }[] = [];
    const layout = () => {
      const r = parent.getBoundingClientRect();
      canvas.width = Math.max(1, Math.floor(r.width * dpr));
      canvas.height = Math.max(1, Math.floor(r.height * dpr));
      dots = [];
      const h = canvas.height / dpr;
      const w = canvas.width / dpr;
      for (let y = GAP / 2; y < h; y += GAP) {
        for (let x = GAP / 2; x < w; x += GAP) {
          dots.push({ x, y });
        }
      }
    };
    layout();

    const paint = (mx: number, my: number, radius: number) => {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, canvas.width / dpr, canvas.height / dpr);
      for (const d of dots) {
        const dist = Math.hypot(d.x - mx, d.y - my);
        const t = Math.max(0, 1 - dist / radius);
        const eased = t * t * (3 - 2 * t);
        const a = 0.1 + eased * 0.75;
        const rC = Math.round(BASE[0] + (HOT[0] - BASE[0]) * eased);
        const gC = Math.round(BASE[1] + (HOT[1] - BASE[1]) * eased);
        const bC = Math.round(BASE[2] + (HOT[2] - BASE[2]) * eased);
        ctx.fillStyle = `rgba(${rC},${gC},${bC},${a.toFixed(3)})`;
        const s = eased > 0.5 ? 2.4 : 1.6;
        ctx.fillRect(d.x - s / 2, d.y - s / 2, s, s);
      }
    };

    if (calm) {
      paint(-9999, -9999, 120);
      return;
    }

    const mouse = { x: -9999, y: -9999, active: false };
    let radius = 0;
    let raf = 0;
    let visible = true;
    const io = new IntersectionObserver(
      (entries) => {
        visible = entries.some((e) => e.isIntersecting);
      },
      { threshold: 0.05 },
    );
    io.observe(parent);

    const onMove = (e: PointerEvent) => {
      const r = parent.getBoundingClientRect();
      mouse.x = e.clientX - r.left;
      mouse.y = e.clientY - r.top;
      mouse.active = true;
    };
    const onLeave = () => {
      mouse.active = false;
    };
    parent.addEventListener("pointermove", onMove);
    parent.addEventListener("pointerleave", onLeave);

    const ro = new ResizeObserver(layout);
    ro.observe(parent);

    const loop = () => {
      raf = requestAnimationFrame(loop);
      if (!visible || document.hidden) return;
      radius += ((mouse.active ? 130 : 0) - radius) * 0.12;
      paint(mouse.x, mouse.y, Math.max(0.001, radius));
    };
    loop();

    return () => {
      cancelAnimationFrame(raf);
      io.disconnect();
      ro.disconnect();
      parent.removeEventListener("pointermove", onMove);
      parent.removeEventListener("pointerleave", onLeave);
    };
  }, []);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className={`pointer-events-none absolute inset-0 h-full w-full ${className}`}
    />
  );
}
