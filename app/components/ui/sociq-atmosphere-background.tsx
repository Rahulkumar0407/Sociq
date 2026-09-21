interface SociqAtmosphereBackgroundProps {
  className?: string;
  opacity?: number;
}

/**
 * SOCIQ Solar Flare living background.
 *
 * One fixed layer containing two oversized (~140%) gradient fields built
 * exclusively from the Solar Flare palette (light) or its deep-plum dark
 * counterpart. The fields drift in opposite directions on slow alternate
 * loops — transform only (translate3d + slight scale), so all motion stays
 * on the compositor: no paint, no layout, no gradient-stop animation.
 *
 * Drift amplitude stays within ±3% vertically (well under the 8% budget)
 * and the 20% size bleed guarantees no edge is ever exposed. Rose Rice
 * dominates the upper field so foreground text keeps AA contrast; deep
 * plum lives at the very bottom, behind the footer.
 *
 * Static film grain sits on top at low opacity. Under
 * prefers-reduced-motion the fields render statically.
 */

const GRAIN_DATA_URI =
  "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='180' height='180'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.9' numOctaves='2' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23n)'/%3E%3C/svg%3E\")";

export function SociqAtmosphereBackground({
  className = "",
  opacity = 1,
}: SociqAtmosphereBackgroundProps) {
  return (
    <div
      className={`pointer-events-none select-none overflow-hidden ${className}`}
      style={opacity !== 1 ? { opacity } : undefined}
      aria-hidden="true"
    >
      {/* Layer A — base field: light-dominant vertical spread */}
      <div className="sociq-sky-layer-a absolute" />

      {/* Layer B — diagonal drift wash, opposite phase */}
      <div className="sociq-sky-layer-b absolute" />

      {/* Static film grain */}
      <div
        className="sociq-atmosphere-grain absolute inset-0"
        style={{ backgroundImage: GRAIN_DATA_URI }}
      />
    </div>
  );
}

export default SociqAtmosphereBackground;
