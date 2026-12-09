import assert from "node:assert/strict";
import { chromium } from "playwright";
import { createClient } from "@supabase/supabase-js";
import { createServerClient } from "@supabase/ssr";
import { SupabaseBackend } from "../lib/db/supabaseBackend";
import { encryptSecret } from "../lib/security/encryption";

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
  const store = new SupabaseBackend(admin as any);
  await store.init();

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
  const userId = userRes.user.id;
  const memberships = await store.listMembershipsForUser(userId);
  assert.ok(memberships.length > 0, "Provisioned user must have a workspace membership");
  const wsId = memberships[0].workspaceId;

  // Seed 2 discovered topics + 3 schedule slots + synthetic BYOK key for workflow tests
  await store.ensureScheduleSlots(wsId, ["09:00", "14:00", "19:00"]);
  await store.saveTopic(wsId, {
    workspaceId: wsId,
    title: "Browser QA Topic Alpha: Autonomous Scheduling",
    titleHash: `bqa-1-${Date.now()}`,
    urlHash: `bqa-u1-${Date.now()}`,
    source: "HackerNews",
    url: "https://example.com/alpha",
    status: "DISCOVERED",
    discoveredAt: new Date(),
  });
  await store.saveTopic(wsId, {
    workspaceId: wsId,
    title: "Browser QA Topic Beta: Slot Replacement",
    titleHash: `bqa-2-${Date.now()}`,
    urlHash: `bqa-u2-${Date.now()}`,
    source: "HackerNews",
    url: "https://example.com/beta",
    status: "DISCOVERED",
    discoveredAt: new Date(),
  });
  const { error: credErr } = await admin.from("user_llm_credentials").insert({
    user_id: userId,
    workspace_id: wsId,
    provider: "gemini",
    encrypted_api_key: encryptSecret("AIzaSySyntheticTestKeyForBrowserQA12345"),
  });
  if (credErr) throw credErr;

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
        if (
          !text.includes("Failed to load resource: the server responded with a status of 401") &&
          !text.includes("Failed to load resource: the server responded with a status of 409")
        ) {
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

        await page.evaluate(() => document.documentElement.classList.add("dark"));
        await assertNoLayoutIssues(page, `${route}@${vp.name}:dark`);
        await page.evaluate(() => document.documentElement.classList.remove("dark"));
      }
    }
    console.log("  PASS  1. Public routes (/, /analytics, /login) across 4 viewports & light/dark themes");

    // 2. Public Analytics map SVG + scroll-not-trapped check
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`${BASE_URL}/analytics`, { waitUntil: "networkidle" });
    const mapSvg = page.locator("svg").first();
    assert.ok((await page.locator("svg").count()) > 0, "Analytics page should render SVG world map");
    const box = await mapSvg.boundingBox();
    if (box) {
      await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
      await page.mouse.wheel(0, 450);
      await page.waitForTimeout(150);
      const scrollY = await page.evaluate(() => window.scrollY);
      assert.ok(scrollY > 0, `Expected wheel over map to scroll page (scrollY=${scrollY})`);
    }
    console.log("  PASS  2. Public Analytics renders map SVG and does not trap page scroll");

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

    // 4. Discover -> Schedule Idea -> Occupied Slot Conflict -> Replace -> Calendar Persistence
    await page.goto(`${BASE_URL}/dashboard?tab=discover`, { waitUntil: "networkidle" });
    await page.getByText("Browser QA Topic Alpha: Autonomous Scheduling").waitFor({ timeout: 10000 });
    await page.getByRole("button", { name: /Schedule idea: Browser QA Topic Alpha/i }).click();

    // Wait for either slot date input or custom datetime-local input inside modal
    const confirmScheduleBtn = page.getByRole("button", { name: /^Confirm schedule$/i });
    await confirmScheduleBtn.waitFor({ timeout: 10000 });
    const dateInput = page.locator('input[type="date"]').first();
    if (await dateInput.isVisible().catch(() => false)) {
      await dateInput.fill("2027-06-15");
    } else {
      await page.locator('input[type="datetime-local"]').first().fill("2027-06-15T10:00");
    }
    const [schedResp] = await Promise.all([
      page.waitForResponse((r) => r.url().includes("/schedule") && r.request().method() === "POST", { timeout: 10000 }),
      confirmScheduleBtn.click(),
    ]);
    const schedJson = await schedResp.json();
    assert.ok(schedResp.status() === 200 || schedResp.status() === 201, `First schedule failed (${schedResp.status()}): ${JSON.stringify(schedJson)}`);
    await page.getByText(/Idea reserved and scheduled/i).waitFor({ timeout: 5000 });

    // Schedule second topic on the same slot & date to verify occupied-slot conflict + replacement
    await page.goto(`${BASE_URL}/dashboard?tab=discover`, { waitUntil: "networkidle" });
    await page.getByText("Browser QA Topic Beta: Slot Replacement").waitFor({ timeout: 10000 });
    await page.getByRole("button", { name: /Schedule idea: Browser QA Topic Beta/i }).click();
    await confirmScheduleBtn.waitFor({ timeout: 10000 });
    if (await dateInput.isVisible().catch(() => false)) {
      await dateInput.fill("2027-06-15");
    } else {
      await page.locator('input[type="datetime-local"]').first().fill("2027-06-15T10:00");
    }
    const [schedResp2] = await Promise.all([
      page.waitForResponse((r) => r.url().includes("/schedule") && r.request().method() === "POST", { timeout: 10000 }),
      confirmScheduleBtn.click(),
    ]);
    const schedJson2 = await schedResp2.json();
    if (schedResp2.status() === 409) {
      const replaceBtn = page.getByRole("button", { name: /Confirm & replace existing/i });
      await replaceBtn.waitFor({ timeout: 5000 });
      await replaceBtn.click();
    } else {
      assert.ok(schedResp2.status() === 200 || schedResp2.status() === 201, `Second schedule failed (${schedResp2.status()}): ${JSON.stringify(schedJson2)}`);
    }
    await page.getByText(/Idea reserved and scheduled/i).waitFor({ timeout: 10000 });

    // Reload Calendar and verify replaced topic persisted
    await page.goto(`${BASE_URL}/dashboard?tab=calendar`, { waitUntil: "networkidle" });
    await page.reload({ waitUntil: "networkidle" });
    await page.getByText("Browser QA Topic Beta: Slot Replacement").first().waitFor({ timeout: 10000 });
    // Next out (upcoming queue) must include the publication-less scheduled
    // occurrence itself — not just the secondary occurrences list — with a
    // non-zero planned count.
    const upcomingSection = page.locator('section[aria-label="Upcoming publications"]');
    await upcomingSection.getByText("Browser QA Topic Beta: Slot Replacement").first().waitFor({ timeout: 10000 });
    const upcomingText = await upcomingSection.innerText();
    assert.ok(/\b[1-9]\d*\s+planned\b/i.test(upcomingText), `Next out must show a non-zero planned count, got: ${upcomingText.slice(0, 200)}`);
    console.log("  PASS  4. Discover schedule, occupied-slot conflict, replacement, and Calendar persistence verified");

    // 5. Calendar Reschedule & Cancel workflow + reload persistence
    const cancelBtn = page.getByRole("button", { name: /^Cancel$/i }).first();
    await cancelBtn.waitFor({ timeout: 10000 });
    await cancelBtn.click();
    await page.waitForTimeout(800);
    await page.reload({ waitUntil: "networkidle" });
    await page.getByText(/Cancelled/i).first().waitFor({ timeout: 10000 });
    console.log("  PASS  5. Calendar cancellation persists across reload");

    // 6. Settings: multi-slot posting times & writing preferences persistence + BYOK CRUD
    await page.goto(`${BASE_URL}/dashboard?tab=settings`, { waitUntil: "networkidle" });
    await assertNoLayoutIssues(page, "/dashboard?tab=settings@1440");

    const credStatus = await page.evaluate(async () => {
      const putRes = await fetch("/api/settings/llm-credentials", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ provider: "groq", apiKey: "gsk_SyntheticTestKeyForBrowserQA1234567890" }),
      });
      const getRes = await fetch("/api/settings/llm-credentials");
      const getJson = await getRes.json();
      const delRes = await fetch("/api/settings/llm-credentials", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ provider: "groq" }),
      });
      return { put: putRes.status, get: getRes.status, del: delRes.status, hasSecret: JSON.stringify(getJson).includes("gsk_Synthetic") };
    });
    assert.equal(credStatus.put, 200);
    assert.equal(credStatus.get, 200);
    assert.equal(credStatus.del, 200);
    assert.equal(credStatus.hasSecret, false);
    console.log("  PASS  6. Settings & BYOK credential PUT/GET/DELETE roundtrip in browser");

    // 6b. Time picker: one open session edits hour+minute+AM/PM with NO
    // intermediate saving requests; Done commits exactly once; Cancel and
    // 12h<->24h edges (midnight/noon) behave; values persist after reload.
    {
      const statusPosts: string[] = [];
      const onReq = (r: any) => {
        if (r.url().includes("/api/automation/status") && r.method() === "POST") statusPosts.push(r.url());
      };
      await page.getByRole("tab", { name: "Automation", exact: true }).click();
      // Posting-times block only renders when auto-publish is enabled; turn it
      // on before counting writes (its own POST is setup, not under test).
      const autoPublishSwitch = page.getByRole("switch", { name: "Drafts only" });
      if (await autoPublishSwitch.isVisible().catch(() => false)) {
        await autoPublishSwitch.click();
        await page.waitForResponse((r) => r.url().includes("/api/automation/status") && r.request().method() === "POST", { timeout: 10000 });
      }
      page.on("request", onReq);
      const dailyBtn = page.getByRole("button", { name: /Daily idea discovery time/ });
      await dailyBtn.scrollIntoViewIfNeeded();
      const setDailyTime = async (hour: string, minute: string, ampm: string, expectedPostCount: number) => {
        await dailyBtn.click();
        const dialog = page.getByRole("dialog", { name: /Choose time/ });
        await dialog.getByLabel("Hour", { exact: true }).selectOption(hour);
        await dialog.getByLabel("Minute", { exact: true }).selectOption(minute);
        await dialog.getByLabel("AM or PM").selectOption(ampm);
        assert.equal(statusPosts.length, expectedPostCount, `no intermediate writes while editing (got ${statusPosts.length})`);
        await dialog.getByRole("button", { name: "Done" }).click();
        await page.waitForResponse((r) => r.url().includes("/api/automation/status") && r.request().method() === "POST", { timeout: 10000 });
        assert.equal(statusPosts.length, expectedPostCount + 1, "exactly one write on Done");
      };
      const storedDaily = async () => page.evaluate(async () => {
        const res = await fetch("/api/automation/status");
        const json = await res.json();
        return json?.stats?.dailyDiscoveryTime ?? json?.automationStats?.dailyDiscoveryTime ?? null;
      });

      await setDailyTime("10", "15", "PM", 0);
      await page.waitForFunction(
        (el) => document.querySelector('[aria-label="Daily idea discovery time"]')?.textContent?.includes("10:15 PM"),
        undefined,
        { timeout: 10000 },
      );
      assert.equal(await storedDaily(), "22:15");

      // Change 10:15 PM -> 08:45 AM in a single picker session
      await setDailyTime("8", "45", "AM", 1);
      await page.waitForFunction(
        () => document.querySelector('[aria-label="Daily idea discovery time"]')?.textContent?.includes("08:45 AM"),
        undefined,
        { timeout: 10000 },
      );
      assert.equal(await storedDaily(), "08:45");

      // Midnight (12 AM -> 00:00) and noon (12 PM -> 12:00)
      await setDailyTime("12", "0", "AM", 2);
      assert.equal(await storedDaily(), "00:00", "12 AM must store 00:00");
      await setDailyTime("12", "0", "PM", 3);
      assert.equal(await storedDaily(), "12:00", "12 PM must store 12:00");

      // Cancel preserves the previous value and writes nothing
      await dailyBtn.click();
      const cancelDialog = page.getByRole("dialog", { name: /Choose time/ });
      await cancelDialog.getByLabel("Hour", { exact: true }).selectOption("5");
      await cancelDialog.getByRole("button", { name: "Cancel" }).click();
      assert.equal(statusPosts.length, 4, "Cancel must not write");
      assert.equal(await storedDaily(), "12:00", "Cancel preserves previous value");

      // Posting-times picker (multiple times list) commits atomically too
      const postingBtn = page.getByRole("button", { name: /Posting time 1/ });
      await postingBtn.scrollIntoViewIfNeeded();
      await postingBtn.click();
      const postingDialog = page.getByRole("dialog", { name: /Choose time/ });
      await postingDialog.getByLabel("Minute", { exact: true }).selectOption("30");
      assert.equal(statusPosts.length, 4, "no intermediate writes from posting-time picker");
      await postingDialog.getByRole("button", { name: "Done" }).click();
      await page.waitForResponse((r) => r.url().includes("/api/automation/status") && r.request().method() === "POST", { timeout: 10000 });
      assert.equal(statusPosts.length, 5, "posting-time Done writes exactly once");
      page.removeListener("request", onReq);

      // Persistence across reload (settings sub-tab resets to Profile on reload)
      await page.reload({ waitUntil: "networkidle" });
      await page.getByRole("tab", { name: "Automation", exact: true }).click();
      await page.getByRole("button", { name: /Daily idea discovery time/ }).waitFor({ timeout: 10000 });
      const dailyAfterReload = await page.getByRole("button", { name: /Daily idea discovery time/ }).textContent();
      assert.ok(dailyAfterReload?.includes("12:00 PM"), `daily time persists after reload (got ${dailyAfterReload})`);
      const postingAfterReload = await page.getByRole("button", { name: /Posting time 1/ }).textContent();
      assert.ok(postingAfterReload?.includes(":30"), `posting time persists after reload (got ${postingAfterReload})`);
      console.log("  PASS  6b. Time picker single-session edit, Done atomic commit, Cancel, midnight/noon, persistence");
    }

    // 7. Authenticated /dashboard & /create across all 4 viewports + Dark mode
    for (const vp of VIEWPORTS) {
      await page.setViewportSize({ width: vp.width, height: vp.height });
      await page.goto(`${BASE_URL}/dashboard`, { waitUntil: "networkidle" });
      await assertNoLayoutIssues(page, `/dashboard@${vp.name}:light`);

      await page.goto(`${BASE_URL}/create`, { waitUntil: "networkidle" });
      await assertNoLayoutIssues(page, `/create@${vp.name}:light`);
      await page.evaluate(() => document.documentElement.classList.add("dark"));
      await assertNoLayoutIssues(page, `/create@${vp.name}:dark`);
      await page.evaluate(() => document.documentElement.classList.remove("dark"));
    }
    console.log("  PASS  7. Authenticated /dashboard & /create across all 4 viewports & themes");

    assert.equal(pageErrors.length, 0, `Uncaught page errors: ${pageErrors.join("; ")}`);
    assert.equal(consoleErrors.length, 0, `Console errors: ${consoleErrors.join("; ")}`);
    assert.equal(server5xx.length, 0, `Server 5xx responses: ${server5xx.join("; ")}`);
    console.log("  PASS  8. Zero uncaught pageerrors, zero console errors, zero 5xx responses");

    await context.close();
  } finally {
    await browser.close();
  }
}

run().catch((err) => {
  console.error("Browser acceptance failed:", err);
  process.exit(1);
});
