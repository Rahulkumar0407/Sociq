import { chromium } from "playwright";

const browser = await chromium.launch({ args: ["--enable-unsafe-swiftshader"] });

async function measure(w, h) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h } });
  const page = await ctx.newPage();
  await page.addInitScript(() => {
    window.__lcp = 0; window.__cls = 0; window.__shifts = 0;
    new PerformanceObserver((l) => { for (const e of l.getEntries()) window.__lcp = e.startTime; })
      .observe({ type: "largest-contentful-paint", buffered: true });
    new PerformanceObserver((l) => { for (const e of l.getEntries()) if (!e.hadRecentInput) { window.__cls += e.value; window.__shifts++; } })
      .observe({ type: "layout-shift", buffered: true });
  });
  await page.goto("http://localhost:3000/", { waitUntil: "load" });
  await page.waitForTimeout(3500);
  const r = await page.evaluate(() => {
    const nav = performance.getEntriesByType("navigation")[0];
    const fcp = performance.getEntriesByName("first-contentful-paint")[0];
    // Long tasks after first paint
    const long = performance.getEntriesByType("longtask") || [];
    const resources = performance.getEntriesByType("resource");
    return {
      ttfb: Math.round(nav.responseStart),
      domContentLoaded: Math.round(nav.domContentLoadedEventEnd),
      fcp: fcp ? Math.round(fcp.startTime) : null,
      lcp: Math.round(window.__lcp),
      cls: Number(window.__cls.toFixed(4)),
      clsEvents: window.__shifts,
      longTasks: long.length,
      longTaskMs: Math.round(long.reduce((a, b) => a + b.duration, 0)),
      scripts: resources.filter((x) => x.initiatorType === "script" || /\.js$/.test(x.name)).length,
      jsKb: Math.round(resources.filter((x) => /\.js$/.test(x.name)).reduce((a, b) => a + (b.encodedBodySize || 0), 0) / 1024),
      contexts: document.querySelectorAll("canvas").length,
    };
  });
  await ctx.close();
  return r;
}

console.log(JSON.stringify({ d1440: await measure(1440, 900), m390: await measure(390, 844) }, null, 1));
await browser.close();
