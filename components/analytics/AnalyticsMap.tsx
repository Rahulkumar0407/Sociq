"use client";

import React, { useState } from "react";
import { ComposableMap, Geographies, Geography, ZoomableGroup } from "react-simple-maps";

interface CountryRow {
  country: string;
  countryId: string;
  pageViews: number;
  activeUsers: number;
  sessions: number;
}

export default function AnalyticsMap({
  countries,
  selected,
  onSelect,
  search,
}: {
  countries: CountryRow[];
  selected: CountryRow | null;
  onSelect: (c: CountryRow | null) => void;
  search: string;
}) {
  const [tooltip, setTooltip] = useState<{ name: string; x: number; y: number; row?: CountryRow } | null>(null);
  const [position, setPosition] = useState({ coordinates: [0, 0], zoom: 1 });

  const byName = React.useMemo(() => new Map(countries.map((c) => [c.country.toLowerCase(), c])), [countries]);
  const maxViews = React.useMemo(() => Math.max(1, ...countries.map((c) => c.pageViews)), [countries]);

  const colorFor = React.useCallback((name: string) => {
    const row = byName.get(name.toLowerCase());
    if (!row || row.pageViews <= 0) return "#2a2d35";
    const t = row.pageViews / maxViews;
    // Social flare gradient: amber -> orange -> plum
    const r = Math.round(255 - 180 * t);
    const g = Math.round(189 - 120 * t);
    const b = Math.round(89 + 40 * t - 60 * t);
    return `rgb(${r}, ${g}, ${b})`;
  }, [byName, maxViews]);

  const handleZoomIn = () => setPosition((p) => ({ ...p, zoom: Math.min(p.zoom * 1.5, 8) }));
  const handleZoomOut = () => setPosition((p) => ({ ...p, zoom: Math.max(p.zoom / 1.5, 1) }));
  const handleReset = () => setPosition({ coordinates: [0, 0], zoom: 1 });

  // highlight searched country
  const highlightName = search.trim().toLowerCase();

  return (
    <div className="relative w-full">
      <div className="absolute right-3 top-3 z-10 flex flex-col gap-2">
        <button onClick={handleZoomIn} className="rounded bg-white/10 px-2 py-1 text-xs text-white hover:bg-white/20">+</button>
        <button onClick={handleZoomOut} className="rounded bg-white/10 px-2 py-1 text-xs text-white hover:bg-white/20">−</button>
        <button onClick={handleReset} className="rounded bg-white/10 px-2 py-1 text-xs text-white hover:bg-white/20">Reset</button>
      </div>

      {React.useMemo(() => (
        <ComposableMap projectionConfig={{ scale: 147 }} width={800} height={420} style={{ width: "100%", height: "auto" }}>
          <ZoomableGroup zoom={position.zoom} center={position.coordinates as [number, number]} onMoveEnd={(pos: any) => setPosition({ coordinates: pos.coordinates ?? [0, 0], zoom: pos.zoom ?? 1 })}>
            <Geographies geography="/world.geojson">
              {({ geographies }: any) =>
                geographies.map((geo: any) => {
                  const name = geo.properties?.name ?? "";
                  const row = byName.get(name.toLowerCase());
                  const isHighlighted = highlightName && name.toLowerCase().includes(highlightName);
                  const isSelected = selected?.country?.toLowerCase() === name.toLowerCase();
                  return (
                    <Geography
                      key={geo.rsmKey}
                      geography={geo}
                      fill={isSelected ? "#fbbf24" : isHighlighted ? "#f59e0b" : colorFor(name)}
                      stroke="rgba(255,255,255,0.15)"
                      strokeWidth={0.5}
                      style={{
                        default: { outline: "none" },
                        hover: { outline: "none", fill: "#fbbf24" },
                        pressed: { outline: "none" },
                      } as any}
                      onMouseEnter={(e: any) => {
                        setTooltip({ name, x: e.clientX, y: e.clientY, row });
                      }}
                      onMouseMove={(e: any) => {
                        setTooltip((t) => (t ? { ...t, x: e.clientX, y: e.clientY } : t));
                      }}
                      onMouseLeave={() => setTooltip(null)}
                      onClick={() => onSelect(row ?? null)}
                    />
                  );
                })
              }
            </Geographies>
          </ZoomableGroup>
        </ComposableMap>
      ), [position, byName, highlightName, selected, colorFor, onSelect])}

      {tooltip && (
        <div
          className="pointer-events-none fixed z-50 rounded border border-white/10 bg-[#1a1d24] px-3 py-2 text-xs text-white shadow-lg"
          style={{ left: tooltip.x + 12, top: tooltip.y + 12 }}
        >
          <div className="font-semibold">{tooltip.name}</div>
          {tooltip.row ? (
            <>
              <div>Visitors: {tooltip.row.activeUsers}</div>
              <div>Page views: {tooltip.row.pageViews}</div>
              <div>Sessions: {tooltip.row.sessions}</div>
            </>
          ) : (
            <div className="text-white/50">No data</div>
          )}
        </div>
      )}
    </div>
  );
}