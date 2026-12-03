"use client";

import React, { useCallback, useMemo, useState } from "react";
import { ComposableMap, Geographies, Geography, ZoomableGroup } from "react-simple-maps";
import { resolveCountryIso3 } from "@/lib/analytics/countryIso";

export interface AnalyticsCountryRow {
  country: string;
  countryId: string;
  iso3?: string;
  pageViews: number;
  activeUsers: number;
  sessions: number;
}

const SOLAR_FLARE_STOPS: readonly [number, number, number][] = [
  [255, 217, 142], // #FFD98E — lowest positive traffic (clearly visible)
  [255, 194, 75],  // #FFC24B — Solar Flare Sappan Rose
  [244, 102, 77],  // #F4664D — Solar Flare Wild Plum / Coral
  [194, 65, 94],   // #C2415E — Warm Berry
  [138, 46, 94],   // #8A2E5E — Solar Flare Inked Violet (peak)
];

function computeFlareFill(pageViews: number, maxViews: number): string {
  if (pageViews <= 0) return "";
  // Floor positive traffic at 0.12 so even 1 page view is clearly distinct from zero-traffic neutral.
  const t = Math.max(0.12, Math.min(1, pageViews / Math.max(1, maxViews)));
  const idx = t * (SOLAR_FLARE_STOPS.length - 1);
  const i = Math.floor(idx);
  const f = idx - i;
  const a = SOLAR_FLARE_STOPS[Math.min(i, SOLAR_FLARE_STOPS.length - 1)];
  const b = SOLAR_FLARE_STOPS[Math.min(i + 1, SOLAR_FLARE_STOPS.length - 1)];
  const r = Math.round(a[0] + (b[0] - a[0]) * f);
  const g = Math.round(a[1] + (b[1] - a[1]) * f);
  const bl = Math.round(a[2] + (b[2] - a[2]) * f);
  return `rgb(${r}, ${g}, ${bl})`;
}

interface WorldPathsProps {
  byIso3: Map<string, AnalyticsCountryRow>;
  byName: Map<string, AnalyticsCountryRow>;
  maxViews: number;
  highlightName: string;
  selectedKey: string;
  onSelect: (c: AnalyticsCountryRow | null) => void;
  onHover: (info: { name: string; x: number; y: number; row?: AnalyticsCountryRow } | null) => void;
}

const MemoizedWorldPaths = React.memo(function WorldPaths({
  byIso3,
  byName,
  maxViews,
  highlightName,
  selectedKey,
  onSelect,
  onHover,
}: WorldPathsProps) {
  return (
    <Geographies geography="/world.geojson">
      {({ geographies }) =>
        geographies.map((geo) => {
          const name = String(geo.properties?.name ?? "");
          const geoIso3 = String(geo.id ?? "").trim().toUpperCase() || resolveCountryIso3(undefined, name);
          const row =
            (geoIso3 ? byIso3.get(geoIso3) : undefined) ??
            byName.get(name.toLowerCase());
          const isMatchedSearch =
            Boolean(highlightName) &&
            (name.toLowerCase().includes(highlightName) ||
              (row?.country.toLowerCase().includes(highlightName) ?? false));
          const rowKey = row ? row.iso3 || row.countryId || row.country.toLowerCase() : "";
          const isSelected = Boolean(selectedKey) && rowKey === selectedKey;

          const baseFill =
            row && row.pageViews > 0
              ? computeFlareFill(row.pageViews, maxViews)
              : "var(--analytics-map-neutral, #EFE9DC)";

          const fill = isSelected
            ? "#2B0F20"
            : isMatchedSearch
              ? "#F4664D"
              : baseFill;

          return (
            <Geography
              key={geo.rsmKey}
              geography={geo}
              fill={fill}
              stroke="var(--analytics-map-stroke, rgba(43, 15, 32, 0.16))"
              strokeWidth={isSelected || isMatchedSearch ? 1.1 : 0.55}
              className="outline-none transition-colors duration-150 hover:fill-[#FFC24B]"
              style={{
                outline: "none",
                cursor: row ? "pointer" : "default",
              }}
              onMouseEnter={(e: React.MouseEvent<SVGPathElement>) => {
                onHover({ name, x: e.clientX, y: e.clientY, row });
              }}
              onMouseMove={(e: React.MouseEvent<SVGPathElement>) => {
                onHover({ name, x: e.clientX, y: e.clientY, row });
              }}
              onMouseLeave={() => onHover(null)}
              onClick={() => onSelect(row ?? null)}
            />
          );
        })
      }
    </Geographies>
  );
});

