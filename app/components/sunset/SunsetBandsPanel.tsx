"use client";

import FeralGradient from "./feral-gradient";

/**
 * The animated Sunset Bands field, painted by the gradient engine's default
 * export (the same recipe as `sunset-recipe.ts`). Engine-built-in behaviours
 * travel with it: reduced-motion pause, off-screen pause, resize handling.
 *
 * A scrim overlays the field wherever copy sits on top, keeping text contrast
 * comfortably above AA while the bands stay luminous behind it.
 */
export default function SunsetBandsPanel({
  className,
  scrimClassName = "sx-cta-scrim",
  speed = 26,
}: {
  className?: string;
  scrimClassName?: string | null;
  speed?: number;
}) {
  return (
    <div aria-hidden="true" className={className}>
      <FeralGradient
        speed={speed}
        style={{
          position: "absolute",
          inset: 0,
          width: "100%",
          height: "100%",
          aspectRatio: "auto",
        }}
      />
      {scrimClassName && (
        <div className={`absolute inset-0 ${scrimClassName}`} />
      )}
    </div>
  );
}
