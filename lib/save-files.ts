// Browser only: saving files from a customer's link. Most browsers are simply told to download, and carry
// on by themselves after a drop. iPhones put downloads in the Files app, where people don't look, so
// there Tikka fetches the files first (a dropped network is waited out, and it goes on from the byte it
// stopped at) and then opens the iPhone's own "Save to Photos". Very big videos still go to Files.

import type { FileKind } from "./client-files";

export interface SaveFile {
  id: string;
  name: string;
  kind: FileKind;
  mime: string;
  bytes: number;
}
/** What an iPhone can hold at once without the page being closed on it. */
const BATCH = 200e6;
const BATCH_FILES = 30;

/** In place of a link's token: the owner saving their own files from the gallery. */
export const MINE = "mine";
const address = (token: string, id: string, how: "open" | "save") => (token === MINE ? `/api/files?id=${id}&how=${how}` : `/api/f/${token}/${id}?how=${how}`);

/** An iPhone or iPad that can put files into Photos from a page. */
export function savesToPhotos(): boolean {
  const apple = /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  try {
    return apple && !!navigator.canShare?.({ files: [new File(["x"], "x.jpg", { type: "image/jpeg" })] });
  } catch {
    return false;
  }
}

/** Splits what's to save: the next lot for Photos, what comes after it, and what's too big for it. */
export function batches<T extends Pick<SaveFile, "bytes">>(files: T[]): { now: T[]; later: T[]; big: T[] } {
  const big = files.filter((f) => f.bytes > BATCH);
  const rest = files.filter((f) => f.bytes <= BATCH);
  let sum = 0;
  let n = 0;
  while (n < rest.length && n < BATCH_FILES && sum + rest[n].bytes <= BATCH) sum += rest[n++].bytes;
  return { now: rest.slice(0, n), later: rest.slice(n), big };
}

/** The browser's own download. */
export function download(token: string, id: string) {
  const frame = document.createElement("iframe");
  frame.hidden = true;
  frame.src = address(token, id, "save");
  document.body.append(frame);
  setTimeout(() => frame.remove(), 10 * 60_000);
}

export async function fetchFile(token: string, f: SaveFile, got: (bytes: number) => void, stop: AbortSignal): Promise<File> {
  const parts: Uint8Array<ArrayBuffer>[] = [];
  let have = 0;
  for (let tries = 0; ; tries++) {
    try {
      const r = await fetch(address(token, f.id, "open"), { signal: stop, cache: "no-store", headers: have ? { Range: `bytes=${have}-` } : {} });
      if (r.status === 404) throw new DOMException("ended", "NotFoundError");
      if (!r.ok || !r.body) throw new Error("storage");
      if (have && r.status !== 206) {
        parts.length = 0;
        have = 0;
      }
      const reader = r.body.getReader();
      for (;;) {
        let timer: ReturnType<typeof setTimeout> | undefined;
        const stalled = new Promise<never>((_, no) => (timer = setTimeout(() => no(new Error("stalled")), 30_000)));
        const step = await Promise.race([reader.read(), stalled]).finally(() => clearTimeout(timer));
        if (step.done) break;
        parts.push(step.value);
        have += step.value.length;
        tries = 0;
        got(have);
      }
      if (have === f.bytes) return new File(parts, f.name, { type: f.mime });
      if (have > f.bytes) {
        parts.length = 0;
        have = 0;
      }
      throw new Error("short");
    } catch (e) {
      if (stop.aborted || (e as Error).name === "NotFoundError" || tries > 40) throw e;
      if (!navigator.onLine) await new Promise<void>((r) => window.addEventListener("online", () => r(), { once: true }));
      await new Promise((r) => setTimeout(r, Math.min(8000, 800 * 2 ** tries)));
    }
  }
}

/** Tells the business it's been saved, once it really has. */
export function savedPing(token: string, ids: string[]) {
  for (const id of ids) void fetch(address(token, id, "save"), { redirect: "manual", keepalive: true }).catch(() => {});
}
