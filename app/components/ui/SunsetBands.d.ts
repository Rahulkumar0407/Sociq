import React from "react";

export interface SunsetBandsProps {
  className?: string;
  style?: React.CSSProperties;
  speed?: number;
  paused?: boolean;
}

declare const SunsetBands: React.FC<SunsetBandsProps>;
export default SunsetBands;
export function paintRecipe(...args: any[]): any;
