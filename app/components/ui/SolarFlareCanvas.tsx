"use client";

import { useEffect, useRef } from "react";
import { useReducedMotion } from "motion/react";

interface SolarFlareCanvasProps {
  className?: string;
  opacity?: number;
}

/**
 * SolarFlareCanvas — ONE GPU-backed background surface.
 *
 * Living "Flowing Solar Flare Pigments" rendered by a single fullscreen
 * WebGL quad. Canonical palette only:
 * - Rose Rice  #FFF6DE
 * - Sappan Rose #FFC24B
 * - Wild Plum  #F4664D
 * - Inked Violet #8A2E5E
 *
 * Performance contract (see brief §22–25):
 * - Initializes once, reuses program/buffers, no shader recompilation.
  * - Renders at half internal resolution (0.45× on mobile) and upscales
 *   via CSS — visually smooth, ~1/4 the shaded pixels.
 * - Throttled to ~30fps via timestamp gating (fluid motion needs no more).
 * - Zero React state in the frame loop (refs only, no setState per frame).
 * - Pauses draws when the tab is hidden (visibilitychange).
 * - prefers-reduced-motion renders a single static frame.
 *
 * Wave character (§20–21): the domain is anisotropically stretched along
 * the diagonal before warping, so color currents bend, stretch, fold and
 * travel corner-to-corner as ONE continuous field — not blobs.
 *
 * Light-mode luminance floor: pigment bands are periodic in flow space, so
 * the monotonic time migration sweeps them across the viewport forever
 * without ever evacuating the screen — amber/coral/plum stay perceptible
 * at every moment. A faint warp-modulated warm floor keeps the field
 * luminous but never near-white. Same palette, same waves, same cost.
 */

const VERTEX_SHADER_SRC = `
attribute vec2 a_position;
varying vec2 v_uv;
void main() {
  v_uv = (a_position + 1.0) * 0.5;
  gl_Position = vec4(a_position, 0.0, 1.0);
}
`;

