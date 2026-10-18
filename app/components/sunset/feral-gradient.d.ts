/**
 * Types for the generated gradient engine (`feral-gradient.jsx`).
 *
 * The vendor file is byte-identical to the output of
 * `scripts/build-react-gradient-engine.mjs` and must not be edited; this
 * declaration file is the only TypeScript surface over it.
 */

import type { CSSProperties, ReactElement } from "react";

export interface FeralGradientStyle extends CSSProperties {
  [key: string]: string | number | undefined;
}

export interface FeralGradientProps {
  /** Extra class name appended to `feral-gradient-export`. */
  className?: string;
  /** Inline style overrides merged over the engine's base layout style. */
  style?: FeralGradientStyle;
  /** Animation speed, 0-100. 0 freezes the recipe clock. */
  speed?: number;
  /** Pause the recipe clock (e.g. while off-screen). */
  paused?: boolean;
}

/** A gradient recipe, as authored by the engine's recipe exporter. */
export interface FeralRecipe {
  version: number;
  name: string;
  type: string;
  animated: boolean;
  width: number;
  height: number;
  aspect: number;
  speed: number;
  startT: number;
  blur: number;
  fieldBlur: number;
  grain: number;
  stops: string[];
  divs?: number[] | null;
  mesh?: unknown;
  params?: Record<string, number>;
  size?: number;
  hexStyle?: string;
  ballStyle?: string;
  glintHorizon?: number;
  city?: unknown;
  pixelStyle?: string;
  cover?: number;
  rings?: number;
  weave?: number;
  cube?: unknown;
  shapeForm?: unknown;
  shapeSoften?: number;
  mist?: unknown;
  lines?: unknown[];
  tile?: string;
  warp?: number;
  refract?: number;
}

/**
 * Paint a recipe into a 2D canvas at a point in the recipe clock.
 * The canvas is drawn synchronously; call again when `t` changes.
 */
export function paintRecipe(
  canvas: HTMLCanvasElement,
  recipe: FeralRecipe,
  t?: number,
): void;

/** Animated gradient surface for the baked-in recipe. */
declare const FeralGradient: (props: FeralGradientProps) => ReactElement;
export default FeralGradient;
