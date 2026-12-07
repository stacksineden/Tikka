// Renders the proof flyers to PNG with Chrome through Playwright: node render.mjs <path to playwright-core>
import { pathToFileURL } from "node:url";
import path from "node:path";
const pw = await import(process.argv[2] ?? "playwright-core");
const browser = await (pw.chromium ?? pw.default.chromium).launch();
const here = path.dirname(new URL(import.meta.url).pathname);
const page = await browser.newPage({ deviceScaleFactor: 1 });
for (const k of ["numbers", "story"]) for (const [f, h] of [["post", 1350], ["status", 1920]]) {
  await page.setViewportSize({ width: 1080, height: h });
  await page.goto(pathToFileURL(path.join(here, "flyers.html")).href + `?k=${k}&f=${f}`);
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(400);
  await page.screenshot({ path: path.join(here, `tikka-${k}-${f}.png`) });
}
await browser.close();
