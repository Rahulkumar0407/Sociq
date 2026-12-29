export interface SplineKeyframe {
  t: number;
  x: number;
  y: number;
}

export interface SplinePoint {
  x: number;
  y: number;
}

// Spline keyframes for the Left Arch (Instagram Hearts)
// Curves down from far-left to trough, then climbs steeply to an arch crest, then tucks behind the note
export const leftKeyframes: readonly SplineKeyframe[] = [
  { t: 0.0, x: -620, y: 240 },
  { t: 0.15, x: -550, y: 300 },
  { t: 0.3, x: -480, y: 400 },
  { t: 0.44, x: -430, y: 515 }, // Trough
  { t: 0.54, x: -395, y: 505 },
  { t: 0.68, x: -350, y: 395 },
  { t: 0.8, x: -310, y: 270 },
  { t: 0.92, x: -270, y: 170 }, // Crest
  { t: 1.0, x: -210, y: 195 }, // Tucks behind note
];

// Spline keyframes for the Right Arch (LinkedIn Likes & X Stars)
// Emerges from behind top-right of note, crests, then cascades down to bottom-right
export const rightKeyframes: readonly SplineKeyframe[] = [
  { t: 0.0, x: 210, y: 195 }, // Emerges from behind note
  { t: 0.12, x: 270, y: 170 }, // Crest
  { t: 0.28, x: 350, y: 200 },
  { t: 0.44, x: 430, y: 260 },
  { t: 0.6, x: 500, y: 350 },
  { t: 0.76, x: 550, y: 450 },
  { t: 0.88, x: 580, y: 535 },
  { t: 1.0, x: 605, y: 605 }, // Bottom right
];

export function interpolateSpline(kfs: readonly SplineKeyframe[], t: number): SplinePoint {
  const clampedT = Math.max(0, Math.min(1, t));
  let i = 0;
  while (i < kfs.length - 1 && kfs[i + 1].t < clampedT) i++;
  if (i >= kfs.length - 1) return kfs[kfs.length - 1];
  const k1 = kfs[i];
  const k2 = kfs[i + 1];
  const localT = (clampedT - k1.t) / (k2.t - k1.t);
  const s = localT * localT * (3 - 2 * localT);
  return {
    x: k1.x + (k2.x - k1.x) * s,
    y: k1.y + (k2.y - k1.y) * s,
  };
}

export const COUNT = 44;
