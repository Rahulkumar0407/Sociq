"use client";

import "@/app/globals.css";
import React, { useEffect, useMemo, useState, Suspense, lazy } from "react";
import { Button } from "@/components/ui/button";
import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from "recharts";
import GraphicalNav from "@/app/components/graphical/GraphicalNav";
import GraphicalFooterMobbin from "@/app/components/graphical/GraphicalFooterMobbin";
import type { AnalyticsCountryRow } from "@/components/analytics/AnalyticsMap";

const AnalyticsMap = lazy(() => import("@/components/analytics/AnalyticsMap"));

interface Report {
  status?: "zero_traffic" | "reportable" | "suppressed_low_volume";
  totals: { pageViews: number; activeUsers: number; sessions: number; countriesReached: number };
  countries: AnalyticsCountryRow[];
  daily: { date: string; pageViews: number; activeUsers: number; sessions: number }[];
  unknownLocations?: { pageViews: number; activeUsers: number; sessions: number };
  suppressedSummary?: { countryCount: number; pageViews: number; sessions: number };
  startDate: string;
  endDate: string;
  generatedAt: string;
  stale?: boolean;
}

export default function AnalyticsPage() {
  const [range, setRange] = useState("30d");
  const [data, setData] = useState<Report | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [configured, setConfigured] = useState(true);
  const [selected, setSelected] = useState<AnalyticsCountryRow | null>(null);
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
        if (!cancelled) setError(e?.message ?? "Failed to load analytics");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [range]);

  const filteredCountries = useMemo(
    () =>
      (data?.countries ?? []).filter((c) =>
        c.country.toLowerCase().includes(search.toLowerCase()),
      ),
    [data?.countries, search],
  );

  const totalViews = data?.totals.pageViews ?? 0;

  return (
    <div className="graphical-page min-h-screen relative bg-[#FFFDF7] text-[#2B0F20] selection:bg-[#FFC24B] selection:text-[#2B0F20] dark:bg-[#090909] dark:text-[#F5F5F5] dark:selection:text-[#090909]">
      <GraphicalNav />
      <main id="main-content" className="relative z-[2] bg-[#FFFDF7]">
        <section className="pt-24 pb-10 px-4 sm:px-8">
          <div className="max-w-[1280px] mx-auto">
            <p className="text-xs uppercase tracking-[0.2em] text-[#8A2E5E] font-semibold">Our global reach</p>
            <h1 className="mt-3 text-4xl font-semibold tracking-tight text-[#2B0F20]">Ideas travel. So does SOCIQ.</h1>
            <p className="mt-3 max-w-xl text-[#6E3855]">
              Real, aggregate traffic metrics across regions. Zero fabricated counts.
            </p>
          </div>
        </section>

        <section className="px-4 sm:px-8 pb-16">
          <div className="max-w-[1280px] mx-auto">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
              <h2 className="text-xl font-semibold">Global reach</h2>
              <div className="flex gap-2">
                {[
                  { key: "7d", label: "7 days" },
                  { key: "30d", label: "30 days" },
                  { key: "90d", label: "90 days" },
                ].map((r) => (
                  <Button
                    key={r.key}
                    variant={range === r.key ? "default" : "outline"}
                    onClick={() => { setRange(r.key); setSelected(null); }}
                    className={`rounded-full ${
                      range === r.key
                        ? "bg-[#2B0F20] text-[#FFF6DE] hover:bg-[#8A2E5E]"
                        : "border-[#2B0F20]/20 bg-white text-[#2B0F20] hover:bg-[#FFF6DE]"
                    }`}
                  >
                    {r.label}
                  </Button>
                ))}
              </div>
            </div>

            {!configured && (
              <div className="mt-8 rounded-xl border border-[#2B0F20]/15 bg-white p-8 text-center text-[#6E3855]">
                Analytics is not configured in this environment.
              </div>
            )}

            {error && (
              <div role="alert" className="mt-8 rounded-xl border border-rose-500/30 bg-rose-50 p-8 text-center text-rose-700">
                {error}
              </div>
            )}

            {loading && (
              <div className="mt-8 grid grid-cols-2 gap-4 md:grid-cols-4">
                {Array.from({ length: 4 }).map((_, i) => (
                  <div key={i} className="h-24 animate-pulse rounded-xl bg-[#2B0F20]/5" />
                ))}
              </div>
            )}

            {data && (
              <>
                {data.stale && (
                  <div className="mt-4 rounded-xl border border-[#FFC24B] bg-[#FFF6DE] px-4 py-2.5 text-xs text-[#2B0F20]">
                    Showing cached analytics snapshot while the live provider refreshes.
                  </div>
                )}

                <section className="mt-8 grid grid-cols-2 gap-4 md:grid-cols-4">
                  <Metric label="Page views" value={data.totals.pageViews} />
                  <Metric label="Active users" value={data.totals.activeUsers} />
                  <Metric label="Countries reached" value={data.totals.countriesReached} />
                  <Metric label="Sessions" value={data.totals.sessions} />
                </section>

                {data.status === "zero_traffic" && (
                  <div className="mt-6 rounded-xl border border-[#2B0F20]/10 bg-white p-4 text-sm text-[#6E3855]">
                    No traffic recorded for this date range ({data.startDate} to {data.endDate}).
                  </div>
                )}

                {data.status === "suppressed_low_volume" && (
                  <div className="mt-6 rounded-xl border border-[#FFC24B]/60 bg-[#FFF6DE] p-4 text-sm text-[#2B0F20]">
                    Geographic breakdown is withheld for privacy because all regional traffic is below the minimum reporting threshold.
                    {data.suppressedSummary && data.suppressedSummary.countryCount > 0 && (
                      <span className="ml-1">
                        ({data.suppressedSummary.countryCount} region(s), {data.suppressedSummary.pageViews} page views).
                      </span>
                    )}
                  </div>
                )}

                <section className="mt-8 rounded-2xl border border-[#2B0F20]/10 bg-white p-4">
                  <Suspense fallback={<div className="h-[420px] animate-pulse rounded-xl bg-[#2B0F20]/5" />}>
                    <AnalyticsMap countries={data.countries} selected={selected} onSelect={setSelected} search={search} />
                  </Suspense>
                </section>

                <div className="mt-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                  <input
                    type="text"
                    aria-label="Search country"
                    placeholder="Search country"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    className="w-full sm:max-w-xs rounded-lg border border-[#2B0F20]/15 bg-white px-3 py-2 text-sm text-[#2B0F20]"
                  />
                  <div className="flex items-center gap-2 text-xs text-[#6E3855]">
                    <span className="inline-block h-3 w-3 rounded border border-[#2B0F20]/20 bg-[#EFE9DC]" />
                    <span>No data</span>
                    <span
                      className="h-3 w-28 rounded"
                      style={{
                        background:
                          "linear-gradient(90deg, #FFD98E, #FFC24B, #F4664D, #C2415E, #8A2E5E)",
                      }}
                    />
                    <span>High traffic</span>
                  </div>
                </div>

                {selected && (
                  <div className="mt-4 rounded-xl border border-[#2B0F20]/15 bg-white p-4">
                    <h3 className="font-semibold">{selected.country}</h3>
                    <p className="text-sm text-[#6E3855]">
                      Page views: {selected.pageViews.toLocaleString()} · Active users: {selected.activeUsers.toLocaleString()} · Sessions: {selected.sessions.toLocaleString()}
                    </p>
                  </div>
                )}

                <section className="mt-10">
                  <h2 className="text-xl font-semibold">Country breakdown</h2>
                  {data.unknownLocations && data.unknownLocations.pageViews > 0 && (
                    <p className="mt-1 text-xs text-[#6E3855]">
                      {data.unknownLocations.pageViews.toLocaleString()} page view(s) had unknown geographic location.
                    </p>
                  )}
                  <div className="mt-4 overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead>
                        <tr className="text-left text-[#6E3855]">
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
                            <td colSpan={5} className="py-6 text-center text-[#966981]">
                              {data.status === "suppressed_low_volume"
                                ? "Country-level rows withheld due to low-volume privacy threshold."
                                : "No reportable countries in this range."}
                            </td>
                          </tr>
                        )}
                        {filteredCountries.map((c) => (
                          <tr key={c.iso3 || c.countryId || c.country} className="border-t border-[#2B0F20]/10">
                            <td className="py-2 font-medium">{c.country}</td>
                            <td className="py-2">{c.pageViews.toLocaleString()}</td>
                            <td className="py-2">{c.activeUsers.toLocaleString()}</td>
                            <td className="py-2">{c.sessions.toLocaleString()}</td>
                            <td className="py-2">
                              {totalViews ? ((c.pageViews / totalViews) * 100).toFixed(1) : "0.0"}%
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </section>

                <section className="mt-10">
                  <h2 className="text-xl font-semibold">Traffic over time</h2>
                  <div className="mt-4 h-64 w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <LineChart data={data.daily}>
                        <CartesianGrid strokeDasharray="3 3" stroke="rgba(43,15,32,0.08)" />
                        <XAxis dataKey="date" stroke="#6E3855" tick={{ fontSize: 10 }} />
                        <YAxis stroke="#6E3855" tick={{ fontSize: 10 }} />
                        <Tooltip />
                        <Line type="monotone" dataKey="pageViews" stroke="#F4664D" strokeWidth={2} dot={false} />
                        <Line type="monotone" dataKey="sessions" stroke="#8A2E5E" strokeWidth={2} dot={false} />
                      </LineChart>
                    </ResponsiveContainer>
                  </div>
                </section>

                <p className="mt-10 text-xs text-[#6E3855]">
                  Google Analytics · {data.startDate} to {data.endDate} · Last updated: {new Date(data.generatedAt).toLocaleString()}
                </p>
              </>
            )}
          </div>
        </section>
      </main>
      <GraphicalFooterMobbin />
    </div>
  );
}

function Metric({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-xl border border-[#2B0F20]/10 bg-white p-4">
      <p className="text-xs uppercase tracking-wider text-[#6E3855]">{label}</p>
      <p className="mt-2 text-2xl font-semibold text-[#2B0F20]">{value.toLocaleString()}</p>
    </div>
  );
}
