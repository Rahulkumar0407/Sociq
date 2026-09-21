"use client";

import { useEffect, useRef } from "react";

interface SociqAtmosphereBackgroundProps {
  className?: string;
  opacity?: number;
}

/**
 * SOCIQ Solar Flare Atmosphere — the single authoritative light-mode page background.
 *
 * Visual model: the FeralUI "Paris" treatment — one expansive vertical
 * atmospheric field (light warm tones melting into deeper warm/plum tones),
 * soft blur, lower haze, subtle film grain — recreated strictly in the
 * SOCIQ Solar Flare palette:
 *
 *   ROSE RICE   #FFF6DE  (dominant, top)
 *   SAPPAN ROSE #FFC24B  (warm amber band)
 *   WILD PLUM   #F4664D  (soft coral band)
 *   INKED VIOLET #8A2E5E (deep plum influence, bottom)
 *
  * Technique: a tiny low-resolution color field is evaluated per frame on the
  * CPU with LARGE-scale, LOW-frequency sine deformation only (wavelengths on
  * the order of the viewport, periods of 35–70s). The field is upscaled with
  * smoothing + a CSS blur pass, so no pixel, blob, band, swirl or marble
  * structure can survive. Separate layers reproduce the Feral separation:
  * blurred gradient field → drifting aurora fields → readability veil →
  * lower haze → film grain.
  *
  * There are no geometric objects, no ribbons, no turbulence octaves, no
  * rotating layers — only color itself slowly drifting and breathing.
 */

type RGB = [number, number, number];

const ROSE_RICE: RGB = [255, 246, 222];
const SAPPAN_ROSE: RGB = [255, 194, 75];
const WILD_PLUM: RGB = [244, 102, 77];
const INKED_VIOLET: RGB = [138, 46, 94];

/** Vertical ramp anchors — Feral-like distribution, deliberately light-dominant:
 *  the top ~40% of the viewport stays Rose Rice so foreground content floats
 *  on cream; amber/coral/plum unfold broadly across the lower field. */
const RAMP_ANCHORS: Array<{ at: number; color: RGB }> = [
  { at: 0.0, color: ROSE_RICE },
  { at: 0.38, color: ROSE_RICE },
  { at: 0.58, color: SAPPAN_ROSE },
  { at: 0.74, color: WILD_PLUM },
  { at: 0.88, color: INKED_VIOLET },
  { at: 1.0, color: INKED_VIOLET },
];

const LUT_SIZE = 1024;

function srgbToLinear(v: number): number {
  const s = v / 255;
  return s <= 0.04045 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
}

function linearToSrgb(v: number): number {
  const c = Math.min(1, Math.max(0, v));
  const s = c <= 0.0031308 ? c * 12.92 : 1.055 * Math.pow(c, 1 / 2.4) - 0.055;
  return Math.round(s * 255);
}

/** Smoothstep easing between anchors => many interpolated stops, zero hard bands. */
function smoothstep(a: number, b: number, x: number): number {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}

function buildRampLut(): Uint8Array {
  const lut = new Uint8Array(LUT_SIZE * 3);
  const linAnchors = RAMP_ANCHORS.map((a) => ({
    at: a.at,
    color: a.color.map(srgbToLinear) as RGB,
  }));
  for (let i = 0; i < LUT_SIZE; i++) {
    const y = i / (LUT_SIZE - 1);
    let seg = 0;
    while (seg < linAnchors.length - 2 && y > linAnchors[seg + 1].at) seg++;
    const a = linAnchors[seg];
    const b = linAnchors[seg + 1];
    const f = smoothstep(a.at, b.at, y);
    for (let ch = 0; ch < 3; ch++) {
      lut[i * 3 + ch] = linearToSrgb(a.color[ch] + (b.color[ch] - a.color[ch]) * f);
    }
  }
  return lut;
}

/** Subtle global lift toward Rose Rice keeps the field light-dominant & legible. */
const CREAM_LIFT = 0.12;

const GRAIN_DATA_URI =
  "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='180' height='180'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.9' numOctaves='2' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23n)'/%3E%3C/svg%3E\")";

