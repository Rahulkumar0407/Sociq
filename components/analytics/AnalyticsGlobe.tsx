"use client";

import React, { useEffect, useRef, useState } from "react";
import dynamic from "next/dynamic";

const Globe = dynamic(() => import("react-globe.gl"), { ssr: false });

interface CountryRow {
  country: string;
  countryId: string;
  pageViews: number;
  activeUsers: number;
  sessions: number;
}

export default function AnalyticsGlobe({
  countries,
  selected,
  onSelect,
}: {
  countries: CountryRow[];
  selected: CountryRow | null;
  onSelect: (c: CountryRow | null) => void;
}) {
  const globeRef = useRef<any>(null);
  const [hover, setHover] = useState<string | null>(null);
  const [geo, setGeo] = useState<any[]>([]);

  useEffect(() => {
    fetch("https://raw.githubusercontent.com/holtzy/D3-graph-gallery/master/DATA/world.geojson")
      .then((r) => r.json())
      .then((g) => setGeo(g.features ?? []))
      .catch(() => setGeo([]));
  }, []);

  const trafficByCountry = new Map(countries.map((c) => [c.country.toLowerCase(), c]));
  const maxViews = Math.max(1, ...countries.map((c) => c.pageViews));

  const colorFor = (name: string, views: number) => {
    if (!views) return "rgba(255,255,255,0.06)";
    const t = views / maxViews;
    const r = Math.round(180 + 75 * t);
    const g = Math.round(100 + 60 * t);
    const b = Math.round(40 + 20 * t);
    return `rgba(${r},${g},${b},0.85)`;
  };

  const polygonsData = geo.map((f: any) => {
    const name = f?.properties?.name ?? "";
    const row = trafficByCountry.get(String(name).toLowerCase());
    return { ...f, country: name, row, color: colorFor(name, row?.pageViews ?? 0) };
  });

  useEffect(() => {
    if (globeRef.current) {
      globeRef.current.controls().autoRotate = true;
      globeRef.current.controls().autoRotateSpeed = 0.4;
    }
  }, [geo]);

  useEffect(() => {
    if (typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      if (globeRef.current) globeRef.current.controls().autoRotate = false;
    }
  }, [geo]);

  return (
    <div className="relative h-[420px] w-full overflow-hidden rounded-xl border border-white/10">
      <Globe
        ref={globeRef}
        globeImageUrl="//unpkg.com/three-globe/example/img/earth-blue-marble.jpg"
        polygonsData={polygonsData}
        polygonAltitude={0.005}
        polygonCapColor={(d: any) => (hover === d.country ? "#fbbf24" : d.color)}
        polygonSideColor={() => "rgba(255,255,255,0.03)"}
        polygonStrokeColor={() => "rgba(255,255,255,0.15)"}
        onPolygonHover={(d: any) => setHover(d?.country ?? null)}
        onPolygonClick={(d: any) => {
          const row = d?.row;
          if (row) onSelect(row);
          else {
            const c = countries.find((x) => x.country === d?.country);
            if (c) onSelect(c);
          }
        }}
        height={420}
      />
      <div className="pointer-events-none absolute bottom-3 left-3 text-xs text-white/50">
        Drag to rotate · Scroll to zoom
      </div>
    </div>
  );
}