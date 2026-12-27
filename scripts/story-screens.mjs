// Takes the pictures for Bisi's story on the homepage (components/landing/BisiStory.tsx) from the real
// screens: `pnpm dev`, then `node scripts/story-screens.mjs [http://localhost:3000]`. 390 x 700 like the
// hero's m-*.webp, saved in public/landing/story. Everyone in them is made up.
import { spawn } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import sharp from "sharp";

const base = process.argv[2] ?? "http://localhost:3000";
const out = "public/landing/story";
const click = (re) => `[...document.querySelectorAll('button')].find(b=>b.offsetParent&&${re}.test(b.textContent.trim()))?.click()`;
const SHOTS = [
  { name: "today", path: "/dev/story/today", ready: "Your day", run: click("/^Take ₦/") },
  { name: "files", path: "/dev/story/files", ready: "Bisi" },
  { name: "birthday", path: "/dev/story/birthday", ready: "Bisi", run: click("/^Bisi/") },
  // The friend's welcome comes from the server for a real link: answered here for the made-up one.
  { name: "friend", path: "/dev/hero/page/glow?ref=bisistory1", ready: "sent you" },
];
const FRIEND = `const f=window.fetch;window.fetch=(u,o)=>String(u).includes('/api/friend-invite')?Promise.resolve(new Response(JSON.stringify({invite:{from:'Bisi',welcome:'₦2,000 off your first visit'}}))):f(u,o);`;

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const dir = mkdtempSync(join(tmpdir(), "story-"));
const chrome = spawn("/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", ["--headless=new", "--remote-debugging-port=9377", `--user-data-dir=${dir}`, "--hide-scrollbars", "about:blank"], { stdio: "ignore" });
try {
  let tab;
  for (let i = 0; i < 40 && !tab; i++) {
    await wait(250);
    tab = await fetch("http://127.0.0.1:9377/json").then((r) => r.json()).then((l) => l.find((x) => x.type === "page")).catch(() => null);
  }
  const ws = new WebSocket(tab.webSocketDebuggerUrl);
  await new Promise((r) => (ws.onopen = r));
  let id = 0;
  const waiting = {};
  ws.onmessage = (e) => {
    const m = JSON.parse(e.data);
    waiting[m.id]?.(m.result);
  };
  const cdp = (method, params = {}) => new Promise((r) => ((waiting[++id] = r), ws.send(JSON.stringify({ id, method, params }))));
  const run = async (expression) => (await cdp("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true })).result?.value;
  await cdp("Page.enable");
  await cdp("Page.addScriptToEvaluateOnNewDocument", { source: FRIEND });
  await cdp("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "reduce" }, { name: "prefers-color-scheme", value: "light" }] });
  await cdp("Emulation.setDeviceMetricsOverride", { width: 390, height: 700, deviceScaleFactor: 2, mobile: true });
  mkdirSync(out, { recursive: true });
  for (const s of SHOTS) {
    await cdp("Page.navigate", { url: base + s.path });
    let ok = false;
    for (let i = 0; i < 60 && !ok; i++) {
      await wait(500);
      ok = await run(`document.readyState==='complete'&&(document.body?.innerText||'').includes(${JSON.stringify(s.ready)})`);
    }
    if (!ok) throw new Error(`${s.name}: never showed "${s.ready}"`);
    await run("document.querySelectorAll('nextjs-portal').forEach(e=>e.remove())");
    // The season's decorations go away in January; the pictures stay.
    await run("document.querySelectorAll('.ss').forEach(e=>e.remove())");
    await wait(1200);
    if (s.run) await run(s.run);
    await wait(1200);
    const { data } = await cdp("Page.captureScreenshot", { format: "png" });
    const f = await sharp(Buffer.from(data, "base64")).resize({ width: 600 }).webp({ quality: 80 }).toFile(`${out}/${s.name}.webp`);
    console.log(s.name, f.width, f.height, `${Math.round(f.size / 1024)} KB`);
  }
  ws.close();
} finally {
  chrome.kill();
  await wait(400);
  rmSync(dir, { recursive: true, force: true });
}
