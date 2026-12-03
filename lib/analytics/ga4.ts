import { BetaAnalyticsDataClient } from "@google-analytics/data";

export interface Ga4CountryRow {
  country: string;
  countryId: string;
  pageViews: number;
  activeUsers: number;
  sessions: number;
}

export interface Ga4Totals {
  pageViews: number;
  activeUsers: number;
  sessions: number;
  countriesReached: number;
}

export interface Ga4Report {
  totals: Ga4Totals;
  countries: Ga4CountryRow[];
  startDate: string;
  endDate: string;
  generatedAt: string;
}

const RANGE_DAYS: Record<string, number> = {
  "7d": 7,
  "30d": 30,
  "90d": 90,
};

function formatDate(d: Date): string {
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, "0");
  const day = String(d.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function daysAgo(n: number): string {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() - n);
  return formatDate(d);
}

function getClient() {
  const clientEmail = process.env.GA4_CLIENT_EMAIL;
  const privateKey = process.env.GA4_PRIVATE_KEY?.replace(/\\n/g, "\n");
  if (!clientEmail || !privateKey) return null;
  return new BetaAnalyticsDataClient({
    credentials: { client_email: clientEmail, private_key: privateKey },
  });
}

export function isGa4Configured(): boolean {
  return Boolean(
    process.env.GA4_PROPERTY_ID &&
      process.env.GA4_CLIENT_EMAIL &&
      process.env.GA4_PRIVATE_KEY,
  );
}

export async function fetchGa4Report(range: string): Promise<Ga4Report> {
  const propertyId = process.env.GA4_PROPERTY_ID;
  if (!propertyId) throw new Error("GA4_PROPERTY_ID not configured");

  const client = getClient();
  if (!client) throw new Error("GA4 credentials not configured");

  const days = RANGE_DAYS[range] ?? 30;
  const startDate = daysAgo(days);
  const endDate = formatDate(new Date());

  const property = `properties/${propertyId}`;

  // Country breakdown
  const [countryResponse] = await client.runReport({
    property,
    dateRanges: [{ startDate, endDate }],
    dimensions: [{ name: "country" }, { name: "countryId" }],
    metrics: [
      { name: "screenPageViews" },
      { name: "activeUsers" },
      { name: "sessions" },
    ],
    limit: 250,
  });

  const countries: Ga4CountryRow[] = (countryResponse.rows ?? []).map((row) => ({
    country: row.dimensionValues?.[0]?.value ?? "Unknown",
    countryId: row.dimensionValues?.[1]?.value ?? "",
    pageViews: Number(row.metricValues?.[0]?.value ?? 0),
    activeUsers: Number(row.metricValues?.[1]?.value ?? 0),
    sessions: Number(row.metricValues?.[2]?.value ?? 0),
  }));

  // Overall totals (separate query; do not sum country activeUsers)
  const [totalsResponse] = await client.runReport({
    property,
    dateRanges: [{ startDate, endDate }],
    metrics: [
      { name: "screenPageViews" },
      { name: "activeUsers" },
      { name: "sessions" },
    ],
  });

  const totalsRow = totalsResponse.rows?.[0];
  const pageViews = Number(totalsRow?.metricValues?.[0]?.value ?? 0);
  const activeUsers = Number(totalsRow?.metricValues?.[1]?.value ?? 0);
  const sessions = Number(totalsRow?.metricValues?.[2]?.value ?? 0);

  const countriesReached = new Set(
    countries
      .map((c) => c.countryId || c.country)
      .filter((v) => v && v !== "(not set)"),
  ).size;

  return {
    totals: { pageViews, activeUsers, sessions, countriesReached },
    countries: countries
      .filter((c) => c.country && c.country !== "(not set)")
      .sort((a, b) => b.pageViews - a.pageViews),
    startDate,
    endDate,
    generatedAt: new Date().toISOString(),
  };
}