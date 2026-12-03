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

  const reportable = React.useMemo(() => countries.filter((c) => c.country !== "Other (small counts)"), [countries]);
  const NAME_ALIASES: Record<string, string> = {
    "united states": "USA",
    "united states of america": "USA",
    "russia": "Russia",
    "russian federation": "Russia",
    "south korea": "South Korea",
    "republic of korea": "South Korea",
    "north korea": "North Korea",
    "democratic people's republic of korea": "North Korea",
    "iran": "Iran",
    "iran (islamic republic of)": "Iran",
    "syria": "Syria",
    "syrian arab republic": "Syria",
    "vietnam": "Vietnam",
    "viet nam": "Vietnam",
    "laos": "Laos",
    "lao people's democratic republic": "Laos",
    "bolivia": "Bolivia",
    "bolivia (plurinational state of)": "Bolivia",
    "tanzania": "Tanzania",
    "united republic of tanzania": "Tanzania",
    "venezuela": "Venezuela",
    "venezuela (bolivarian republic of)": "Venezuela",
    "moldova": "Moldova",
    "republic of moldova": "Moldova",
    "czechia": "Czechia",
    "czech republic": "Czechia",
    "uk": "United Kingdom",
    "united kingdom": "United Kingdom",
  };

  const resolveGeoName = (country: string): string => {
    const key = country.toLowerCase().trim();
    return NAME_ALIASES[key] || country;
  };

  const byName = React.useMemo(() => {
    const m = new Map<string, CountryRow>();
    for (const c of reportable) {
      m.set(resolveGeoName(c.country).toLowerCase(), c);
      m.set(c.country.toLowerCase(), c);
    }
    if (typeof window !== "undefined") console.log("AnalyticsMap byName keys:", Array.from(m.keys()));
    return m;
  }, [reportable]);
  const maxViews = React.useMemo(() => Math.max(1, ...reportable.map((c) => c.pageViews)), [reportable]);

  const colorFor = React.useCallback((name: string) => {
    const row = byName.get(resolveGeoName(name).toLowerCase());
    if (!row || row.pageViews <= 0) return "#2a2d35";
    const t = row.pageViews / maxViews;
    // Social flare: amber -> orange -> coral -> pink -> plum
    const stops = [
      [255, 189, 89],
      [255, 154, 90],
      [255, 141, 119],
      [223, 138, 151],
      [67, 33, 50],
    ];
    const idx = t * (stops.length - 1);
    const i = Math.floor(idx);
    const f = idx - i;
    const a = stops[Math.min(i, stops.length - 1)];
    const b = stops[Math.min(i + 1, stops.length - 1)];
    const r = Math.round(a[0] + (b[0] - a[0]) * f);
    const g = Math.round(a[1] + (b[1] - a[1]) * f);
    const bl = Math.round(a[2] + (b[2] - a[2]) * f);
    return `rgb(${r}, ${g}, ${bl})`;
  }, [byName, maxViews]);

  const handleZoomIn = () => setPosition((p) => ({ ...p, zoom: Math.min(p.zoom * 1.5, 8) }));
  const handleZoomOut = () => setPosition((p) => ({ ...p, zoom: Math.max(p.zoom / 1.5, 1) }));
  const handleReset = () => setPosition({ coordinates: [0, 0], zoom: 1 });

  // highlight searched country
  const highlightName = search.trim().toLowerCase();

  return (
    <div className="relative w-full">
      <div className="absolute right-3 top-3 z-10 flex flex-col gap-2">
        <button onClick={handleZoomIn} className="rounded bg-black/70 px-2 py-1 text-xs text-white hover:bg-black/90">+</button>
        <button onClick={handleZoomOut} className="rounded bg-black/70 px-2 py-1 text-xs text-white hover:bg-black/90">−</button>
        <button onClick={handleReset} className="rounded bg-black/70 px-2 py-1 text-xs text-white hover:bg-black/90">Reset</button>
      </div>

      {React.useMemo(() => (
        <ComposableMap projectionConfig={{ scale: 147 }} width={800} height={420} style={{ width: "100%", height: "auto" }}>
          <ZoomableGroup zoom={position.zoom} center={position.coordinates as [number, number]} onMoveEnd={(pos: any) => setPosition({ coordinates: pos.coordinates ?? [0, 0], zoom: pos.zoom ?? 1 })}>
            <Geographies geography="/world.geojson">
              {({ geographies }: any) =>
                geographies.map((geo: any) => {
                  const name = geo.properties?.name ?? "";
                  const row = byName.get(resolveGeoName(name).toLowerCase());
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