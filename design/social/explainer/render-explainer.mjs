// The explainer video (explainer.html) as a 1080×1920 MP4, 30fps, H.264:
//   node render-explainer.mjs <playwright-core index.mjs>                  → tikka-explainer.mp4
//   node render-explainer.mjs <playwright-core index.mjs> code=ada         → tikka-explainer-ada.mp4 (a partner's code on the end card)
//   node render-explainer.mjs <playwright-core index.mjs> stills=1,5,12    → stills/ (to check frames)
import { pathToFileURL } from "node:url"; import path from "node:path"; import { spawn } from "node:child_process"; import fs from "node:fs";
const pw = await import(process.argv[2]); const here = path.dirname(new URL(import.meta.url).pathname);
const opt = Object.fromEntries(process.argv.slice(3).map((a) => a.split("=")));
const code = (opt.code || "").toLowerCase().replace(/[^a-z0-9]/g, "");
const browser = await pw.chromium.launch(); const page = await browser.newPage({ viewport: { width: 1080, height: 1920 } });
await page.goto(pathToFileURL(path.join(here, "explainer.html")).href + "?v=1" + (code ? `&code=${code}` : ""));
await page.evaluate(() => document.fonts.ready); await page.waitForTimeout(800);
if (opt.stills) {
  fs.mkdirSync(path.join(here, "stills"), { recursive: true });
  for (const t of opt.stills.split(",").map(Number)) { await page.evaluate((t) => window.render(t), t); await page.screenshot({ path: path.join(here, `stills/${code || "x"}-${String(t).padStart(5, "0")}.jpg`), type: "jpeg", quality: 80 }); }
} else {
  const n = Math.round((await page.evaluate(() => window.DURATION)) * 30);
  const out = path.join(here, code ? `tikka-explainer-${code}.mp4` : "tikka-explainer.mp4");
  const ff = spawn("ffmpeg", ["-v", "error", "-y", "-f", "image2pipe", "-framerate", "30", "-c:v", "mjpeg", "-i", "-", "-c:v", "libx264", "-preset", "slow", "-crf", "21", "-pix_fmt", "yuv420p", "-movflags", "+faststart", out], { stdio: ["pipe", "inherit", "inherit"] });
  for (let i = 0; i < n; i++) {
    await page.evaluate((t) => window.render(t), i / 30);
    const buf = await page.screenshot({ type: "jpeg", quality: 92 });
    if (!ff.stdin.write(buf)) await new Promise((r) => ff.stdin.once("drain", r));
  }
  ff.stdin.end(); await new Promise((r) => ff.on("close", r));
}
await browser.close();
