"use client";

import React, { useEffect, useState, Suspense, lazy } from "react";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { Button } from "@/components/ui/button";
import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from "recharts";

const AnalyticsGlobe = lazy(() => import("@/components/analytics/AnalyticsGlobe"));

interface CountryRow {
  country: string;
  countryId: string;
  pageViews: number;
  activeUsers: number;
  sessions: number;
}

interface Report {
  totals: { pageViews: number; activeUsers: number; sessions: number; countriesReached: number };
  countries: CountryRow[];
  daily: { date: string; pageViews: number; activeUsers: number; sessions: number }[];
  startDate: string;
  endDate: string;
  generatedAt: string;
}

export default function AnalyticsPage() {
  const [range, setRange] = useState("30d");
  const [data, setData] = useState<Report | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [configured, setConfigured] = useState(true);
  const [selected, setSelected] = useState<CountryRow | null>(null);
  const [search, setSearch] = useState("");

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    fetch(`/api/analytics?range=${range}`)
      .then(async (r) => {
        const json = await r.json();
        if (cancelled) return;
        if (json.configured === false) {
          setConfigured(false);
          setData(null);
          return;
        }
        if (json.error && !json.totals) {
          setError(json.error);
          setData(null);
          return;
        }
        setConfigured(true);
        setData(json as Report);
      })
      .catch((e) => {
        if (!cancelled) setError(e?.message ?? "Failed to load");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [range]);

  const filteredCountries = (data?.countries ?? []).filter((c) =>
    c.country.toLowerCase().includes(search.toLowerCase()),
  );

  const totalViews = data?.totals.pageViews ?? 0;

  return (
    <main className="min-h-screen bg-[#0B0D12] text-white">
      <div className="mx-auto max-w-6xl px-6 py-10">
        <Link href="/" className="inline-flex items-center gap-2 text-sm text-white/60 hover:text-white">
          <ArrowLeft className="h-4 w-4" /> Back to SOCIQ
        </Link>

        <header className="mt-10">
          <p className="text-xs uppercase tracking-[0.2em] text-amber-400">Our global reach</p>
          <h1 className="mt-3 text-4xl font-semibold tracking-tight">SOCIQ around the world.</h1>
          <p className="mt-3 max-w-xl text-white/60">
            Explore how our community is growing across the globe.
          </p>
        </header>

        {/* Date filters */}
        <div className="mt-8 flex flex-wrap gap-2">
          {[
            { key: "7d", label: "Last 7 days" },
            { key: "30d", label: "Last 30 days" },
            { key: "90d", label: "Last 90 days" },
          ].map((r) => (
            <Button
              key={r.key}
              variant={range === r.key ? "default" : "outline"}
              onClick={() => setRange(r.key)}
              className="rounded-full"
            >
              {r.label}
            </Button>
          ))}
        </div>

        {!configured && (
          <div className="mt-12 rounded-xl border border-white/10 p-8 text-center text-white/60">
            Analytics not configured.
          </div>
        )}

        {error && (
          <div className="mt-12 rounded-xl border border-red-500/30 p-8 text-center text-red-300">
            {error}
          </div>
        )}

        {loading && (
          <div className="mt-12 grid grid-cols-2 gap-4 md:grid-cols-4">
            {Array.from({ length: 4 }).map((_, i) => (
              <div key={i} className="h-24 animate-pulse rounded-xl bg-white/5" />
            ))}
          </div>
        )}

        {data && (
          <>
            {/* Summary metrics */}
            <section className="mt-12 grid grid-cols-2 gap-4 md:grid-cols-4">
              <Metric label="Page views" value={data.totals.pageViews} />
              <Metric label="Active users" value={data.totals.activeUsers} />
              <Metric label="Countries reached" value={data.totals.countriesReached} />
              <Metric label="Sessions" value={data.totals.sessions} />
            </section>

            {/* Globe */}
            <section className="mt-12">
              {typeof window !== "undefined" && !window.WebGLRenderingContext ? (
                <div className="rounded-xl border border-white/10 p-6 text-white/60">
                  WebGL is unavailable. See the country table below.
                </div>
              ) : (
                <Suspense fallback={<div className="h-[420px] animate-pulse rounded-xl bg-white/5" />}>
                  <AnalyticsGlobe
                    countries={data.countries}
                    selected={selected}
                    onSelect={setSelected}
                  />
                </Suspense>
              )}
              {selected && (
                <div className="mt-4 rounded-xl border border-white/10 p-4">
                  <h3 className="font-semibold">{selected.country}</h3>
                  <p className="text-sm text-white/60">
                    Page views: {selected.pageViews} · Active users: {selected.activeUsers} · Sessions: {selected.sessions}
                  </p>
                </div>
              )}
            </section>

            {/* Country breakdown */}
            <section className="mt-12">
              <h2 className="text-xl font-semibold">Country breakdown</h2>
              <input
                type="text"
                placeholder="Search country"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="mt-4 w-full rounded-lg border border-white/10 bg-white/5 px-3 py-2 text-sm"
              />
              <div className="mt-4 overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="text-left text-white/50">
                      <th className="py-2">Country</th>
                      <th className="py-2">Page views</th>
                      <th className="py-2">Active users</th>
                      <th className="py-2">Sessions</th>
                      <th className="py-2">% of views</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredCountries.length === 0 && (
                      <tr>
                        <td colSpan={5} className="py-6 text-center text-white/40">
                          No countries match.
                        </td>
                      </tr>
                    )}
                    {filteredCountries.map((c) => (
                      <tr key={c.countryId || c.country} className="border-t border-white/5">
                        <td className="py-2">{c.country}</td>
                        <td className="py-2">{c.pageViews}</td>
                        <td className="py-2">{c.activeUsers}</td>
                        <td className="py-2">{c.sessions}</td>
                        <td className="py-2">
                          {totalViews ? ((c.pageViews / totalViews) * 100).toFixed(1) : "0.0"}%
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>

            {/* Traffic over time */}
            <section className="mt-12">
              <h2 className="text-xl font-semibold">Traffic over time</h2>
              <div className="mt-4 h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={data.daily}>
                    <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.1)" />
                    <XAxis dataKey="date" stroke="rgba(255,255,255,0.5)" tick={{ fontSize: 10 }} />
                    <YAxis stroke="rgba(255,255,255,0.5)" tick={{ fontSize: 10 }} />
                    <Tooltip />
                    <Line type="monotone" dataKey="pageViews" stroke="#fbbf24" dot={false} />
                    <Line type="monotone" dataKey="sessions" stroke="#60a5fa" dot={false} />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </section>

            <p className="mt-10 text-xs text-white/40">
              Last updated: {new Date(data.generatedAt).toLocaleString()}
            </p>
          </>
        )}
      </div>
    </main>
  );
}

function Metric({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-xl border border-white/10 p-4">
      <p className="text-xs uppercase tracking-wider text-white/50">{label}</p>
      <p className="mt-2 text-2xl font-semibold">{value.toLocaleString()}</p>
    </div>
  );
}