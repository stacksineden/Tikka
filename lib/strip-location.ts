// Takes the place a photo or video was shot out of the file before it's sent to a customer (someone who
// works from home would be giving away their address). Only the location is blanked, in place: same
// length, and the picture, sound and camera details are left as they are. Works on the phone, on
// slices, so a 2 GB video isn't read into memory. A file it can't read is returned untouched.

type Patch = { at: number; bytes: Uint8Array<ArrayBuffer> };
const latin = (b: Uint8Array) => {
  let s = "";
  for (let i = 0; i < b.length; i += 8192) s += String.fromCharCode(...b.subarray(i, i + 8192));
  return s;
};
const ascii = (s: string) => Uint8Array.from(s, (c) => c.charCodeAt(0));

/** Blanks the GPS block of a TIFF/EXIF structure starting at `base`. */
export function exifPatches(b: Uint8Array, base: number): Patch[] {
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength);
  const le = b[base] === 0x49 && b[base + 1] === 0x49;
  if (!le && !(b[base] === 0x4d && b[base + 1] === 0x4d)) return [];
  const u16 = (at: number) => v.getUint16(at, le);
  const u32 = (at: number) => v.getUint32(at, le);
  const size: Record<number, number> = { 1: 1, 2: 1, 3: 2, 4: 4, 5: 8, 6: 1, 7: 1, 9: 4, 10: 8 };
  try {
    if (u16(base + 2) !== 42) return [];
    const ifd = base + u32(base + 4);
    for (let i = 0, n = u16(ifd); i < n; i++) {
      const e = ifd + 2 + i * 12;
      if (u16(e) !== 0x8825) continue;
      const gps = base + u32(e + 8);
      const count = u16(gps);
      if (count > 64) return [];
      const out: Patch[] = [];
      for (let j = 0; j < count; j++) {
        const g = gps + 2 + j * 12;
        const len = (size[u16(g + 2)] ?? 1) * u32(g + 4);
        if (len > 4 && len < 4096 && base + u32(g + 8) + len <= b.length) out.push({ at: base + u32(g + 8), bytes: new Uint8Array(len) });
      }
      // No entries left, and nothing where they were.
      out.push({ at: gps, bytes: new Uint8Array(2 + count * 12) });
      return out;
    }
  } catch {
    // Cut short or damaged: leave it.
  }
  return [];
}

/** Location written as text: XMP's GPS fields (Lightroom, Photoshop). */
export function xmpPatches(text: string): Patch[] {
  const out: Patch[] = [];
  for (const m of text.matchAll(/exif:GPS\w+(?:="([^"]*)"|>([^<]*)<)/g)) {
    const value = m[1] ?? m[2];
    if (value) out.push({ at: m.index + m[0].length - 1 - value.length, bytes: ascii(" ".repeat(value.length)) });
  }
  return out;
}

export function photoPatches(b: Uint8Array): Patch[] {
  const out: Patch[] = [];
  if (b[0] === 0xff && b[1] === 0xd8) {
    // JPEG: the blocks before the picture itself.
    for (let i = 2; i + 4 < b.length && b[i] === 0xff && b[i + 1] !== 0xda; ) {
      const len = (b[i + 2] << 8) | b[i + 3];
      if (b[i + 1] === 0xe1) {
        const block = b.subarray(i + 4, i + 2 + len);
        if (latin(block.subarray(0, 6)) === "Exif\0\0") out.push(...exifPatches(block, 6).map((p) => ({ ...p, at: p.at + i + 4 })));
        else out.push(...xmpPatches(latin(block)).map((p) => ({ ...p, at: p.at + i + 4 })));
      }
      i += 2 + len;
    }
    return out;
  }
  // HEIC, PNG, WebP, TIFF: find the blocks by their own markers.
  const text = latin(b);
  if (/^(II\*\0|MM\0\*)/.test(text)) out.push(...exifPatches(b, 0));
  for (const m of text.matchAll(/(?:Exif\0\0|eXIf|EXIF[\s\S]{4})(?=II\*\0|MM\0\*)/g)) out.push(...exifPatches(b, m.index + m[0].length));
  out.push(...xmpPatches(text));
  return out;
}

/** A video's index ("moov"): iPhone's and Android's location, renamed so nothing reads it, and emptied. */
export function moovPatches(b: Uint8Array): Patch[] {
  const text = latin(b);
  const out: Patch[] = [];
  let had = false;
  for (const m of text.matchAll(/com\.apple\.quicktime\.location\.[\w.-]+/g)) {
    had = true;
    out.push({ at: m.index, bytes: ascii("com.apple.quicktime.".padEnd(m[0].length, "x")) });
  }
  // Android and older cameras: a box of its own. "free" means "nothing here".
  for (const m of text.matchAll(/\xa9xyz|loci/g)) {
    const at = m.index;
    if (at < 4) continue;
    const len = new DataView(b.buffer, b.byteOffset + at - 4, 4).getUint32(0);
    if (len < 8 || len > 1000 || at - 4 + len > b.length) continue;
    out.push({ at, bytes: ascii("free") }, { at: at + 4, bytes: new Uint8Array(len - 8) });
  }
  // The coordinates themselves: "+06.5244+003.3792+012.000/".
  if (had) for (const m of text.matchAll(/[+-]\d{2}\.\d+[+-]\d{3}\.\d+(?:[+-]\d+(?:\.\d+)?)?\//g)) out.push({ at: m.index, bytes: ascii(m[0].replace(/\d/g, "0")) });
  return out;
}

export function patched(file: Blob, patches: Patch[]): Blob {
  if (!patches.length) return file;
  const parts: BlobPart[] = [];
  let from = 0;
  for (const p of [...patches].sort((a, b) => a.at - b.at)) {
    if (p.at < from) continue;
    parts.push(file.slice(from, p.at), p.bytes);
    from = p.at + p.bytes.length;
  }
  parts.push(file.slice(from));
  const out = new Blob(parts, { type: file.type });
  return out.size === file.size ? out : file;
}

const bytes = async (b: Blob) => new Uint8Array(await b.arrayBuffer());

/** A video's index and where it starts, read without loading the video. Null when there isn't one. */
export async function movieIndex(file: Blob): Promise<{ at: number; bytes: Uint8Array } | null> {
  for (let at = 0; at + 8 <= file.size; ) {
    const head = await bytes(file.slice(at, at + 16));
    const v = new DataView(head.buffer);
    let len = v.getUint32(0);
    if (len === 1 && head.length >= 16) len = Number(v.getBigUint64(8));
    if (len === 0) len = file.size - at;
    if (len < 8) return null;
    if (latin(head.subarray(4, 8)) === "moov") return len > 60e6 ? null : { at, bytes: await bytes(file.slice(at, at + len)) };
    at += len;
  }
  return null;
}

export async function stripLocation(file: Blob, kind: "photo" | "video"): Promise<Blob> {
  try {
    if (kind === "photo") return file.size > 150e6 ? file : patched(file, photoPatches(await bytes(file)));
    const index = await movieIndex(file);
    if (index) return patched(file, moovPatches(index.bytes).map((p) => ({ ...p, at: p.at + index.at })));
  } catch {
    // Never stands in the way of sending.
  }
  return file;
}
