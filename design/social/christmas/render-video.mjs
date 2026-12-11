// The January bills flyer as a 12-second status video (1080×1920, 30fps, H.264):
// node render-video.mjs <playwright-core index.mjs> [stills t1,t2,...]
import { pathToFileURL } from "node:url"; import path from "node:path"; import { spawn } from "node:child_process"; import fs from "node:fs";
const pw = await import(process.argv[2]); const here = path.dirname(new URL(import.meta.url).pathname);
const browser = await pw.chromium.launch(); const page = await browser.newPage({ viewport: { width: 1080, height: 1920 } });
await page.goto(pathToFileURL(path.join(here, "flyers.html")).href + "?k=january&f=status&v=1");
await page.evaluate(() => document.fonts.ready); await page.waitForTimeout(600);
if (process.argv[3]) {
  fs.mkdirSync(path.join(here, "stills"), { recursive: true });
  for (const t of process.argv[3].split(",").map(Number)) { await page.evaluate((t) => window.render(t), t); await page.screenshot({ path: path.join(here, `stills/january-${String(t).padStart(5, "0")}.jpg`), type: "jpeg", quality: 80 }); }
} else {
  const n = Math.round((await page.evaluate(() => window.DURATION)) * 30);
  const out = path.join(here, "tikka-january-status.mp4");
  const ff = spawn("ffmpeg", ["-v", "error", "-y", "-f", "image2pipe", "-framerate", "30", "-c:v", "mjpeg", "-i", "-", "-c:v", "libx264", "-preset", "slow", "-crf", "20", "-pix_fmt", "yuv420p", "-movflags", "+faststart", out], { stdio: ["pipe", "inherit", "inherit"] });
  for (let i = 0; i < n; i++) {
    await page.evaluate((t) => window.render(t), i / 30);
    const buf = await page.screenshot({ type: "jpeg", quality: 92 });
    if (!ff.stdin.write(buf)) await new Promise((r) => ff.stdin.once("drain", r));
  }
  ff.stdin.end(); await new Promise((r) => ff.on("close", r));
}
await browser.close();
