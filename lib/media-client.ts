// Browser-only image and video helpers for card setup (TECH_PLAN §14: logo 256px WebP,
// background 1080×1080 WebP (The Print's square frame; 1200×600 before 20 Dec 2026), video ≤30 s and ≤20 MB with a poster frame captured here).

import { SMALL_SUFFIX, XS_SUFFIX } from "./media-path";
import { parseExif, toneHex } from "./photo-meta";
import { LIMITS } from "./setup";
import { browserClient } from "./supabase/client";
import type { PhotoCamera, PortfolioPhoto } from "./types";
import { HEVC_PROBLEM, videoCodec } from "./video-codec";

function loadImage(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("That file isn't an image we can read."));
    img.src = url;
  });
}

/**
 * WebP where the browser can make it. Safari on iPhone can't: asked for WebP it quietly gives a PNG,
 * which ignores quality and comes out several MB for a photo (uploads then hit the bucket's 2 MB limit
 * or fail on mobile data). So without WebP, photos become JPEG; logos (`keepClear`) stay PNG for
 * their transparent background.
 */
function encode(canvas: HTMLCanvasElement, quality: number, keepClear = false) {
  const webp = canvas.toDataURL("image/webp", quality);
  if (webp.startsWith("data:image/webp")) return webp;
  return keepClear ? webp : canvas.toDataURL("image/jpeg", quality);
}

function toWebp(source: CanvasImageSource, sw: number, sh: number, sx: number, sy: number, w: number, h: number, quality = 0.82, keepClear = false) {
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d")!;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(source, sx, sy, sw, sh, 0, 0, w, h);
  return encode(canvas, quality, keepClear);
}

/** Centre-crops to the target aspect ratio and scales down. */
function cropTo(img: HTMLImageElement, w: number, h: number, keepClear = false) {
  const target = w / h;
  const iw = img.naturalWidth;
  const ih = img.naturalHeight;
  const sw = iw / ih > target ? ih * target : iw;
  const sh = iw / ih > target ? ih : iw / target;
  return toWebp(img, sw, sh, (iw - sw) / 2, (ih - sh) / 2, w, h, 0.82, keepClear);
}

export async function prepareLogo(file: File): Promise<string> {
  if (!file.type.startsWith("image/")) throw new Error("Choose an image file (PNG, JPG or WebP).");
  const img = await loadImage(file);
  if (Math.min(img.naturalWidth, img.naturalHeight) < LIMITS.logoMinPx) {
    throw new Error(`Use a logo at least ${LIMITS.logoMinPx}px wide so it stays sharp.`);
  }
  return cropTo(img, 256, 256, true);
}

/** The card's framed photo (The Print, docs/REWARD_CARD.md): square, 1080px, centre-cropped. Older
 *  backgrounds are 1200×600; the frame centre-crops them on screen. */
export async function prepareCover(file: File): Promise<string> {
  if (!file.type.startsWith("image/")) throw new Error("Choose a photo (JPG, PNG or WebP).");
  const img = await loadImage(file);
  if (Math.min(img.naturalWidth, img.naturalHeight) < 600) throw new Error("Use a photo at least 600px on its shorter side.");
  const side = Math.min(1080, img.naturalWidth, img.naturalHeight);
  return cropTo(img, side, side);
}

export interface VideoInfo {
  url: string;
  duration: number;
  video: HTMLVideoElement;
}

export function readVideo(file: File): Promise<VideoInfo> {
  return new Promise((resolve, reject) => {
    if (!/^video\/(mp4|quicktime)$/.test(file.type) && !/\.(mp4|mov)$/i.test(file.name)) {
      reject(new Error("Use an MP4 or MOV video."));
      return;
    }
    if (file.size > LIMITS.videoBytes) {
      reject(new Error("That video is over 20 MB. Trim it or export at a lower quality."));
      return;
    }
    const url = URL.createObjectURL(file);
    const video = document.createElement("video");
    video.preload = "metadata";
    video.muted = true;
    video.playsInline = true;
    video.onloadedmetadata = () => {
      if (video.duration > LIMITS.videoSeconds + 0.5) {
        reject(new Error(`Keep it to ${LIMITS.videoSeconds} seconds. This one is ${Math.round(video.duration)}.`));
        return;
      }
      resolve({ url, duration: video.duration, video });
    };
    video.onerror = () => reject(new Error("We couldn't read that video. Try another file."));
    video.src = url;
  });
}

