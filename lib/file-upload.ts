// Browser only: sends a delivery's files from the owner's phone or computer straight to storage. It lives
// outside React, so the upload carries on while the owner moves around Tikka. Small pieces, two files at
// a time; a lost network is waited out however long it takes, and picking the same file again after the
// page closed carries on from the pieces already there. The files are sent as they are, minus the hidden
// location (lib/strip-location.ts).

import { useSyncExternalStore } from "react";
import type { FileKind } from "./client-files";
import type { UploadPlan } from "./client-files-data";
import { movieIndex, stripLocation } from "./strip-location";
import { videoCodec } from "./video-codec";

export interface UpFile {
  key: string;
  /** The server's id, once it knows about it. */
  id?: string;
  name: string;
  kind: FileKind;
  bytes: number;
  sent: number;
  state: "waiting" | "sending" | "done" | "again" | "failed";
  /** A small picture to show. */
  thumb?: string;
  /** Still on this phone: can also go to the page. */
  file?: File;
  problem?: string;
  /** Videos: length, when this phone can play it. */
  seconds?: number;
  /** An iPhone probably handed over a smaller copy of this video. */
  copy?: boolean;
}
interface State {
  files: UpFile[];
  /** Waiting for the network. */
  offline: boolean;
  /** Bytes a second, lately. */
  speed: number;
}
const EMPTY: State = { files: [], offline: false, speed: 0 };
const states = new Map<string, State>();
const marks = new Map<string, string>(); // local key → fingerprint
const listeners = new Set<() => void>();
const stops = new Map<string, Set<XMLHttpRequest>>();

const get = (d: string) => states.get(d) ?? EMPTY;
function set(d: string, next: Partial<State>) {
  states.set(d, { ...get(d), ...next });
  listeners.forEach((l) => l());
}
function patch(d: string, key: string, p: Partial<UpFile>) {
  set(d, { files: get(d).files.map((f) => (f.key === key ? { ...f, ...p } : f)) });
}
export function useUpload(delivery: string): State {
  return useSyncExternalStore(
    (l) => (listeners.add(l), () => listeners.delete(l)),
    () => get(delivery),
    () => EMPTY,
  );
}
export const busy = (s: State) => s.files.some((f) => f.state === "waiting" || f.state === "sending");
/** Everything going up right now, for the bar that stays when the sheet is closed. As text, so React only
 *  hears about it when something it shows has changed. */
function uploading(): string {
  const going = [...states.values()].filter(busy);
  const files = going.flatMap((s) => s.files.filter((f) => f.file));
  const total = files.reduce((n, f) => n + f.bytes, 0);
  const sent = files.reduce((n, f) => n + (f.state === "done" ? f.bytes : f.sent), 0);
  const failed = [...states.values()].some((s) => s.files.some((f) => f.state === "failed"));
  return [files.filter((f) => f.state === "waiting" || f.state === "sending").length, total ? Math.min(99, Math.floor((sent / total) * 100)) : 0, going.some((s) => s.offline) ? 1 : 0, failed ? 1 : 0].join();
}
export function useUploading(): { left: number; percent: number; offline: boolean; failed: boolean } {
  const [left, percent, offline, failed] = useSyncExternalStore((l) => (listeners.add(l), () => listeners.delete(l)), uploading, () => "0,0,0,0").split(",").map(Number);
  return { left, percent, offline: !!offline, failed: !!failed };
}
/** Any upload still going on this page. */
const anyBusy = () => [...states.values()].some(busy);

