// The opening screen: Tikka's stacked logo in the middle of the night colour (23 Dec 2026).
// Writes public/open.html (the installed app starts there, app/manifest.ts) and the iPhone and iPad
// launch pictures in public/brand/splash (lib/splash.ts). Run: node scripts/make-splash.mjs
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import sharp from "sharp";

const night = readFileSync("design/tokens.css", "utf8").match(/--night:\s*(#[0-9A-Fa-f]{6})/)[1];
const logo = readFileSync("design/logos/tikka-lockup-stacked-reversed.svg", "utf8").trim();
const W = 150; // the logo's width, in points, the same on every phone and on the page
const sizes = JSON.parse(readFileSync("lib/splash-sizes.json", "utf8"));

mkdirSync("public/brand/splash", { recursive: true });
for (const [w, h, r] of sizes) {
  const mark = await sharp(Buffer.from(logo.replace("<svg ", `<svg width="${W * r}" `))).resize({ width: W * r }).png().toBuffer();
  await sharp({ create: { width: w * r, height: h * r, channels: 3, background: night } })
    .composite([{ input: mark, gravity: "centre" }])
    .png({ palette: true, colours: 64, compressionLevel: 9 })
    .toFile(`public/brand/splash/${w}x${h}@${r}.png`);
}

writeFileSync(
  "public/open.html",
  `<!DOCTYPE html>
<!-- Made by scripts/make-splash.mjs. The installed app opens here: the logo shows at once, then the dashboard (or sign in) replaces it. -->
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="theme-color" content="${night}">
<meta name="robots" content="noindex">
<title>Tikka</title>
<noscript><meta http-equiv="refresh" content="0;url=/app"></noscript>
<style>
html,body{margin:0;height:100%;background:${night}}
body{display:grid;place-items:center}
svg{width:${W}px;height:auto;display:block}
@media (prefers-reduced-motion:no-preference){svg{animation:wait 1.8s ease-in-out .8s infinite}}
@keyframes wait{50%{opacity:.55}}
</style>
</head>
<body>
${logo}
<script>
// Let the logo be drawn first, then go. The browser keeps it on screen until the next page is ready.
var gone = false;
function go() { if (!gone) { gone = true; location.replace("/app"); } }
requestAnimationFrame(function () { requestAnimationFrame(go); });
setTimeout(go, 300);
</script>
</body>
</html>
`,
);
