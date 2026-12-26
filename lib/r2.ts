import "server-only";

import { signUrl } from "./r2-sign";

// The storage for files sent to customers (docs/FILE_DELIVERY.md), a private Cloudflare R2 bucket. The
// key stays here; browsers get short-lived signed addresses and talk straight to storage.

const MB = 1024 * 1024;
/** Up to this size a file goes in one piece. Every piece but the last is the same size. */
export const PART_BYTES = 5 * MB;
/** Storage takes 10,000 pieces at most, so a very big video has bigger ones. */
export const partBytesFor = (bytes: number) => Math.max(PART_BYTES, Math.ceil(bytes / 9000 / MB) * MB);

function env() {
  const id = process.env.R2_ACCOUNT_ID ?? "";
  return { host: `${id}.r2.cloudflarestorage.com`, bucket: process.env.R2_BUCKET ?? "", accessKeyId: process.env.R2_ACCESS_KEY_ID ?? "", secretAccessKey: process.env.R2_SECRET_ACCESS_KEY ?? "", id };
}
export function r2Configured(): boolean {
  const e = env();
  return !!(e.id && e.bucket && e.accessKeyId && e.secretAccessKey);
}

function signed(method: string, key: string, query: Record<string, string> = {}, seconds = 300): string {
  const { host, bucket, accessKeyId, secretAccessKey } = env();
  return signUrl({ method, host, path: `/${bucket}${key ? `/${key}` : ""}`, query, seconds, accessKeyId, secretAccessKey });
}
async function call(method: string, key: string, query?: Record<string, string>, body?: string): Promise<string> {
  const r = await fetch(signed(method, key, query), { method, body, cache: "no-store" });
  const text = await r.text();
  // R2 can answer 200 with an error inside when it puts the pieces together.
  if (!r.ok || text.includes("<Error>")) throw new Error(`R2 ${method} ${r.status} ${/<Code>([^<]*)/.exec(text)?.[1] ?? ""}`);
  return text;
}
const tag = (xml: string, name: string) => new RegExp(`<${name}>([^<]*)</${name}>`).exec(xml)?.[1];

export async function startUpload(key: string): Promise<string> {
  const id = tag(await call("POST", key, { uploads: "" }), "UploadId");
  if (!id) throw new Error("R2 gave no upload id");
  return id;
}
export const partUrl = (key: string, uploadId: string, part: number) => signed("PUT", key, { partNumber: String(part), uploadId }, 6 * 3600);
export const putUrl = (key: string) => signed("PUT", key, {}, 3600);

/** The pieces storage already has. Null when that upload is over (finished, or thrown away after 7 days). */
export async function uploadedParts(key: string, uploadId: string): Promise<{ part: number; etag: string; bytes: number }[] | null> {
  const out: { part: number; etag: string; bytes: number }[] = [];
  let marker = "";
  for (;;) {
    let xml: string;
    try {
      xml = await call("GET", key, { uploadId, ...(marker ? { "part-number-marker": marker } : {}) });
    } catch (e) {
      if (e instanceof Error && /NoSuchUpload/.test(e.message)) return null;
      throw e;
    }
    for (const [, p] of xml.matchAll(/<Part>([\s\S]*?)<\/Part>/g)) out.push({ part: Number(tag(p, "PartNumber")), etag: (tag(p, "ETag") ?? "").replaceAll("&quot;", '"'), bytes: Number(tag(p, "Size")) });
    marker = tag(xml, "NextPartNumberMarker") ?? "";
    if (tag(xml, "IsTruncated") !== "true" || !marker) return out;
  }
}
export async function finishUpload(key: string, uploadId: string, etags: string[]): Promise<void> {
  const parts = etags.map((e, i) => `<Part><PartNumber>${i + 1}</PartNumber><ETag>${e.replace(/[^\w"-]/g, "")}</ETag></Part>`).join("");
  await call("POST", key, { uploadId }, `<CompleteMultipartUpload>${parts}</CompleteMultipartUpload>`);
}
/** The size of a file that's there, else null. */
export async function storedBytes(key: string): Promise<number | null> {
  const r = await fetch(signed("HEAD", key), { method: "HEAD", cache: "no-store" });
  if (r.status === 404) return null;
  if (!r.ok) throw new Error(`R2 HEAD ${r.status}`);
  return Number(r.headers.get("content-length"));
}
/** Opens the file; with a name, the browser saves it under that name instead. */
export function fileUrl(key: string, o: { saveAs?: string; mime?: string; seconds?: number } = {}): string {
  return signed(
    "GET",
    key,
    {
      ...(o.saveAs ? { "response-content-disposition": `attachment; filename*=UTF-8''${encodeURIComponent(o.saveAs)}` } : {}),
      ...(o.mime ? { "response-content-type": o.mime } : {}),
    },
    o.seconds ?? 3600,
  );
}
export async function deleteFile(key: string): Promise<void> {
  await call("DELETE", key);
}
/** Deletes everything under a folder. `prefix` must end with "/", so one can't reach its neighbour. */
export async function deleteFolder(prefix: string): Promise<number> {
  if (!/^[\w-]+\/[\w-]+\/$/.test(prefix)) throw new Error("Not a delivery's folder");
  let n = 0;
  for (;;) {
    const xml = await call("GET", "", { "list-type": "2", prefix });
    const keys = [...xml.matchAll(/<Key>([^<]*)<\/Key>/g)].map((m) => m[1]);
    for (let i = 0; i < keys.length; i += 10) await Promise.all(keys.slice(i, i + 10).map(deleteFile));
    n += keys.length;
    if (!keys.length || tag(xml, "IsTruncated") !== "true") return n;
  }
}