/** Storage said no to this piece. */
class Refused extends Error {}
/** Tikka itself didn't answer properly. */
class Trouble extends Error {}
export async function filesApi<T extends { kind: string }>(body: object): Promise<T> {
  const r = await fetch("/api/files", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  if (r.status >= 500) throw new Trouble("server");
  const j = (await r.json().catch(() => null)) as T | null;
  if (!j) throw new Trouble("server");
  return j;
}

function online(): Promise<void> {
  if (navigator.onLine) return Promise.resolve();
  return new Promise((r) => window.addEventListener("online", () => r(), { once: true }));
}
/** A dropped network is tried again for as long as it takes; storage saying no, 5 times; Tikka being down, about 2 minutes. */
async function again<T>(d: string, gone: () => boolean, work: () => Promise<T>): Promise<T> {
  let no = 0;
  let down = 0;
  for (let i = 0; ; i++) {
    if (gone()) throw new Refused("removed");
    try {
      const r = await work();
      if (get(d).offline) set(d, { offline: false });
      return r;
    } catch (e) {
      if (gone() || (e instanceof Refused && ++no >= 5) || (e instanceof Trouble && ++down >= 18)) throw e;
      if (!(e instanceof Refused || e instanceof Trouble) && i > 0) set(d, { offline: true, speed: 0 });
      await online();
      await new Promise((r) => setTimeout(r, Math.min(8000, 800 * 2 ** i)));
    }
  }
}

// Two pieces in the air at most, whatever they belong to: a dropped network only loses what's in the air,
// and more at once isn't faster on a phone's network.
let free = 2;
const queue: (() => void)[] = [];
async function slot<T>(work: () => Promise<T>): Promise<T> {
  if (free > 0) free--;
  else await new Promise<void>((go) => queue.push(go));
  try {
    return await work();
  } finally {
    const next = queue.shift();
    if (next) next();
    else free++;
  }
}

/** Sends one piece, saying how much has gone; gives up on it after 30 seconds without movement. */
function put(key: string, url: string, piece: Blob, sent: (bytes: number) => void): Promise<void> {
  return new Promise((done, fail) => {
    const x = new XMLHttpRequest();
    const mine = stops.get(key) ?? new Set();
    stops.set(key, mine.add(x));
    let timer = setTimeout(() => x.abort(), 30_000);
    const end = (e: Error | null) => {
      clearTimeout(timer);
      mine.delete(x);
      if (!e) return done();
      sent(0);
      fail(e);
    };
    x.upload.onprogress = (e) => {
      clearTimeout(timer);
      timer = setTimeout(() => x.abort(), 30_000);
      sent(e.loaded);
    };
    x.onload = () => end(x.status === 200 ? null : new Refused(`storage ${x.status}`));
    x.onerror = () => end(new Error("network"));
    x.onabort = () => end(new Error("stalled"));
    x.open("PUT", url);
    x.send(piece);
  });
}

/** The same file picked again gives the same mark, whatever date the phone puts on it. */
async function fingerprint(f: File): Promise<string> {
  const part = async (b: Blob) => new Uint8Array(await b.arrayBuffer());
  let a = 0x811c9dc5, b = 0x1234567;
  for (const bytes of [await part(f.slice(0, 65_536)), await part(f.slice(Math.max(0, f.size - 65_536)))])
    for (const x of bytes) {
      a = Math.imul(a ^ x, 0x01000193);
      b = Math.imul(b + x, 0x85ebca6b) ^ (b >>> 13);
    }
  return `${f.size}-${(a >>> 0).toString(36)}-${(b >>> 0).toString(36)}-${f.name.slice(0, 100)}`;
}

const TYPES: Record<string, string> = { jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", heic: "image/heic", heif: "image/heif", webp: "image/webp", tif: "image/tiff", tiff: "image/tiff", dng: "image/x-adobe-dng", avif: "image/avif", mp4: "video/mp4", m4v: "video/x-m4v", mov: "video/quicktime", webm: "video/webm" };
/** Some phones leave the type empty for HEIC and MOV: the name says it. */
export function mimeOf(f: File): string | null {
  const t = f.type.toLowerCase();
  if (/^(image|video)\//.test(t)) return t === "image/svg+xml" ? null : t;
  return TYPES[f.name.split(".").pop()?.toLowerCase() ?? ""] ?? null;
}

export const isIphone = () => /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);

const PREVIEW_EDGE = 1600;
function draw(src: CanvasImageSource, w: number, h: number): Promise<Blob | null> {
  const k = Math.min(1, PREVIEW_EDGE / Math.max(w, h));
  const c = document.createElement("canvas");
  c.width = Math.max(1, Math.round(w * k));
  c.height = Math.max(1, Math.round(h * k));
  const g = c.getContext("2d")!;
  g.fillStyle = "#fff";
  g.fillRect(0, 0, c.width, c.height);
  g.imageSmoothingQuality = "high";
  g.drawImage(src, 0, 0, c.width, c.height);
  return new Promise((r) => c.toBlob(r, "image/jpeg", 0.78));
}
/** A small picture of a photo, or a video's first second, for the customer's page. Null when this phone can't open it. */
async function smallCopy(f: Blob, kind: FileKind, seconds?: (n: number) => void): Promise<Blob | null> {
  const url = URL.createObjectURL(f);
  const late = new Promise<null>((r) => setTimeout(() => r(null), 15_000));
  try {
    if (kind === "photo") {
      const img = new Image();
      img.src = url;
      return await Promise.race([late, img.decode().then(() => draw(img, img.naturalWidth, img.naturalHeight))]);
    }
    const v = document.createElement("video");
    v.muted = true;
    v.playsInline = true;
    v.preload = "auto";
    const ready = new Promise<Blob | null>((r) => {
      v.onloadeddata = () => {
        if (Number.isFinite(v.duration)) seconds?.(v.duration);
        v.onseeked = () => r(draw(v, v.videoWidth, v.videoHeight));
        v.currentTime = Math.min(1, (v.duration || 2) / 2);
      };
      v.onerror = () => r(null);
    });
    v.src = url;
    v.load();
    return await Promise.race([late, ready]);
  } catch {
    return null;
  } finally {
    URL.revokeObjectURL(url);
  }
}

const PROBLEM: Record<string, string> = {
  too_big: "Not enough space left",
  too_many: "Up to 500 files at a time",
  bad: "Not a photo or video we can send",
  needs_plus: "This needs Tikka Plus",
  not_found: "These files were already sent or deleted",
  signed_out: "Sign in again",
};

const clock = new Map<string, { at: number; bytes: number }>();
function moved(d: string, key: string, sent: number) {
  const before = get(d).files.find((f) => f.key === key)?.sent ?? 0;
  const c = clock.get(d) ?? { at: performance.now(), bytes: 0 };
  c.bytes += Math.max(0, sent - before);
  const secs = (performance.now() - c.at) / 1000;
  let speed = get(d).speed;
  if (secs >= 2) {
    speed = speed ? speed * 0.7 + (c.bytes / secs) * 0.3 : c.bytes / secs;
    clock.set(d, { at: performance.now(), bytes: 0 });
  } else clock.set(d, c);
  set(d, { speed, offline: false, files: get(d).files.map((f) => (f.key === key ? { ...f, sent } : f)) });
}

async function sendOne(d: string, key: string) {
  const f = get(d).files.find((x) => x.key === key);
  if (!f?.file) return;
  const gone = () => !get(d).files.some((x) => x.key === key);
  try {
    const body = await stripLocation(f.file, f.kind);
    const small = await smallCopy(f.file, f.kind, (seconds) => patch(d, key, { seconds }));
    if (gone()) return;
    if (small) patch(d, key, { thumb: URL.createObjectURL(small) });
    const plan = await again(d, gone, () => filesApi<UploadPlan | { kind: keyof typeof PROBLEM }>({ do: "add", id: d, file: { name: f.name, mime: mimeOf(f.file!), bytes: body.size, fingerprint: marks.get(key) } }).then((r) => (r.kind === "error" ? Promise.reject(new Refused("add")) : r)));
    if (plan.kind !== "ready") throw new Refused(PROBLEM[plan.kind] ?? "");
    const p = plan as UploadPlan;
    if (gone()) return void filesApi({ do: "remove", id: p.id }).catch(() => {});
    patch(d, key, { id: p.id });
    if (!p.done) {
      const count = body.size <= p.partBytes ? 1 : Math.ceil(body.size / p.partBytes);
      const size = (n: number) => Math.min(p.partBytes, body.size - (n - 1) * p.partBytes);
      const got = new Map(p.have.map((n) => [n, size(n)]));
      const show = () => moved(d, key, [...got.values()].reduce((a, b) => a + b, 0));
      show();
      const left = Array.from({ length: count }, (_, i) => i + 1).filter((n) => !got.has(n));
      const urls = new Map<number, string>();
      let asking: Promise<void> | null = null;
      const urlFor = async (n: number): Promise<string> => {
        if (!urls.has(n)) {
          asking ??= filesApi<{ kind: string; urls?: Record<number, string> }>({ do: "pieces", id: p.id, parts: [n, ...left.slice(0, 30)] })
            .then((r) => {
              if (!r.urls) throw new Refused("pieces");
              for (const [k, u] of Object.entries(r.urls)) urls.set(Number(k), u);
            })
            .finally(() => (asking = null));
          await asking;
          if (!urls.has(n)) return urlFor(n);
        }
        return urls.get(n)!;
      };
      const worker = async () => {
        for (let n = left.shift(); n; n = left.shift()) {
          const at = n;
          await again(d, gone, async () => {
            const url = await urlFor(at);
            try {
              await slot(async () => {
                if (gone()) return;
                await put(key, url, count === 1 ? body : body.slice((at - 1) * p.partBytes, at * p.partBytes), (b) => {
                  got.set(at, Math.min(b, size(at)));
                  show();
                });
              });
            } catch (e) {
              if (e instanceof Refused) urls.delete(at); // An old address: ask for a new one.
              throw e;
            }
          });
          got.set(at, size(at));
          show();
        }
      };
      await Promise.all([worker(), worker()]);
      await again(d, gone, async () => {
        const r = await filesApi<{ kind: string }>({ do: "finish", id: p.id });
        if (r.kind !== "done") throw new Refused("finish");
      });
    }
    // The small picture is a help, not the work: a failure here never fails the file.
    if (small) {
      try {
        const u = await filesApi<{ kind: string; url?: string }>({ do: "preview", id: p.id });
        if (u.url) {
          await put(key, u.url, small, () => {});
          await filesApi({ do: "previewed", id: p.id });
        }
      } catch {
        // The customer sees the file's name instead.
      }
    }
    patch(d, key, { state: "done", sent: f.bytes });
  } catch (e) {
    if (!gone()) patch(d, key, { state: "failed", sent: 0, problem: e instanceof Refused && Object.values(PROBLEM).includes(e.message) ? e.message : "This one didn't upload" });
  }
}

const TOGETHER = 2;
function run(d: string) {
  const s = get(d);
  const room = TOGETHER - s.files.filter((f) => f.state === "sending").length;
  // Small ones first: something is ready quickly, and the big video doesn't hold up the photos.
  const next = s.files.filter((f) => f.state === "waiting").sort((a, b) => a.bytes - b.bytes).slice(0, Math.max(0, room));
  for (const f of next) {
    patch(d, f.key, { state: "sending" });
    void sendOne(d, f.key).finally(() => run(d));
  }
  void awake();
}

let count = 0;
/** Files just picked. Ones picked before and cut off carry on; ones already there are left alone. */
export async function addPicked(d: string, picked: File[]): Promise<{ skipped: number }> {
  let skipped = 0;
  // The time since the last upload isn't part of this one's speed.
  if (!busy(get(d))) {
    clock.delete(d);
    set(d, { speed: 0 });
  }
  for (const file of picked) {
    const mime = mimeOf(file);
    if (!mime || !file.size) {
      skipped++;
      continue;
    }
    const mark = await fingerprint(file);
    const same = get(d).files.find((f) => marks.get(f.key) === mark);
    if (same) {
      if (same.state === "again" || same.state === "failed") patch(d, same.key, { file, state: "waiting", problem: undefined });
      else if (!same.file) patch(d, same.key, { file });
    } else {
      const key = `u${count++}`;
      marks.set(key, mark);
      set(d, { files: [...get(d).files, { key, name: file.name, kind: mime.startsWith("video/") ? "video" : "photo", bytes: file.size, sent: 0, state: "waiting", file }] });
      // iPhones film in HEVC and hand over a smaller H.264 copy unless "Current" is picked.
      if (mime.startsWith("video/") && isIphone())
        void movieIndex(file)
          .then((m) => m && videoCodec(m.bytes) === "h264" && patch(d, key, { copy: true }))
          .catch(() => {});
    }
    run(d);
  }
  return { skipped };
}

/** What the server already has for this delivery, when the page is opened again. */
export function startFrom(d: string, files: { id: string; name: string; kind: FileKind; bytes: number; done: boolean; preview: boolean; fingerprint: string }[]) {
  if (states.has(d)) return;
  set(d, {
    files: files.map((f) => {
      const key = `u${count++}`;
      marks.set(key, f.fingerprint);
      return { key, id: f.id, name: f.name, kind: f.kind, bytes: f.bytes, sent: f.done ? f.bytes : 0, state: f.done ? "done" : "again", thumb: f.preview ? `/api/files?id=${f.id}` : undefined };
    }),
  });
}

export function removePicked(d: string, key: string) {
  const f = get(d).files.find((x) => x.key === key);
  if (!f) return;
  set(d, { files: get(d).files.filter((x) => x.key !== key) });
  stops.get(key)?.forEach((x) => x.abort());
  marks.delete(key);
  if (f.thumb?.startsWith("blob:")) URL.revokeObjectURL(f.thumb);
  // Only one that isn't up yet: files in the gallery are deleted from the gallery.
  if (f.id && f.state !== "done") void filesApi({ do: "remove", id: f.id }).catch(() => {});
  run(d);
}
export function tryAgain(d: string, key: string) {
  patch(d, key, { state: "waiting", problem: undefined });
  run(d);
}
/** Deleted from the gallery: not here any more either. */
export function dropFiles(ids: string[]) {
  for (const [d, s] of states) if (s.files.some((f) => f.id && ids.includes(f.id))) set(d, { files: s.files.filter((f) => !f.id || !ids.includes(f.id)) });
}
/** Nothing left to upload: next time starts from what the server has. */
export function forget(d: string) {
  for (const f of get(d).files) {
    marks.delete(f.key);
    if (f.thumb?.startsWith("blob:")) URL.revokeObjectURL(f.thumb);
  }
  states.delete(d);
  listeners.forEach((l) => l());
}

/** "About 4 minutes left" */
export function timeLeft(s: State): string {
  if (!s.speed) return "";
  const left = s.files.filter((f) => f.state === "waiting" || f.state === "sending").reduce((n, f) => n + f.bytes - f.sent, 0);
  const secs = left / s.speed;
  if (secs < 60) return "Less than a minute left";
  const mins = Math.round(secs / 60);
  return mins < 60 ? `About ${mins} minute${mins === 1 ? "" : "s"} left` : `About ${Math.floor(mins / 60)}h ${mins % 60}m left`;
}

// Phones pause a page when the screen locks: keep it on while something is uploading, where they allow it.
let lock: WakeLockSentinel | null = null;
let listening = false;
async function awake() {
  if (!listening) {
    listening = true;
    document.addEventListener("visibilitychange", () => void awake());
    window.addEventListener("beforeunload", (e) => {
      if (anyBusy()) e.preventDefault();
    });
  }
  try {
    if (!anyBusy()) {
      await lock?.release();
      lock = null;
    } else if (document.visibilityState === "visible" && (!lock || lock.released)) lock = (await navigator.wakeLock?.request("screen")) ?? null;
  } catch {
    // Not allowed (low battery): the page still says to keep it open.
  }
}
