import { chromium } from "playwright";

const browser = await chromium.launch({ args: ["--enable-unsafe-swiftshader"] });
const out = {};
const errors = [];

async function run(name, w, h, reduce) {
  const ctx = await browser.newContext({
    viewport: { width: w, height: h },
    reducedMotion: reduce ? "reduce" : "no-preference",
  });
  const page = await ctx.newPage();
  page.on("pageerror", (e) => errors.push(`${name}: ${e.message}`));
  page.on("console", (m) => { if (m.type() === "error") errors.push(`${name}: ${m.text()}`); });
  await page.goto("http://localhost:3000/", { waitUntil: "networkidle" });
  await page.waitForTimeout(2600);
  // walk the page so every in-view observer fires
  await page.evaluate(async () => {
    const total = document.body.scrollHeight;
    for (let y = 0; y < total; y += 350) { window.scrollTo(0, y); await new Promise(r => setTimeout(r, 45)); }
    window.scrollTo(0, 0);
  });
  await page.waitForTimeout(900);

  out[name] = await page.evaluate(() => {
    const r = {};
    // LCP-ish: when the h1 actually painted
    r.lcpNote = "see timing below";
    // overflow check
    r.overflowX = document.documentElement.scrollWidth > window.innerWidth + 1;
    r.docW = document.documentElement.scrollWidth;
    r.winW = window.innerWidth;
    // first viewport essentials
    const inView = (el) => { const b = el.getBoundingClientRect(); return b.top < window.innerHeight && b.bottom > 0; };
    r.h1 = inView(document.querySelector("#field h1"));
    r.canvas = inView(document.querySelector("#field canvas"));
    r.cta = [...document.querySelectorAll("#field a")].some((a) => inView(a) && /Build/.test(a.textContent || ""));
    // focusables missing labels
    r.unlabelledIconButtons = [...document.querySelectorAll("button")].filter((b) => {
      const t = (b.textContent || "").trim();
      return !t && !b.getAttribute("aria-label");
    }).length;
    // tap targets
    r.smallTargets = [...document.querySelectorAll("a,button,input")].filter((e) => {
      const b = e.getBoundingClientRect();
      return b.width > 0 && b.height > 0 && (b.height < 32 || b.width < 24);
    }).length;
    // nested interactive
    r.nestedInteractive = [...document.querySelectorAll("button a, a button, button button")].length;
    // headings
    r.h1Count = document.querySelectorAll("h1").length;
    r.h2Count = document.querySelectorAll("h2").length;
    r.headingOrder = [...document.querySelectorAll("h1,h2,h3")].map((h) => h.tagName).join(",");
    return r;
  });

  // keyboard: tab through the hero
  await page.evaluate(() => window.scrollTo(0, 0));
  const order = [];
  for (let i = 0; i < 12; i++) {
    await page.keyboard.press("Tab");
    order.push(await page.evaluate(() => {
      const a = document.activeElement;
      if (!a) return "none";
      return `${a.tagName}:${(a.textContent || a.getAttribute("aria-label") || "").trim().slice(0, 22)}`;
    }));
  }
  out[name].tabOrder = order;
  await ctx.close();
}

await run("desktop1440", 1440, 900, false);
await run("laptop1280", 1280, 800, false);
await run("mobile390", 390, 844, false);
await run("reduced", 1440, 900, true);

out.errors = errors.slice(0, 10);
console.log(JSON.stringify(out, null, 1));
await browser.close();
