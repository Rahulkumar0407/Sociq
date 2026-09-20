"use client";

import React from "react";

interface EngineIndicatorProps {
  active: boolean;
}

export default function EngineIndicator({ active }: EngineIndicatorProps) {
  return (
    <div className="relative w-16 h-16" aria-hidden="true">
      {/* Outer ring */}
      <svg
        className="w-full h-full motion-safe:animate-[engineOrbit_8s_linear_infinite]"
        viewBox="0 0 64 64"
        fill="none"
      >
        <circle
          cx="32"
          cy="32"
          r="28"
          stroke="currentColor"
          strokeWidth="0.5"
          className="text-[var(--dash-divider)]"
        />
        {/* Secondary subtle ring */}
        <circle
          cx="32"
          cy="32"
          r="20"
          stroke="currentColor"
          strokeWidth="0.3"
          className="text-[var(--dash-divider)]"
          opacity="0.5"
        />
        {/* Orbiting point */}
        {active && (
          <circle cx="32" cy="4" r="2" fill="var(--accent)" opacity="0.7">
            <animateMotion
              dur="8s"
              repeatCount="indefinite"
              path="M32,4 A28,28 0 1,1 31.99,4"
            />
          </circle>
        )}
      </svg>
      {/* Center glow */}
      <div
        className={`absolute inset-0 flex items-center justify-center ${
          active
            ? "motion-safe:animate-[enginePulse_3s_ease-in-out_infinite]"
            : ""
        }`}
      >
        <div
          className={`w-2.5 h-2.5 rounded-full ${
            active
              ? "bg-[var(--accent)]"
              : "bg-[var(--dash-text-tertiary)]"
          }`}
          style={
            active
              ? {
                  boxShadow:
                    "0 0 8px 2px rgba(91,91,247,0.35), 0 0 20px 4px rgba(91,91,247,0.15)",
                }
              : undefined
          }
        />
      </div>
    </div>
  );
}