const FRAGMENT_SHADER_SRC = `
precision highp float;
varying vec2 v_uv;
uniform float u_time;
uniform vec2 u_resolution;
uniform float u_scroll;
uniform float u_is_dark;

// Canonical Solar Flare Pigment Palette
const vec3 C_CREAM = vec3(1.000, 0.965, 0.871); // #FFF6DE
const vec3 C_AMBER = vec3(1.000, 0.741, 0.349); // #FFBD59
const vec3 C_CORAL = vec3(1.000, 0.502, 0.424); // #FF806C
const vec3 C_ROSE  = vec3(0.875, 0.541, 0.592); // #DF8A97
const vec3 C_PLUM  = vec3(0.655, 0.427, 0.490); // #A76D7D
const vec3 C_DEEP  = vec3(0.263, 0.129, 0.196); // #432132

// Dark mode counterparts (same hues, deep values for readability)
const vec3 C_DARK_BG   = vec3(0.043, 0.051, 0.071); // #0B0D12
const vec3 C_DARK_PLUM = vec3(0.240, 0.082, 0.190);
const vec3 C_DARK_CORAL= vec3(0.480, 0.160, 0.240);
const vec3 C_DARK_AMBER= vec3(0.880, 0.580, 0.200);

float hash(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
}

float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i + vec2(0.0, 0.0)), hash(i + vec2(1.0, 0.0)), u.x),
             mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y);
}

// 2-octave FBM — organic liquid stretch at fixed cost
float fbm(vec2 p) {
  float v = 0.0;
  v += 0.60 * noise(p);
  v += 0.40 * noise(p * 2.05);
  return v;
}

// Soft periodic band in flow space: full strength near center c, fading to
// zero at distance w. Because coverage repeats every 1.0 of flow, pigment
// currents are guaranteed somewhere on screen at ALL times, no matter how
// far the time migration has swept. Edges ordered — no reversed smoothstep.
float band(float x, float c, float w) {
  float d = abs(fract(x) - c);
  return 1.0 - smoothstep(w * 0.35, w, d);
}

void main() {
  vec2 st = gl_FragCoord.xy / u_resolution.xy;
  float aspect = u_resolution.x / u_resolution.y;

  // Anisotropic sheet: stretched along the diagonal so currents read as
  // WAVES (long bending bands) rather than blobs. One continuous field.
  vec2 base = vec2(st.x * aspect, st.y);
  vec2 w = vec2(
    base.x * 0.65 + base.y * 0.55,
    base.y * 1.50 - base.x * 0.45
  );

  float t = u_time * 0.14;
  float s = u_scroll * 0.00065;

  // Broad viscous displacement on the stretched sheet
  vec2 q = vec2(
    fbm(w * 0.9 + vec2(t * 0.45 + s * 0.4, -t * 0.30)),
    fbm(w * 0.85 + vec2(-t * 0.24, t * 0.38 - s * 0.3))
  );

  // Interlocking fluid swirl
  vec2 r = vec2(
    fbm(w * 1.1 + q * 1.8 + vec2(t * 0.32, -t * 0.20 + s * 0.5)),
    fbm(w * 1.05 + q * 1.6 + vec2(-t * 0.20, t * 0.28))
  );

  // Primary diagonal travel: top-left -> bottom-right, corner to corner
  float diagFlow = (1.0 - st.x) * 0.55 + st.y * 0.45;

  // Warped currents + scroll + slow migration so boundaries keep
  // travelling (~one band-width every ~16s) and new color relationships
  // continuously emerge across the whole field at once. The migration is
  // monotonic and unbounded — safe because band() coverage is periodic.
  float flow = diagFlow + (r.x - 0.5) * 0.85
    + sin(st.x * 2.8 + t * 1.0 + s + q.y * 2.2) * 0.15
    + u_time * 0.022;

  // Secondary overlapping current: same diagonal family, opposite slow
  // drift and a phase offset, so when the primary set leans to one side
  // of the viewport a warm region still holds a corner or edge.
  float flowB = diagFlow * 0.85 + (q.y - 0.5) * 0.9
    + sin(st.y * 2.3 - t * 0.8 + r.x * 2.0) * 0.12
    - u_time * 0.013 + 0.42;

  vec3 col;

  // Light field — the verified light-mode flow, math untouched.
  vec3 lightCol = C_CREAM;

  // Band weights (anti-yellow balance): amber runs NARROWER but stronger
  // so it reads as saturated light currents instead of a broad pale wash;
  // coral and plum run WIDER so at least one current of each stays on
  // screen through the whole migration cycle. Periodic coverage preserved.
  float amberA = band(flow, 0.60, 0.12);
  float coralA = band(flow + 0.38, 0.60, 0.17);
  float plumA  = band(flow + 0.70, 0.55, 0.13);
  float amberB = band(flowB, 0.55, 0.11);
  float coralB = band(flowB + 0.41, 0.58, 0.15);
  float plumB  = band(flowB + 0.70, 0.55, 0.11);

  float amberM = max(amberA, amberB * 0.70);
  float coralM = max(coralA, coralB * 0.70);
  float plumM  = max(plumA, plumB * 0.70);

  amberM *= 0.72 + 0.28 * sin(r.y * 4.0 + t * 0.6);
  coralM *= 0.65 + 0.35 * cos(q.x * 4.5 - t * 0.7 + s);
  plumM  *= 0.55 + 0.30 * sin(r.x * 5.0 + t * 0.5);

  float roseM = max(band(flow + 0.12, 0.38, 0.28), band(flowB - 0.06, 0.46, 0.24));
  roseM *= 0.68 + 0.32 * sin(q.y * 3.0 - t * 0.35);

  lightCol = mix(lightCol, C_AMBER, clamp(amberM * 0.86, 0.0, 0.84));
  lightCol = mix(lightCol, C_CORAL, clamp(coralM * 0.72, 0.0, 0.74));
  lightCol = mix(lightCol, C_ROSE, clamp(roseM * 0.34, 0.0, 0.36));
  lightCol = mix(lightCol, C_PLUM, clamp(plumM * 0.62, 0.0, 0.66));
  lightCol = mix(lightCol, C_DEEP, clamp(plumM * roseM * 0.16, 0.0, 0.16));

  // Luminance floor: faint warp-modulated warmth, never flat, never loud.
  // Kept deliberately low so cream stays luminous without yellowing.
  float floorWarm = 0.035 + 0.045 * r.y;
  lightCol = mix(lightCol, C_AMBER, clamp(floorWarm, 0.0, 0.08));

  float crest = pow(smoothstep(0.55, 0.75, r.y), 2.0);
  lightCol += vec3(0.06, 0.04, 0.02) * crest;

  // Dark field — deep Inked Violet/plum atmospheric base with subdued
  // moving amber, coral and cream currents. SAME flow coordinates, wave
  // deformation, time progression and periodic band coverage as light —
  // only the color response differs. Broad soft bands guarantee currents
  // stay on screen through the whole migration cycle: no flat brown.
  float dAmberA = band(flow + 0.10, 0.60, 0.18);
  float dAmberB = band(flowB + 0.05, 0.55, 0.16);
  float dCoralA = band(flow + 0.48, 0.60, 0.19);
  float dCoralB = band(flowB + 0.51, 0.58, 0.17);
  float dCreamA = band(flow + 0.80, 0.62, 0.05);
  float dCreamB = band(flowB + 0.82, 0.60, 0.045);

  float dAmber = max(dAmberA, dAmberB * 0.70);
  float dCoral = max(dCoralA, dCoralB * 0.70);
  float dCream = max(dCreamA, dCreamB * 0.70);

  dAmber *= 0.70 + 0.30 * sin(r.y * 4.0 + t * 0.6);
  dCoral *= 0.72 + 0.28 * cos(q.x * 4.5 - t * 0.7 + s);

  // Spatially modulated plum base — deep glass, never a flat fill.
  float dBase = 0.45 + 0.35 * sin(r.x * 3.0 + t * 0.5 + q.y * 2.0 + s * 0.5);

  vec3 darkCol = mix(C_DARK_BG, C_DARK_PLUM, clamp(dBase, 0.0, 1.0));
  darkCol = mix(darkCol, C_CORAL, clamp(dCoral * 0.62, 0.0, 0.66));
  darkCol = mix(darkCol, C_AMBER, clamp(dAmber * 0.64, 0.0, 0.68));
  darkCol = mix(darkCol, C_CREAM, clamp(dCream * 0.50, 0.0, 0.45));

  // Theme crossfade: u_is_dark eases toward 0/1 in the frame loop, so a
  // light→dark toggle melts between fields instead of cutting. mix() with
  // 0.0/1.0 returns its endpoint exactly, so both modes stay bit-identical
  // to the verified single-mode renders at rest.
  col = mix(lightCol, darkCol, smoothstep(0.0, 1.0, u_is_dark));

  float vig = smoothstep(1.6, 0.4, length((st - 0.5) * vec2(aspect, 1.0)));
  col = mix(col, col * (0.96 + 0.04 * vig), 0.5);

  gl_FragColor = vec4(col, 1.0);
}
`;

