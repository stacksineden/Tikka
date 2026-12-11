// Renders the Christmas flyers to PNG with Chrome through Playwright: node render.mjs <path to playwright-core>
import { pathToFileURL } from "node:url";
import path from "node:path";
const pw = await import(process.argv[2] ?? "playwright-core");
const browser = await (pw.chromium ?? pw.default.chromium).launch();
const here = path.dirname(new URL(import.meta.url).pathname);
const page = await browser.newPage({ deviceScaleFactor: 2 });
for (const k of ["plus", "loyalty", "studio", "january"]) for (const [f, h] of [["post", 1350], ["status", 1920]]) {
  await page.setViewportSize({ width: 1080, height: h });
  await page.goto(pathToFileURL(path.join(here, "flyers.html")).href + `?k=${k}&f=${f}`);
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(500);
  // Report anything that runs past the bottom, so nothing is cut off.
  const over = await page.evaluate(() => { const c = document.querySelector(".cta"); const k = document.querySelector(`.k-${new URLSearchParams(location.search).get("k")}`); const last = k.querySelector(".cta").getBoundingClientRect().bottom; const limit = innerHeight - parseFloat(getComputedStyle(document.body).paddingBottom); return Math.round(last - limit); });
  if (over > 0) console.log(`${k}-${f}: ${over}px too tall`);
  await page.screenshot({ path: path.join(here, `tikka-${k}-${f}.png`) });
}
await browser.close();