export function SociqAtmosphereBackground({
  className = "",
  opacity = 1,
}: SociqAtmosphereBackgroundProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const isMobileViewport = () => window.innerWidth < 768;

    const lut = buildRampLut();

    // Tiny offscreen field: huge visual scale, negligible cost.
    const field = document.createElement("canvas");
    const fieldCtx = field.getContext("2d");
    if (!fieldCtx) return;

    let displayW = 0;
    let displayH = 0;
    let rafId = 0;
    let lastFrame = 0;
    let running = true;
    const startEpoch = performance.now();

    const sizeField = () => {
      const parent = canvas.parentElement;
      const w = parent?.clientWidth || window.innerWidth;
      const h = parent?.clientHeight || window.innerHeight;
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      // Cap blit resolution: the CSS blur hides all upscaling.
      displayW = Math.min(Math.floor(w * dpr), 1600);
      displayH = Math.min(Math.floor(h * dpr), 1600);
      canvas.width = displayW;
      canvas.height = displayH;
      const fw = isMobileViewport() ? 120 : 168;
      field.width = fw;
      field.height = Math.max(2, Math.round(fw * (h / Math.max(1, w))));
    };

    sizeField();
    window.addEventListener("resize", sizeField);

    const TAU = Math.PI * 2;
    // Slow periods: the field drifts and breathes, it never loops visibly.
    const W_VERTICAL = TAU / 58; // slow vertical drift
    const W_HORIZONTAL = TAU / 74; // slower horizontal drift
    const W_BREATHE = TAU / 44; // atmospheric breathing
    const W_COLOR = TAU / 36; // traveling color wave (diagonal hue drift)

    const renderField = (t: number) => {
      const fw = field.width;
      const fh = field.height;
      const img = fieldCtx.createImageData(fw, fh);
      const px = img.data;

      const drift = 0.014 * Math.sin(t * W_VERTICAL * 0.5);
      const spread = 1 + 0.028 * Math.sin(t * W_BREATHE + 0.8);

      for (let j = 0; j < fh; j++) {
        const ny = j / (fh - 1);
        for (let i = 0; i < fw; i++) {
          const nx = i / (fw - 1);

          // Large-scale boundary deformation (~1 cycle per viewport) so hues
          // intermingle instead of sitting in flat bands.
          const warpY =
            0.05 * Math.sin(TAU * nx + t * W_VERTICAL) +
            0.032 * Math.sin(TAU * (nx * 0.5 + ny * 0.75) - t * W_HORIZONTAL + 1.7);
          // Diagonal 135° lean (Feral-style): bands tilt so peach, coral and
          // plum melt into each other across the field.
          const diag = (nx * 0.45 + ny) / 1.45;
          const spreadY = (diag - 0.5) * spread + 0.5;
          let yEff = spreadY + warpY + drift;
          // Slow traveling color wave pushes the bands diagonally over time.
          yEff += 0.022 * Math.sin(TAU * (nx * 0.5 - ny * 0.6) + t * W_COLOR);
          if (yEff < 0) yEff = 0;
          else if (yEff > 1) yEff = 1;

          // Large-scale luminance breathing (±3%) — glow swells, no shapes.
          const lum =
            1 +
            0.03 * Math.sin(TAU * (nx * 0.75 + ny * 0.5) + t * W_HORIZONTAL + 0.4);

          const li = Math.min(LUT_SIZE - 1, Math.floor(yEff * (LUT_SIZE - 1))) * 3;
          const k = (j * fw + i) * 4;
          px[k] = Math.min(255, Math.max(0, (lut[li] + (CREAM_LIFT * (255 - lut[li]))) * lum));
          px[k + 1] = Math.min(
            255,
            Math.max(0, (lut[li + 1] + CREAM_LIFT * (255 - lut[li + 1])) * lum)
          );
          px[k + 2] = Math.min(
            255,
            Math.max(0, (lut[li + 2] + CREAM_LIFT * (255 - lut[li + 2])) * lum)
          );
          px[k + 3] = 255;
        }
      }
      fieldCtx.putImageData(img, 0, 0);
    };

    const blit = () => {
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = "low";
      ctx.drawImage(field, 0, 0, displayW, displayH);
    };

    const FRAME_BUDGET_MS = 1000 / 30;

    const frame = (now: number) => {
      if (!running) return;
      const t = (now - startEpoch) / 1000;
      if (now - lastFrame >= FRAME_BUDGET_MS) {
        lastFrame = now;
        renderField(t);
        blit();
      }
      rafId = requestAnimationFrame(frame);
    };

    const onVisibility = () => {
      if (document.hidden) {
        running = false;
        cancelAnimationFrame(rafId);
      } else if (!reducedMotion) {
        running = true;
        lastFrame = performance.now();
        rafId = requestAnimationFrame(frame);
      }
    };
    document.addEventListener("visibilitychange", onVisibility);

    if (reducedMotion) {
      // Freeze a pleasing static composition — no continuous motion.
      renderField(9.0);
      blit();
    } else {
      rafId = requestAnimationFrame(frame);
    }

    return () => {
      running = false;
      cancelAnimationFrame(rafId);
      window.removeEventListener("resize", sizeField);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, []);

  return (
    <div
      className={`pointer-events-none overflow-hidden select-none ${className}`}
      style={opacity !== 1 ? { opacity } : undefined}
      aria-hidden="true"
    >
      {/* Base atmospheric color field (blurred like the Feral ::before layer) */}
      <canvas ref={canvasRef} className="sociq-atmosphere-canvas block h-full w-full" />

      {/* Readability veil: keeps foreground text crisp over the warm field */}
      <div
        className="absolute inset-0"
        style={{
          background:
            "linear-gradient(180deg, rgba(255,246,222,0.60) 0%, rgba(255,246,222,0.30) 26%, rgba(255,246,222,0.10) 46%, rgba(255,246,222,0) 68%)",
        }}
      />

      {/* Layer 3: Lower atmospheric depth haze toward the plum region, never fog */}
      <div
        className="absolute inset-0"
        style={{
          background:
            "linear-gradient(180deg, rgba(43,15,32,0) 52%, rgba(43,15,32,0.08) 76%, rgba(43,15,32,0.18) 100%)",
        }}
      />

      {/* Layer 4: Film grain overlay layer */}
      <div
        className="sociq-atmosphere-grain absolute inset-0"
        style={{ backgroundImage: GRAIN_DATA_URI }}
      />
    </div>
  );
}

export default SociqAtmosphereBackground;
