import { chromium } from "playwright";
const OUT = process.env.OUT || "/tmp/opencode/hero";
const W = Number(process.env.W || 1440), H = Number(process.env.H || 900);
const browser = await chromium.launch({ args: ["--enable-unsafe-swiftshader"] });
const page = await browser.newPage({ viewport: { width: W, height: H } });
await page.goto("http://localhost:3000/", { waitUntil: "networkidle" });
await page.waitForTimeout(3200);
await page.screenshot({ path: `${OUT}.png` });
const out = await page.evaluate(() => {
  const pick = (sel) => {
    const el = document.querySelector(sel);
    if (!el) return null;
    const r = el.getBoundingClientRect();
    return { top: Math.round(r.top), bottom: Math.round(r.bottom), h: Math.round(r.height) };
  };
  return { h1: pick("#field h1"), canvas: pick("#field canvas"), readout: pick("#field .relative.z-10.flex"), nav: pick("header nav") };
});
console.log(JSON.stringify(out));
await browser.close();