export default function AnalyticsMap({
  countries,
  selected,
  onSelect,
  search,
}: {
  countries: AnalyticsCountryRow[];
  selected: AnalyticsCountryRow | null;
  onSelect: (c: AnalyticsCountryRow | null) => void;
  search: string;
}) {
  const [tooltip, setTooltip] = useState<{
    name: string;
    x: number;
    y: number;
    row?: AnalyticsCountryRow;
  } | null>(null);
  const [position, setPosition] = useState<{ coordinates: [number, number]; zoom: number }>({
    coordinates: [0, 12],
    zoom: 1,
  });

  const { byIso3, byName, maxViews } = useMemo(() => {
    const isoMap = new Map<string, AnalyticsCountryRow>();
    const nameMap = new Map<string, AnalyticsCountryRow>();
    let peak = 1;
    for (const c of countries) {
      if (c.countryId === "OTHER") continue;
      const iso3 = (c.iso3 || resolveCountryIso3(c.countryId, c.country)).toUpperCase();
      if (iso3) isoMap.set(iso3, c);
      if (c.country) nameMap.set(c.country.toLowerCase(), c);
      if (c.pageViews > peak) peak = c.pageViews;
    }
    return { byIso3: isoMap, byName: nameMap, maxViews: peak };
  }, [countries]);

  const highlightName = search.trim().toLowerCase();
  const selectedKey = selected
    ? selected.iso3 || selected.countryId || selected.country.toLowerCase()
    : "";

  const handleZoomIn = useCallback(
    () => setPosition((p) => ({ ...p, zoom: Math.min(p.zoom * 1.5, 8) })),
    [],
  );
  const handleZoomOut = useCallback(
    () => setPosition((p) => ({ ...p, zoom: Math.max(p.zoom / 1.5, 1) })),
    [],
  );
  const handleReset = useCallback(
    () => setPosition({ coordinates: [0, 12], zoom: 1 }),
    [],
  );

  // Never trap normal vertical page scrolling over the map; require Ctrl+wheel or buttons.
  const filterZoomEvent = useCallback((evt: { type?: string; ctrlKey?: boolean }) => {
    if (evt?.type === "wheel") return Boolean(evt.ctrlKey);
    return true;
  }, []);

  return (
    <div
      className="relative w-full overflow-hidden rounded-xl border border-[#2B0F20]/10 bg-[#FFFDF7] dark:border-white/10 dark:bg-[#121620]"
      style={
        {
          "--analytics-map-neutral": "#EFE9DC",
          "--analytics-map-stroke": "rgba(43, 15, 32, 0.16)",
        } as React.CSSProperties
      }
    >
      <div
        className="absolute right-3 top-3 z-10 flex flex-col gap-1.5"
        role="group"
        aria-label="Map zoom controls"
      >
        <button
          type="button"
          onClick={handleZoomIn}
          aria-label="Zoom in"
          className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#2B0F20]/15 bg-white/95 text-sm font-semibold text-[#2B0F20] shadow-sm hover:bg-[#FFF6DE] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FFC24B]"
        >
          +
        </button>
        <button
          type="button"
          onClick={handleZoomOut}
          aria-label="Zoom out"
          className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#2B0F20]/15 bg-white/95 text-sm font-semibold text-[#2B0F20] shadow-sm hover:bg-[#FFF6DE] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FFC24B]"
        >
          −
        </button>
        <button
          type="button"
          onClick={handleReset}
          aria-label="Reset map view"
          className="rounded-lg border border-[#2B0F20]/15 bg-white/95 px-2 py-1 text-[11px] font-medium text-[#2B0F20] shadow-sm hover:bg-[#FFF6DE] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FFC24B]"
        >
          Reset
        </button>
      </div>

      <ComposableMap
        projectionConfig={{ scale: 147 }}
        width={800}
        height={420}
        style={{ width: "100%", height: "auto", display: "block" }}
      >
        <ZoomableGroup
          zoom={position.zoom}
          center={position.coordinates}
          filterZoomEvent={filterZoomEvent}
          onMoveEnd={(pos: { coordinates?: [number, number]; zoom?: number }) =>
            setPosition({
              coordinates: pos.coordinates ?? [0, 12],
              zoom: pos.zoom ?? 1,
            })
          }
        >
          <MemoizedWorldPaths
            byIso3={byIso3}
            byName={byName}
            maxViews={maxViews}
            highlightName={highlightName}
            selectedKey={selectedKey}
            onSelect={onSelect}
            onHover={setTooltip}
          />
        </ZoomableGroup>
      </ComposableMap>

      {tooltip && (
        <div
          role="status"
          className="pointer-events-none fixed z-50 rounded-lg border border-[#2B0F20]/15 bg-[#2B0F20] px-3 py-2 text-xs text-[#FFF6DE] shadow-lg"
          style={{ left: tooltip.x + 12, top: tooltip.y + 12 }}
        >
          <div className="font-semibold">{tooltip.name}</div>
          {tooltip.row ? (
            <>
              <div>Page views: {tooltip.row.pageViews.toLocaleString()}</div>
              <div>Active users: {tooltip.row.activeUsers.toLocaleString()}</div>
              <div>Sessions: {tooltip.row.sessions.toLocaleString()}</div>
            </>
          ) : (
            <div className="text-[#FFF6DE]/70">No recorded traffic</div>
          )}
        </div>
      )}
    </div>
  );
}
