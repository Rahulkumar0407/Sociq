import { chromium } from "playwright";

const browser = await chromium.launch({ args: ["--enable-unsafe-swiftshader"] });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
await page.goto("http://localhost:3000/", { waitUntil: "networkidle" });
await page.waitForTimeout(2500);
await page.evaluate(async () => {
  const total = document.body.scrollHeight;
  for (let y = 0; y < total; y += 400) {
    window.scrollTo(0, y);
    await new Promise((r) => setTimeout(r, 40));
  }
});
await page.waitForTimeout(1200);

const out = await page.evaluate(() => {
  const res = [];
  document.querySelectorAll("section").forEach((el, i) => {
    const r = el.getBoundingClientRect();
    const kids = [...el.children].map((c) => {
      const cr = c.getBoundingClientRect();
      return { tag: c.tagName, cls: (c.className || "").toString().slice(0, 48), h: Math.round(cr.height) };
    });
    res.push({
      i,
      id: el.id,
      top: Math.round(r.top + window.scrollY),
      h: Math.round(r.height),
      kids,
    });
  });
  return { doc: document.body.scrollHeight, sections: res };
});
console.log(JSON.stringify(out, null, 1));
await browser.close();