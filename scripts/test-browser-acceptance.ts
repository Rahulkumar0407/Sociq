import assert from "node:assert/strict";
import { chromium } from "playwright";
import { createClient } from "@supabase/supabase-js";
import { createServerClient } from "@supabase/ssr";

const BASE_URL = process.env.ACCEPTANCE_BASE_URL || "http://127.0.0.1:3299";
const SUPABASE_URL = process.env.LOCAL_SUPABASE_URL || "http://127.0.0.1:54321";
const ANON_KEY =
  process.env.LOCAL_SUPABASE_ANON_KEY ||
  "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZS1kZW1vIiwicm9sZSI6ImFub24iLCJleHAiOjE5ODM4MTI5OTZ9.CRXP1A7WOeoJeXxjNni43kdQwgnWNReilDMblYTn_I0";
const SERVICE_KEY =
  process.env.LOCAL_SUPABASE_SERVICE_ROLE_KEY ||
  "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZS1kZW1vIiwicm9sZSI6InNlcnZpY2Vfcm9sZSIsImV4cCI6MTk4MzgxMjk5Nn0.EGIM96RAZx35lJzdJsyH-qQwv8Hdp7fsn3W0YpN81IU";

const VIEWPORTS = [
  { name: "desktop-1440", width: 1440, height: 900 },
  { name: "desktop-1280", width: 1280, height: 800 },
  { name: "mobile-390", width: 390, height: 844 },
  { name: "mobile-360", width: 360, height: 800 },
] as const;

async function assertNoLayoutIssues(page: import("playwright").Page, label: string) {
  const metrics = await page.evaluate(() => {
    const doc = document.documentElement;
    return {
      scrollWidth: doc.scrollWidth,
      clientWidth: doc.clientWidth,
      bodyTextLen: (document.body.innerText || "").trim().length,
    };
  });
  assert.ok(metrics.bodyTextLen > 20, `${label}: page rendered empty body`);
  assert.ok(
    metrics.scrollWidth <= metrics.clientWidth + 2,
    `${label}: horizontal overflow detected (${metrics.scrollWidth} > ${metrics.clientWidth})`,
  );
}

