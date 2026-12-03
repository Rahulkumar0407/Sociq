import { BetaAnalyticsDataClient } from "@google-analytics/data";
import { resolveCountryIso3 } from "@/lib/analytics/countryIso";

export interface Ga4CountryRow {
  country: string;
  countryId: string;
  iso3: string;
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

export interface Ga4DailyRow {
  date: string;
  pageViews: number;
  activeUsers: number;
  sessions: number;
}

export type Ga4ReportStatus = "zero_traffic" | "reportable" | "suppressed_low_volume";

export interface Ga4Report {
  status: Ga4ReportStatus;
  totals: Ga4Totals;
  countries: Ga4CountryRow[];
  daily: Ga4DailyRow[];
  unknownLocations: {
    pageViews: number;
    activeUsers: number;
    sessions: number;
  };
  suppressedSummary: {
    countryCount: number;
    pageViews: number;
    sessions: number;
  };
  startDate: string;
  endDate: string;
  generatedAt: string;
  stale?: boolean;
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

function daysAgo(n: number, now: Date): string {
  const d = new Date(now.getTime());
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

export interface Ga4ClientLike {
  runReport(request: Record<string, unknown>): Promise<
    [
      {
        rows?: Array<{
          dimensionValues?: Array<{ value?: string | null }>;
          metricValues?: Array<{ value?: string | null }>;
        }> | null;
      },
      ...unknown[],
    ]
  >;
}

export async function fetchGa4Report(
  range: string,
  opts?: { client?: Ga4ClientLike; now?: Date; propertyId?: string; minCountryPageViews?: number },
): Promise<Ga4Report> {
  const propertyId = opts?.propertyId ?? process.env.GA4_PROPERTY_ID;
  if (!propertyId) throw new Error("GA4_PROPERTY_ID not configured");

  const client = opts?.client ?? getClient();
  if (!client) throw new Error("GA4 credentials not configured");

  const now = opts?.now ?? new Date();
  const days = RANGE_DAYS[range] ?? 30;
  const startDate = daysAgo(days - 1, now);
  const endDate = formatDate(now);
  const property = `properties/${propertyId}`;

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

  const rawCountries: Ga4CountryRow[] = (countryResponse.rows ?? []).map((row) => {
    const country = row.dimensionValues?.[0]?.value ?? "Unknown";
    const countryId = (row.dimensionValues?.[1]?.value ?? "").trim().toUpperCase();
    return {
      country,
      countryId,
      iso3: resolveCountryIso3(countryId, country),
      pageViews: Number(row.metricValues?.[0]?.value ?? 0),
      activeUsers: Number(row.metricValues?.[1]?.value ?? 0),
      sessions: Number(row.metricValues?.[2]?.value ?? 0),
    };
  });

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

  const [dailyResponse] = await client.runReport({
    property,
    dateRanges: [{ startDate, endDate }],
    dimensions: [{ name: "date" }],
    metrics: [
      { name: "screenPageViews" },
      { name: "activeUsers" },
      { name: "sessions" },
    ],
    orderBys: [{ dimension: { dimensionName: "date" } }],
  });

  const daily: Ga4DailyRow[] = (dailyResponse.rows ?? []).map((row) => {
    const raw = row.dimensionValues?.[0]?.value ?? "";
    const formatted =
      raw.length === 8 ? `${raw.slice(0, 4)}-${raw.slice(4, 6)}-${raw.slice(6, 8)}` : raw;
    return {
      date: formatted,
      pageViews: Number(row.metricValues?.[0]?.value ?? 0),
      activeUsers: Number(row.metricValues?.[1]?.value ?? 0),
      sessions: Number(row.metricValues?.[2]?.value ?? 0),
    };
  });

  // Separate unknown geographic locations ((not set)) from known countries.
  let unknownViews = 0;
  let unknownUsers = 0;
  let unknownSessions = 0;
  const knownCountries: Ga4CountryRow[] = [];

  for (const c of rawCountries) {
    if (!c.country || c.country === "(not set)" || c.countryId === "(NOT SET)") {
      unknownViews += c.pageViews;
      unknownUsers += c.activeUsers;
      unknownSessions += c.sessions;
    } else if (c.pageViews > 0 || c.sessions > 0 || c.activeUsers > 0) {
      knownCountries.push(c);
    }
  }

  const countriesReached = new Set(
    knownCountries.map((c) => c.iso3 || c.countryId || c.country),
  ).size;

  const threshold = Math.max(
    1,
    opts?.minCountryPageViews ?? (Number(process.env.GA4_MIN_COUNTRY_PAGE_VIEWS ?? 1) || 1),
  );

  // Small-count suppression: withhold individual countries below threshold
  // without summing non-additive distinct activeUsers across countries.
  const reportable: Ga4CountryRow[] = [];
  let suppressedCount = 0;
  let suppressedViews = 0;
  let suppressedSessions = 0;

  for (const c of knownCountries) {
    if (threshold > 1 && c.pageViews < threshold) {
      suppressedCount += 1;
      suppressedViews += c.pageViews;
      suppressedSessions += c.sessions;
    } else {
      reportable.push(c);
    }
  }

  const status: Ga4ReportStatus =
    pageViews === 0 && activeUsers === 0 && sessions === 0
      ? "zero_traffic"
      : reportable.length === 0 && suppressedCount > 0
        ? "suppressed_low_volume"
        : "reportable";

  return {
    status,
    totals: { pageViews, activeUsers, sessions, countriesReached },
    countries: reportable.sort((a, b) => b.pageViews - a.pageViews),
    daily,
    unknownLocations: {
      pageViews: unknownViews,
      activeUsers: unknownUsers,
      sessions: unknownSessions,
    },
    suppressedSummary: {
      countryCount: suppressedCount,
      pageViews: suppressedViews,
      sessions: suppressedSessions,
    },
    startDate,
    endDate,
    generatedAt: now.toISOString(),
  };
}