/** Grabs the frame at `time` seconds as a 720px-wide WebP poster. */
export function capturePoster(video: HTMLVideoElement, time: number): Promise<string> {
  return new Promise((resolve, reject) => {
    const grab = () => {
      const w = 720;
      const h = Math.round((video.videoHeight / video.videoWidth) * w) || 405;
      try {
        resolve(toWebp(video, video.videoWidth, video.videoHeight, 0, 0, w, h, 0.78));
      } catch {
        reject(new Error("We couldn't grab a frame from that video."));
      }
    };
    if (Math.abs(video.currentTime - time) < 0.05 && video.readyState >= 2) return grab();
    video.onseeked = grab;
    video.currentTime = Math.min(time, Math.max(0, video.duration - 0.1));
  });
}

/**
 * A prepared photo: a WebP data URL, or the full photo with a phone copy beside it (uploaded
 * together; see smallOf() in lib/media-path.ts).
 */
export type Prepared = string | { full: string; small: string };

/** The phone copy: 1000px on the long side, kept under ~170 KB. */
const SMALL_EDGE = 1000;

/** Scales to `edge` px on the long side, lowering size then quality until under `budget` characters of data URL. */
function shrink(img: HTMLImageElement, edges: number[], budget: number): string {
  const iw = img.naturalWidth;
  const ih = img.naturalHeight;
  let url = "";
  for (const quality of [0.8, 0.72, 0.64]) {
    for (const edge of edges) {
      const scale = Math.min(1, edge / Math.max(iw, ih));
      url = toWebp(img, iw, ih, 0, 0, Math.round(iw * scale), Math.round(ih * scale), quality);
      if (url.length < budget) return url;
    }
  }
  return url;
}

async function readPhoto(file: File): Promise<HTMLImageElement> {
  if (!file.type.startsWith("image/")) throw new Error("Choose a photo (JPG, PNG or WebP).");
  const img = await loadImage(file);
  if (Math.max(img.naturalWidth, img.naturalHeight) < 400) throw new Error("Use a photo at least 400px wide.");
  return img;
}

// Budgets are data-URL characters (base64 is about 4/3 of the bytes): ~450 KB for a full photo,
// ~170 KB for a phone copy. The storage bucket refuses anything over 2 MB regardless.
const FULL_BUDGET = 600_000;
const SMALL_BUDGET = 230_000;

/** The full photo plus its phone copy. */
async function withSmall(file: File, edges: number[]): Promise<{ full: string; small: string }> {
  const img = await readPhoto(file);
  return { full: shrink(img, edges, FULL_BUDGET), small: shrink(img, [SMALL_EDGE, 900, 800], SMALL_BUDGET) };
}

/** The photo's main colour, from an 8×8 copy of it. */
function toneOf(img: HTMLImageElement): string | undefined {
  try {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 8;
    const ctx = canvas.getContext("2d")!;
    ctx.drawImage(img, 0, 0, 8, 8);
    const d = ctx.getImageData(0, 0, 8, 8).data;
    let r = 0, g = 0, b = 0;
    for (let i = 0; i < d.length; i += 4) { r += d[i]; g += d[i + 1]; b += d[i + 2]; }
    return toneHex(r / 64, g / 64, b / 64);
  } catch {
    return undefined;
  }
}

/** Camera settings from the original file's first 128 KB (where a JPEG keeps its EXIF block). */
async function cameraOf(file: File): Promise<PhotoCamera | undefined> {
  try {
    return parseExif(await file.slice(0, 128 * 1024).arrayBuffer());
  } catch {
    return undefined;
  }
}

export type PhotoDetails = Pick<PortfolioPhoto, "width" | "height" | "tone" | "camera">;

/** Portfolio photo: the whole photo up to 1600px with a phone copy, a 400px square thumbnail, and
 *  the original's shape, main colour and camera settings (the WebP copies keep none of them). */
export async function preparePortfolio(file: File): Promise<{ url: Prepared; thumbUrl: string; details: PhotoDetails }> {
  const [img, camera] = await Promise.all([readPhoto(file), cameraOf(file)]);
  const tone = toneOf(img);
  return {
    url: { full: shrink(img, [1600, 1400, 1200, 1000], FULL_BUDGET), small: shrink(img, [SMALL_EDGE, 900, 800], SMALL_BUDGET) },
    thumbUrl: cropTo(img, 400, 400),
    details: { width: img.naturalWidth, height: img.naturalHeight, ...(tone ? { tone } : {}), ...(camera ? { camera } : {}) },
  };
}

/** The business page's hero: the whole photo (cropped on screen around its focal point). No phone
 *  copy: a phone shows a tall slice of a wide photo, so it needs the full height. */
export async function prepareHero(file: File): Promise<string> {
  return shrink(await readPhoto(file), [1920, 1600, 1400, 1200], FULL_BUDGET);
}

/** About photo: up to 1600px on its long side (shown uncropped), with a phone copy. */
export function prepareAbout(file: File): Promise<Prepared> {
  return withSmall(file, [1600, 1400, 1200, 1000]);
}

