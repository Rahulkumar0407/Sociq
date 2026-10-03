import { chromium } from "playwright";
const browser = await chromium.launch({ args: ["--enable-unsafe-swiftshader"] });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
await page.goto("http://localhost:3000/", { waitUntil: "networkidle" });
await page.waitForTimeout(2200);
console.log(await page.evaluate(() => JSON.stringify(
  [...document.querySelectorAll("a,button,input")].map((e) => {
    const b = e.getBoundingClientRect();
    if (b.width === 0) return null;
    if (b.height >= 32 && b.width >= 24) return null;
    return `${e.tagName} ${Math.round(b.width)}x${Math.round(b.height)} "${(e.textContent||e.getAttribute("aria-label")||"").trim().slice(0,30)}"`;
  }).filter(Boolean), null, 1)));
await browser.close();