async function run() {
  const admin = createClient(SUPABASE_URL, SERVICE_KEY);
  const email = `browser-e2e-${Date.now()}@local.test`;
  const password = "TestPassword123!";
  const { data: userRes, error: userErr } = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: { full_name: "Browser QA User", sociq_onboarding_completed: true },
  });
  if (userErr || !userRes.user) {
    throw userErr ?? new Error("Failed to create synthetic browser user");
  }

  const browser = await chromium.launch({
    executablePath: "/usr/bin/google-chrome",
    headless: true,
    args: ["--no-sandbox", "--disable-dev-shm-usage"],
  });

  const pageErrors: string[] = [];
  const consoleErrors: string[] = [];
  const server5xx: string[] = [];

  try {
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const page = await context.newPage();

    page.on("pageerror", (err) => pageErrors.push(err.message));
    page.on("console", (msg) => {
      if (msg.type() === "error") {
        const text = msg.text();
        // Ignore expected 401 when checking unauth or missing GA4 in offline local env
        if (!text.includes("Failed to load resource: the server responded with a status of 401")) {
          consoleErrors.push(text);
        }
      }
    });
    page.on("response", (res) => {
      if (res.status() >= 500) {
        server5xx.push(`${res.status()} ${res.url()}`);
      }
    });

    // 1. Public pages across all 4 viewports + Light/Dark themes
    for (const vp of VIEWPORTS) {
      await page.setViewportSize({ width: vp.width, height: vp.height });
      for (const route of ["/", "/analytics", "/login"]) {
        await page.goto(`${BASE_URL}${route}`, { waitUntil: "networkidle" });
        await assertNoLayoutIssues(page, `${route}@${vp.name}:light`);

        // Toggle dark mode class and verify no overflow/crash
        await page.evaluate(() => document.documentElement.classList.add("dark"));
        await assertNoLayoutIssues(page, `${route}@${vp.name}:dark`);
        await page.evaluate(() => document.documentElement.classList.remove("dark"));
      }
    }
    console.log("  PASS  1. Public routes (/, /analytics, /login) across 4 viewports & light/dark themes");

    // 2. Public Analytics map SVG check
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`${BASE_URL}/analytics`, { waitUntil: "networkidle" });
    const hasMapSvg = await page.locator("svg").count();
    assert.ok(hasMapSvg > 0, "Analytics page should render SVG world map");
    console.log("  PASS  2. Public Analytics renders map SVG cleanly");

    // 3. Real Supabase SSR session sign-in and /dashboard render
    const capturedCookies: Array<{ name: string; value: string; options?: Record<string, unknown> }> = [];
    const ssrClient = createServerClient(SUPABASE_URL, ANON_KEY, {
      cookies: {
        getAll: () => [],
        setAll: (list) => {
          for (const c of list) capturedCookies.push(c);
        },
      },
    });
    const { error: signInErr } = await ssrClient.auth.signInWithPassword({ email, password });
    if (signInErr) throw signInErr;
    await context.addCookies(
      capturedCookies.map((c) => ({
        name: c.name,
        value: c.value,
        domain: "127.0.0.1",
        path: "/",
        httpOnly: false,
        sameSite: "Lax",
      })),
    );
    await page.goto(`${BASE_URL}/dashboard`, { waitUntil: "networkidle" });
    assert.ok(page.url().includes("/dashboard"), `Expected /dashboard, got ${page.url()}`);
    await assertNoLayoutIssues(page, "/dashboard@1440:light");
    console.log("  PASS  3. Authenticated Supabase SSR session loads /dashboard cleanly");

    // 4. Dashboard tabs & Create Studio across Desktop (1440x900, 1280x800) and Mobile (390x844, 360x800)
    for (const vp of VIEWPORTS) {
      await page.setViewportSize({ width: vp.width, height: vp.height });
      await page.goto(`${BASE_URL}/dashboard`, { waitUntil: "networkidle" });
      await assertNoLayoutIssues(page, `/dashboard@${vp.name}`);

      await page.goto(`${BASE_URL}/create`, { waitUntil: "networkidle" });
      await assertNoLayoutIssues(page, `/create@${vp.name}`);
    }
    console.log("  PASS  4. Authenticated /dashboard & /create across all 4 viewports");

    // 5. Credential configuration via real authenticated session fetch in browser
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`${BASE_URL}/dashboard`, { waitUntil: "networkidle" });
    const credStatus = await page.evaluate(async () => {
      const putRes = await fetch("/api/settings/llm-credentials", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ provider: "gemini", apiKey: "AIzaSySyntheticTestKeyForBrowserQA12345" }),
      });
      const getRes = await fetch("/api/settings/llm-credentials");
      const getJson = await getRes.json();
      const delRes = await fetch("/api/settings/llm-credentials", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ provider: "gemini" }),
      });
      return { put: putRes.status, get: getRes.status, del: delRes.status, hasSecret: JSON.stringify(getJson).includes("AIzaSySynthetic") };
    });
    assert.equal(credStatus.put, 200, "PUT /api/settings/llm-credentials must succeed");
    assert.equal(credStatus.get, 200, "GET /api/settings/llm-credentials must succeed");
    assert.equal(credStatus.del, 200, "DELETE /api/settings/llm-credentials must succeed");
    assert.equal(credStatus.hasSecret, false, "GET /api/settings/llm-credentials must never return plaintext API key");
    console.log("  PASS  5. Authenticated BYOK credential PUT/GET/DELETE roundtrip in browser");

    // 6. Calendar, Topics, Writing Preferences, and Notifications API checks from authenticated browser
    const apiStatuses = await page.evaluate(async () => {
      const [cal, topics, notif, status] = await Promise.all([
        fetch("/api/calendar").then((r) => r.status),
        fetch("/api/topics").then((r) => r.status),
        fetch("/api/notifications").then((r) => r.status),
        fetch("/api/automation/status").then((r) => r.status),
      ]);
      return { cal, topics, notif, status };
    });
    assert.equal(apiStatuses.cal, 200);
    assert.equal(apiStatuses.topics, 200);
    assert.equal(apiStatuses.notif, 200);
    assert.equal(apiStatuses.status, 200);
    console.log("  PASS  6. Authenticated /api/calendar, /api/topics, /api/notifications, /api/automation/status return 200");

    assert.equal(pageErrors.length, 0, `Uncaught page errors: ${pageErrors.join("; ")}`);
    assert.equal(consoleErrors.length, 0, `Console errors: ${consoleErrors.join("; ")}`);
    assert.equal(server5xx.length, 0, `Server 5xx responses: ${server5xx.join("; ")}`);
    console.log("  PASS  7. Zero uncaught pageerrors, zero console errors, zero 5xx responses");

    await context.close();
  } finally {
    await browser.close();
  }
}

run().catch((err) => {
  console.error("Browser acceptance failed:", err);
  process.exit(1);
});