// ~30fps is plenty for fluid motion; halves GPU + compositing cost.
const FRAME_MS = 1000 / 30;

export function SolarFlareCanvas({
  className = "",
  opacity = 1,
}: SolarFlareCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const reduceMotion = useReducedMotion();

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const gl = canvas.getContext("webgl", {
      powerPreference: "low-power",
      alpha: false,
      depth: false,
      stencil: false,
      antialias: false,
    });

    if (!gl) return;

    function compileShader(type: number, source: string): WebGLShader | null {
      if (!gl) return null;
      const shader = gl.createShader(type);
      if (!shader) return null;
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
        gl.deleteShader(shader);
        return null;
      }
      return shader;
    }

    const vertShader = compileShader(gl.VERTEX_SHADER, VERTEX_SHADER_SRC);
    const fragShader = compileShader(gl.FRAGMENT_SHADER, FRAGMENT_SHADER_SRC);
    if (!vertShader || !fragShader) return;

    const program = gl.createProgram();
    if (!program) return;
    gl.attachShader(program, vertShader);
    gl.attachShader(program, fragShader);
    gl.linkProgram(program);

    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      gl.deleteProgram(program);
      return;
    }

    gl.useProgram(program);

    const positionBuffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, positionBuffer);
    const positions = new Float32Array([
      -1, -1,
       1, -1,
      -1,  1,
      -1,  1,
       1, -1,
       1,  1,
    ]);
    gl.bufferData(gl.ARRAY_BUFFER, positions, gl.STATIC_DRAW);

    const aPositionLoc = gl.getAttribLocation(program, "a_position");
    gl.enableVertexAttribArray(aPositionLoc);
    gl.vertexAttribPointer(aPositionLoc, 2, gl.FLOAT, false, 0, 0);

    const uTimeLoc = gl.getUniformLocation(program, "u_time");
    const uResolutionLoc = gl.getUniformLocation(program, "u_resolution");
    const uScrollLoc = gl.getUniformLocation(program, "u_scroll");
    const uIsDarkLoc = gl.getUniformLocation(program, "u_is_dark");

    // Refs only — never React state in the loop.
    const scrollRef = { current: window.scrollY || 0 };
    const hiddenRef = { current: document.hidden };
    const lastDrawRef = { current: 0 };
    // Theme crossfade position: eases toward the live theme every drawn
    // frame (~0.5s melt), so toggling never flashes or cuts the field.
    const darkMixRef = {
      current: document.documentElement.classList.contains("dark") ? 1.0 : 0.0,
    };
    const startTime = performance.now();
    let animationFrameId = 0;

    // Reduced internal resolution, upscaled via CSS. The fluid field is
    // low-frequency by design, so half resolution stays beautiful at ~1/4
    // pixels — comfortable headroom for integrated GPUs and weak devices.
    // Recomputed on every resize so rotation, zoom and responsive testing
    // always land on the tier matching the live viewport.
    function resScaleForWidth(w: number): number {
      if (w < 768) return 0.45; // phones: reduced
      if (w < 1280) return 0.5; // tablets / small laptops: moderate-full
      return 0.5; // desktop: full
    }

    const handleScroll = () => {
      scrollRef.current = window.scrollY || 0;
    };
    window.addEventListener("scroll", handleScroll, { passive: true });

    function resize() {
      if (!canvas || !gl) return;
      const scale = resScaleForWidth(window.innerWidth);
      const displayWidth = Math.max(2, Math.floor(window.innerWidth * scale));
      const displayHeight = Math.max(2, Math.floor(window.innerHeight * scale));

      if (canvas.width !== displayWidth || canvas.height !== displayHeight) {
        canvas.width = displayWidth;
        canvas.height = displayHeight;
        gl.viewport(0, 0, displayWidth, displayHeight);
      }
    }

    resize();
    window.addEventListener("resize", resize, { passive: true });

    const handleVisibilityChange = () => {
      hiddenRef.current = document.hidden;
    };
    document.addEventListener("visibilitychange", handleVisibilityChange);

    function drawFrame(elapsed: number) {
      if (!gl || !canvas) return;
      const target = (document.documentElement.classList.contains("dark") || !!document.querySelector(".dark")) ? 1.0 : 0.0;
      // Ease the theme uniform toward its target; snap when close so the
      // loop rests at an exact endpoint (bit-identical to single-mode).
      const next = darkMixRef.current + (target - darkMixRef.current) * 0.08;
      darkMixRef.current = Math.abs(target - next) < 0.002 ? target : next;
      gl.uniform1f(uIsDarkLoc, darkMixRef.current);
      gl.uniform2f(uResolutionLoc, canvas.width, canvas.height);
      gl.uniform1f(uScrollLoc, scrollRef.current);
      gl.uniform1f(uTimeLoc, elapsed);
      gl.drawArrays(gl.TRIANGLES, 0, 6);
    }

    function render(now: number) {
      // Pause expensive draws while the tab is hidden; keep the loop
      // parked on rAF so resume is seamless with no time jump.
      if (!hiddenRef.current && now - lastDrawRef.current >= FRAME_MS) {
        lastDrawRef.current = now;
        drawFrame((now - startTime) / 1000.0);
      }
      animationFrameId = requestAnimationFrame(render);
    }

    let themeObs: MutationObserver | null = null;
    if (reduceMotion) {
      // Single static frame — frozen living flow, zero ongoing cost. A
      // class observer re-renders it on theme toggle so reduced-motion
      // users never sit on a stale-theme frame.
      darkMixRef.current = (document.documentElement.classList.contains("dark") || !!document.querySelector(".dark")) ? 1.0 : 0.0;
      drawFrame(12.0);
      themeObs = new MutationObserver(() => {
        darkMixRef.current = document.documentElement.classList.contains("dark") ? 1.0 : 0.0;
        drawFrame(12.0);
      });
      themeObs.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });
    } else {
      animationFrameId = requestAnimationFrame(render);
    }

    return () => {
      cancelAnimationFrame(animationFrameId);
      if (themeObs) themeObs.disconnect();
      window.removeEventListener("resize", resize);
      window.removeEventListener("scroll", handleScroll);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      if (gl) {
        gl.deleteBuffer(positionBuffer);
        gl.deleteProgram(program);
        gl.deleteShader(vertShader);
        gl.deleteShader(fragShader);
      }
    };
  }, [reduceMotion]);

  // Pre-warmed fallback (palette only): first paint already shows
  // cream + amber + coral before WebGL compiles its first frame, so theme
  // switches and cold loads never flash white. The opaque canvas covers it
  // from the first drawn frame on.
  const FALLBACK_BG =
    "bg-[linear-gradient(135deg,#FFF4DE_0%,#FFBD59_42%,#FF806C_68%,#A76D7D_88%,#432132_125%)] dark:bg-[linear-gradient(135deg,#0B0D12_0%,#3D1530_58%,#6B3A4D_82%,#0B0D12_100%)]";

  return (
    <div
      className={`pointer-events-none select-none fixed inset-0 z-0 overflow-hidden ${FALLBACK_BG} ${className}`}
      style={opacity !== 1 ? { opacity } : undefined}
      aria-hidden="true"
    >
      {/* Living Fluid WebGL Canvas — upscaled from reduced resolution */}
      <canvas
        ref={canvasRef}
        className={`w-full h-full object-cover ${FALLBACK_BG}`}
        style={{ width: "100%", height: "100%" }}
      />

      {/* Fine film grain — plain low opacity, no fullscreen blend pass */}
      <div
        className="absolute inset-0 pointer-events-none opacity-[0.05] dark:opacity-[0.08]"
        style={{
          backgroundImage: `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='160' height='160'%3E%3Cfilter id='f'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.85' numOctaves='2' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23f)'/%3E%3C/svg%3E")`,
          backgroundSize: "160px 160px",
          backgroundRepeat: "repeat",
        }}
      />
    </div>
  );
}

export default SolarFlareCanvas;
