// node render.mjs <playwright-core index.mjs> [stills t1,t2,...]  →  stills/*.jpg, or the full video maril-kay-drop-ad.mp4
import { pathToFileURL } from "node:url"; import path from "node:path"; import { spawn } from "node:child_process"; import fs from "node:fs";
const pw = await import(process.argv[2]); const here = path.dirname(new URL(import.meta.url).pathname);
const browser = await pw.chromium.launch(); const page = await browser.newPage({ viewport: { width: 1080, height: 1920 } });
await page.goto(pathToFileURL(path.join(here, "ad.html")).href); await page.evaluate(() => document.fonts.ready); await page.waitForTimeout(800);
if (process.argv[3]) {
  fs.mkdirSync(path.join(here, "stills"), { recursive: true });
  for (const t of process.argv[3].split(",").map(Number)) { await page.evaluate((t) => window.render(t), t); await page.screenshot({ path: path.join(here, `stills/${String(t).padStart(5, "0")}.jpg`), type: "jpeg", quality: 80 }); }
} else {
  const dur = await page.evaluate(() => window.DURATION), n = Math.round(dur * 30);
  const ff = spawn("ffmpeg", ["-v", "error", "-y", "-f", "image2pipe", "-framerate", "30", "-c:v", "mjpeg", "-i", "-", "-c:v", "libx264", "-preset", "slow", "-crf", "16", "-pix_fmt", "yuv420p", "-movflags", "+faststart", path.join(here, "maril-kay-drop-ad.mp4")], { stdio: ["pipe", "inherit", "inherit"] });
  for (let i = 0; i < n; i++) {
    await page.evaluate((t) => window.render(t), i / 30);
    const buf = await page.screenshot({ type: "jpeg", quality: 95 });
    if (!ff.stdin.write(buf)) await new Promise((r) => ff.stdin.once("drain", r));
    if (i % 150 === 0) console.log(`frame ${i}/${n}`);
  }
  ff.stdin.end(); await new Promise((r) => ff.on("close", r));
}
await browser.close();
