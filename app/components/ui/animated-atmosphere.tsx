"use client";

import React, { useEffect, useState } from "react";
import { cn } from "@/lib/utils";

interface AnimatedAtmosphereProps {
  className?: string;
}

export function AnimatedAtmosphere({ className }: AnimatedAtmosphereProps) {
  const [mouseOffset, setMouseOffset] = useState({ x: 0, y: 0 });

  useEffect(() => {
    // Check for reduced motion preference
    const mediaQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
    if (mediaQuery.matches) return;

    let rafId: number;
    const handleMouseMove = (e: MouseEvent) => {
      cancelAnimationFrame(rafId);
      rafId = requestAnimationFrame(() => {
        const { innerWidth, innerHeight } = window;
        const normX = (e.clientX / innerWidth - 0.5) * 20; // 5-15px shift
        const normY = (e.clientY / innerHeight - 0.5) * 20;
        setMouseOffset({ x: normX, y: normY });
      });
    };

    window.addEventListener("mousemove", handleMouseMove, { passive: true });
    return () => {
      window.removeEventListener("mousemove", handleMouseMove);
      cancelAnimationFrame(rafId);
    };
  }, []);

  return (
    <div
      className={cn(
        "absolute inset-0 overflow-hidden pointer-events-none select-none z-0 transition-colors duration-500",
        className
      )}
      aria-hidden="true"
    >
      {/* Dynamic Parallax Container */}
      <div
        className="absolute inset-[-10%] w-[120%] h-[120%] transition-transform duration-700 ease-out will-change-transform"
        style={{
          transform: `translate3d(${mouseOffset.x}px, ${mouseOffset.y}px, 0)`,
        }}
      >
        {/* Orb 1: Electric Cobalt Blue (Top-Left) */}
        <div
          className="absolute top-[18%] left-[20%] w-[480px] sm:w-[650px] h-[480px] sm:h-[650px] rounded-full opacity-60 dark:opacity-40 blur-[90px] sm:blur-[140px] motion-safe:animate-[pulse_18s_ease-in-out_infinite] transition-colors duration-500"
          style={{
            background:
              "radial-gradient(circle, rgba(37, 99, 235, 0.45) 0%, rgba(59, 130, 246, 0.25) 45%, transparent 70%)",
          }}
        />

        {/* Orb 2: Deep Violet / Indigo (Top-Right) */}
        <div
          className="absolute top-[15%] right-[18%] w-[450px] sm:w-[600px] h-[450px] sm:h-[600px] rounded-full opacity-55 dark:opacity-35 blur-[90px] sm:blur-[130px] motion-safe:animate-[pulse_22s_ease-in-out_infinite_2s] transition-colors duration-500"
          style={{
            background:
              "radial-gradient(circle, rgba(124, 58, 237, 0.45) 0%, rgba(99, 60, 220, 0.22) 50%, transparent 70%)",
          }}
        />

        {/* Orb 3: Radiant Cyan / Blue Flare (Bottom-Center) */}
        <div
          className="absolute bottom-[10%] left-[32%] w-[420px] sm:w-[580px] h-[420px] sm:h-[580px] rounded-full opacity-50 dark:opacity-30 blur-[80px] sm:blur-[130px] motion-safe:animate-[pulse_25s_ease-in-out_infinite_4s] transition-colors duration-500"
          style={{
            background:
              "radial-gradient(circle, rgba(6, 182, 212, 0.35) 0%, rgba(30, 100, 255, 0.20) 45%, transparent 70%)",
          }}
        />
      </div>

      {/* Subtle Grain / Film Noise Texture */}
      <div className="noise-overlay" />
    </div>
  );
}

export default AnimatedAtmosphere;