/** Service photo: the whole photo, up to 1600px (cropped on screen, never on upload), with a phone copy. */
export function prepareService(file: File): Promise<Prepared> {
  return withSmall(file, [1600, 1400, 1200, 1000]);
}

/** Team photo: square, 600 × 600. */
export async function prepareCropped(file: File, w: number, h: number): Promise<string> {
  if (!file.type.startsWith("image/")) throw new Error("Choose a photo (JPG, PNG or WebP).");
  return cropTo(await loadImage(file), w, h);
}

/** The tiny copy shown blurred while the photo loads (lib/blur.ts): 24px wide, a few hundred bytes. */
async function blurCopy(file: Blob): Promise<Blob | null> {
  try {
    const bmp = await createImageBitmap(file);
    const w = 24;
    const h = Math.max(1, Math.round((bmp.height / bmp.width) * w));
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    canvas.getContext("2d")!.drawImage(bmp, 0, 0, w, h);
    bmp.close();
    const webp = await new Promise<Blob | null>((resolve) => canvas.toBlob((b) => resolve(b), "image/webp", 0.6));
    if (webp?.type === "image/webp") return webp;
    return await new Promise((resolve) => canvas.toBlob((b) => resolve(b), "image/jpeg", 0.6));
  } catch {
    return null;
  }
}

/** The photos that get a blurred copy: the ones pages show large (not logos, team faces or posters). */
const BLURRED: string[] = ["portfolio", "hero", "about", "service", "space"];

/** What a file is for: its folder in storage ({user}/{kind}/{file}). */
export type MediaKind = "logo" | "background" | "video" | "video-poster" | "portfolio" | "hero" | "about" | "service" | "team" | "space";

const EXT: Record<string, string> = { "image/webp": "webp", "image/png": "png", "image/jpeg": "jpg", "video/mp4": "mp4", "video/quicktime": "mov" };

/**
 * Sends a prepared file to storage and returns its address. Signed in: straight from the browser
 * to Supabase Storage, into the person's own folder (the bucket's rules check it). DEMO (the demo
 * business, no account): the in-memory media route.
 */
export async function uploadMedia(file: Blob, kind: MediaKind, name?: string): Promise<string> {
  const sb = browserClient();
  const { data } = await sb.auth.getSession();
  const user = data.session?.user;
  if (user) {
    const bucket = file.type.startsWith("video/") ? "videos" : "images";
    const path = `${user.id}/${kind}/${name ?? `${crypto.randomUUID()}.${EXT[file.type] ?? "bin"}`}`;
    const { error } = await sb.storage.from(bucket).upload(path, file, { contentType: file.type, cacheControl: "31536000" });
    if (error) throw new Error(/size|large/i.test(error.message) ? "That file is too big. Try a smaller one." : "That upload didn't go through. Try again.");
    // A photo's blurred copy beside it ("{name}-xs.webp"), only for the photos pages show large; never
    // for a phone copy. Best effort: the photo works without it.
    if (bucket === "images" && BLURRED.includes(kind) && path.endsWith(".webp") && !path.endsWith(SMALL_SUFFIX)) {
      const xs = await blurCopy(file);
      if (xs) await sb.storage.from(bucket).upload(path.slice(0, -".webp".length) + XS_SUFFIX, xs, { contentType: xs.type || "image/webp", cacheControl: "31536000", upsert: true }).catch(() => null);
    }
    return sb.storage.from(bucket).getPublicUrl(path).data.publicUrl;
  }
  const res = await fetch("/api/demo/media", { method: "POST", body: file, headers: { "Content-Type": file.type } });
  const r = (await res.json().catch(() => ({ ok: false }))) as { ok: boolean; url?: string; error?: string };
  if (!r.ok || !r.url) throw new Error(r.error ?? "That upload didn't go through. Try again.");
  return r.url;
}

/**
 * A prepared photo uploaded to storage; returns the full photo's address. With a phone copy, the
 * copy goes up first ("{id}.s-sm.webp"), then the photo ("{id}.s.webp"), so a saved photo always
 * has its copy. The demo store (no account) keeps the full photo only.
 */
export async function uploadPhoto(prepared: Prepared, kind: MediaKind): Promise<string> {
  const blob = async (d: string) => (await fetch(d)).blob();
  if (typeof prepared === "string") return uploadMedia(await blob(prepared), kind);
  const { data } = await browserClient().auth.getSession();
  if (!data.session?.user) return uploadMedia(await blob(prepared.full), kind);
  const id = crypto.randomUUID();
  await uploadMedia(await blob(prepared.small), kind, `${id}${SMALL_SUFFIX}`);
  return uploadMedia(await blob(prepared.full), kind, `${id}.s.webp`);
}

