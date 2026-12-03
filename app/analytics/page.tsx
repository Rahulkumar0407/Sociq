"use client";

import React, { useEffect, useState, Suspense, lazy } from "react";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { Button } from "@/components/ui/button";
import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from "recharts";
import GraphicalNav from "@/app/components/graphical/GraphicalNav";
import GraphicalFooterMobbin from "@/app/components/graphical/GraphicalFooterMobbin";

const AnalyticsMap = lazy(() => import("@/components/analytics/AnalyticsMap"));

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
    <div className="graphical-page min-h-screen relative bg-white text-[#171717] selection:bg-[#FFC24B] selection:text-[#140B12]">
      <GraphicalNav />
      <main id="main-content" className="relative z-[2] bg-white">
        <section className="pt-24 pb-10 px-4 sm:px-8">
          <div className="max-w-[1280px] mx-auto">
            <p className="text-xs uppercase tracking-[0.2em] text-[#EB6101]">Our global reach</p>
            <h1 className="mt-3 text-4xl font-semibold tracking-tight">Ideas travel. So does SOCIQ.</h1>
            <p className="mt-3 max-w-xl text-[#525252]">A growing community, across borders.</p>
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
                    className="rounded-full"
                  >
                    {r.label}
                  </Button>
                ))}
              </div>
            </div>

            {!configured && (
              <div className="mt-8 rounded-xl border border-black/10 p-8 text-center text-[#525252]">
                Analytics not configured.
              </div>
            )}

            {error && (
              <div className="mt-8 rounded-xl border border-red-500/30 p-8 text-center text-red-600">
                {error}
              </div>
            )}

            {loading && (
              <div className="mt-8 grid grid-cols-2 gap-4 md:grid-cols-4">
                {Array.from({ length: 4 }).map((_, i) => (
                  <div key={i} className="h-24 animate-pulse rounded-xl bg-black/5" />
                ))}
              </div>
            )}

            {data && (
              <>
                <section className="mt-8 grid grid-cols-2 gap-4 md:grid-cols-4">
                  <Metric label="Page views" value={data.totals.pageViews} />
                  <Metric label="Active users" value={data.totals.activeUsers} />
                  <Metric label="Countries reached" value={data.totals.countriesReached} />
                  <Metric label="Sessions" value={data.totals.sessions} />
                </section>

                <section className="mt-10 rounded-2xl border border-black/10 bg-white p-4 shadow-sm">
                  <Suspense fallback={<div className="h-[420px] animate-pulse rounded-xl bg-black/5" />}>
                    <AnalyticsMap countries={data.countries} selected={selected} onSelect={setSelected} search={search} />
                  </Suspense>
                </section>

                <div className="mt-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                  <input
                    type="text"
                    placeholder="Search country"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    className="w-full sm:max-w-xs rounded-lg border border-black/10 bg-white px-3 py-2 text-sm"
                  />
                  <div className="flex items-center gap-2 text-xs text-[#6B6B6B]">
                    <span>No data</span>
                    <span className="h-3 w-24 rounded" style={{ background: "linear-gradient(90deg, rgb(255,189,89), rgb(255,154,90), rgb(255,141,119), rgb(223,138,151), rgb(67,33,50))" }} />
                    <span>High traffic</span>
                  </div>
                </div>

                {selected && (
                  <div className="mt-4 rounded-xl border border-black/10 p-4">
                    <h3 className="font-semibold">{selected.country}</h3>
                    <p className="text-sm text-[#525252]">
                      Page views: {selected.pageViews} · Active users: {selected.activeUsers} · Sessions: {selected.sessions}
                    </p>
                  </div>
                )}

                <section className="mt-10">
                  <h2 className="text-xl font-semibold">Country breakdown</h2>
                  <div className="mt-4 overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead>
                        <tr className="text-left text-[#6B6B6B]">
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
                            <td colSpan={5} className="py-6 text-center text-[#9CA3AF]">
                              No countries match.
                            </td>
                          </tr>
                        )}
                        {filteredCountries.map((c) => (
                          <tr key={c.countryId || c.country} className="border-t border-black/5">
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

                <section className="mt-10">
                  <h2 className="text-xl font-semibold">Traffic over time</h2>
                  <div className="mt-4 h-64 w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <LineChart data={data.daily}>
                        <CartesianGrid strokeDasharray="3 3" stroke="rgba(0,0,0,0.08)" />
                        <XAxis dataKey="date" stroke="#6B6B6B" tick={{ fontSize: 10 }} />
                        <YAxis stroke="#6B6B6B" tick={{ fontSize: 10 }} />
                        <Tooltip />
                        <Line type="monotone" dataKey="pageViews" stroke="#EB6101" dot={false} />
                        <Line type="monotone" dataKey="sessions" stroke="#171717" dot={false} />
                      </LineChart>
                    </ResponsiveContainer>
                  </div>
                </section>

                <p className="mt-10 text-xs text-[#6B6B6B]">
                  Google Analytics · Last updated: {new Date(data.generatedAt).toLocaleString()}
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
    <div className="rounded-xl border border-black/10 bg-white p-4">
      <p className="text-xs uppercase tracking-wider text-[#6B6B6B]">{label}</p>
      <p className="mt-2 text-2xl font-semibold">{value.toLocaleString()}</p>
    </div>
  );
}