import { chromium } from "playwright";

const OUT = process.env.OUT || "/tmp/opencode/shots";
const URL = process.env.URL || "http://localhost:3000/";
const W = Number(process.env.W || 1440);
const H = Number(process.env.H || 900);
const FULL = process.env.FULL === "1";

const browser = await chromium.launch({ args: ["--enable-unsafe-swiftshader", "--use-gl=swiftshader"] });
const page = await browser.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: 1 });
const errors = [];
page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
page.on("pageerror", (e) => errors.push(String(e)));

await page.goto(URL, { waitUntil: "networkidle", timeout: 60000 });
await page.waitForTimeout(2500);
// force reveal animations
await page.evaluate(async () => {
  const total = document.body.scrollHeight;
  for (let y = 0; y < total; y += 400) {
    window.scrollTo(0, y);
    await new Promise((r) => setTimeout(r, 40));
  }
  window.scrollTo(0, 0);
});
await page.waitForTimeout(1200);

await page.screenshot({ path: `${OUT}/hero.png` });

const height = await page.evaluate(() => document.body.scrollHeight);
const steps = Math.min(12, Math.ceil(height / H));
for (let i = 1; i < steps; i++) {
  await page.evaluate((y) => window.scrollTo(0, y), i * H);
  await page.waitForTimeout(900);
  await page.screenshot({ path: `${OUT}/s${String(i).padStart(2, "0")}.png` });
}
if (FULL) await page.screenshot({ path: `${OUT}/full.png`, fullPage: true });

console.log(JSON.stringify({ height, steps, errors: errors.slice(0, 12) }, null, 2));
await browser.close();