/**
 * An ID or CAC photo for Get paid: up to 1800px so the text stays readable, into the owner's own
 * folder of the private `kyc` bucket (only Tikka admins can open it). Returns the stored path.
 */
export async function uploadKycPhoto(file: File, kind: "id" | "cac"): Promise<string> {
  const img = await readPhoto(file);
  const data = shrink(img, [1800, 1600, 1400, 1200], 1_400_000);
  const sb = browserClient();
  const { data: s } = await sb.auth.getSession();
  const user = s.session?.user;
  if (!user) throw new Error("Sign in again to add your documents.");
  const path = `${user.id}/kyc/${kind}-${crypto.randomUUID()}.webp`;
  const blob = await (await fetch(data)).blob();
  const { error } = await sb.storage.from("kyc").upload(path, blob, { contentType: blob.type || "image/webp" });
  if (error) throw new Error(/size|large/i.test(error.message) ? "That photo is too big. Try another." : "That upload didn't go through. Try again.");
  return path;
}

/** Refuses HEVC ("High Efficiency" iPhone video): many Android phones can't play it. */
export async function checkPlayable(file: File): Promise<void> {
  if (videoCodec(new Uint8Array(await file.arrayBuffer())) === "hevc") throw new Error(HEVC_PROBLEM);
}

/* ------------------------------------------------------------ Bunny Stream */

/** What startVideoUploadAction() hands the browser: a pass for one upload, nothing more. */
export interface StreamPass {
  guid: string;
  libraryId: string;
  expires: number;
  signature: string;
  endpoint: string;
}

const b64 = (s: string) => btoa(unescape(encodeURIComponent(s)));

/**
 * Sends a video straight to Bunny Stream (the tus upload protocol, in one piece: our videos are
 * 20 MB at most). `onProgress` gets 0–1. The API key never reaches the browser; the pass is
 * signed for this one video and expires within the hour.
 */
export async function uploadToStream(file: File, pass: StreamPass, onProgress?: (done: number) => void): Promise<void> {
  const auth = {
    AuthorizationSignature: pass.signature,
    AuthorizationExpire: String(pass.expires),
    VideoId: pass.guid,
    LibraryId: pass.libraryId,
    "Tus-Resumable": "1.0.0",
  };
  const created = await fetch(pass.endpoint, {
    method: "POST",
    headers: { ...auth, "Upload-Length": String(file.size), "Upload-Metadata": `filetype ${b64(file.type || "video/mp4")},title ${b64(pass.guid)}` },
  }).catch(() => null);
  const location = created?.headers.get("Location");
  if (!created?.ok || !location) throw new Error("That upload didn't start. Check your connection and try again.");
  const url = new URL(location, pass.endpoint).toString();
  await new Promise<void>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("PATCH", url);
    for (const [k, v] of Object.entries({ ...auth, "Upload-Offset": "0", "Content-Type": "application/offset+octet-stream" })) xhr.setRequestHeader(k, v);
    xhr.upload.onprogress = (e) => e.lengthComputable && onProgress?.(e.loaded / e.total);
    xhr.onload = () => (xhr.status >= 200 && xhr.status < 300 ? resolve() : reject(new Error("That upload didn't go through. Try again.")));
    xhr.onerror = () => reject(new Error("The upload stopped. Check your connection and try again."));
    xhr.send(file);
  });
}

/**
 * Waits while Bunny makes the phone copy (usually under a minute for a short clip), asking every
 * few seconds. Resolves with the video's address; gives up after 10 minutes.
 */
export async function waitForStream(
  guid: string,
  check: (guid: string) => Promise<{ state: "processing" } | { state: "ready"; url: string } | { state: "failed" }>,
): Promise<string> {
  const until = Date.now() + 10 * 60_000;
  for (let wait = 3000; Date.now() < until; wait = Math.min(wait + 1000, 6000)) {
    await new Promise((r) => setTimeout(r, wait));
    const s = await check(guid).catch(() => ({ state: "processing" as const }));
    if (s.state === "ready") return s.url;
    if (s.state === "failed") throw new Error("We couldn't prepare that video. Try another file.");
  }
  throw new Error("That video is taking too long. Try again, or try a shorter clip.");
}

/** A client's picture of the look they want (often a small screenshot, so any size): up to 1200px. */
export async function prepareLook(file: File): Promise<string> {
  if (file.type && !file.type.startsWith("image/")) throw new Error("Choose a photo.");
  const img = await loadImage(file);
  const scale = Math.min(1, 1200 / Math.max(img.naturalWidth, img.naturalHeight));
  return toWebp(img, img.naturalWidth, img.naturalHeight, 0, 0, Math.round(img.naturalWidth * scale), Math.round(img.naturalHeight * scale), 0.8);
}
