import type { FeralRecipe } from "./feral-gradient";

/**
 * The "Sunset bands" recipe, verbatim from the supplied theme JSON
 * (the same recipe baked into `feral-gradient.jsx`).
 *
 *   stops   Eggshell → Kerria Gold → Vermilion → Aubergine
 *   divs    band boundaries at 0.25 / 0.5 / 0.75
 *   softness 26 (band-edge blend), wave 12 (boundary drift), angle 0 (bands
 *           stack vertically: eggshell at the top, aubergine at the bottom)
 *   grain   4 (overlay noise)
 *   speed   26 (engine normalises this to a ~1.9× slow-down of the base clock)
 *
 * Used by `SunsetSpectrumStrip` through the engine's `paintRecipe` export;
 * the animated panel uses the default export, which paints this same recipe.
 */
export const sunsetBandsRecipe: FeralRecipe = {
  version: 1,
  name: "Sunset bands",
  type: "STRIPE",
  animated: true,
  width: 2048,
  height: 1506,
  aspect: 1.3598937583001327,
  speed: 26,
  startT: 24.120591200000035,
  blur: 0,
  fieldBlur: 0,
  grain: 4,
  stops: ["#FFF1CF", "#F8B500", "#EB6101", "#824880"],
  divs: [0.25, 0.5, 0.75],
  mesh: null,
  params: { angle: 0, softness: 26, wave: 12 },
  size: 50,
  hexStyle: "hive",
  ballStyle: "convex",
  glintHorizon: 0.44,
  city: null,
  pixelStyle: "quilt",
  cover: 50,
  rings: 12,
  weave: 20,
  cube: null,
  shapeForm: null,
  shapeSoften: 0,
  mist: null,
  lines: [],
  tile: "square",
  warp: 0,
  refract: 50,
};

/**
 * The same recipe turned through 90°, so the bands read left → right
 * (eggshell → gold → vermilion → aubergine) — the spectrum used by the
 * fixed top strip. Only the orientation changes; stops, dividers, softness
 * and wave are untouched.
 */
export const sunsetSpectrumRecipe: FeralRecipe = {
  ...sunsetBandsRecipe,
  params: { ...sunsetBandsRecipe.params, angle: 90 },
};

/** The four band stops, exposed for CSS (e.g. the spectrum strip fallback). */
export const sunsetBandStops = sunsetBandsRecipe.stops;
