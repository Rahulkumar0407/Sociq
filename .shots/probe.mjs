import { chromium } from "playwright";
const browser = await chromium.launch({ args: ["--enable-unsafe-swiftshader"] });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
await page.goto("http://localhost:3000/", { waitUntil: "networkidle" });
await page.waitForTimeout(3000);
console.log(await page.evaluate(() => {
  const c = document.querySelector("#field canvas");
  return JSON.stringify({ attr: [c.width, c.height], css: [c.clientWidth, c.clientHeight], rect: (r => [Math.round(r.width), Math.round(r.height)])(c.getBoundingClientRect()) });
}));
await browser.close();
