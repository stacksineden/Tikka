import { createHash, createHmac } from "node:crypto";

// Signed addresses for the client files storage (Cloudflare R2, which speaks Amazon's S3 language):
// each one allows one thing (upload this piece, open this file) for a short time. Pure, so it's tested
// against Amazon's own published example.

const enc = (s: string) => encodeURIComponent(s).replace(/[!'()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);
const hmac = (key: string | Buffer, s: string) => createHmac("sha256", key).update(s).digest();

export function signUrl(o: {
  method: string;
  host: string;
  /** "/bucket/key", not encoded. */
  path: string;
  query?: Record<string, string>;
  seconds: number;
  accessKeyId: string;
  secretAccessKey: string;
  region?: string;
  now?: Date;
}): string {
  const stamp = (o.now ?? new Date()).toISOString().replace(/[-:]|\.\d{3}/g, "");
  const day = stamp.slice(0, 8);
  const region = o.region ?? "auto";
  const scope = `${day}/${region}/s3/aws4_request`;
  const params: Record<string, string> = {
    ...o.query,
    "X-Amz-Algorithm": "AWS4-HMAC-SHA256",
    "X-Amz-Credential": `${o.accessKeyId}/${scope}`,
    "X-Amz-Date": stamp,
    "X-Amz-Expires": String(o.seconds),
    "X-Amz-SignedHeaders": "host",
  };
  const query = Object.keys(params)
    .map((k) => [enc(k), enc(params[k])])
    .sort(([a], [b]) => (a < b ? -1 : 1))
    .map(([k, v]) => `${k}=${v}`)
    .join("&");
  const path = o.path.split("/").map(enc).join("/");
  const request = [o.method, path, query, `host:${o.host}`, "", "host", "UNSIGNED-PAYLOAD"].join("\n");
  const text = ["AWS4-HMAC-SHA256", stamp, scope, createHash("sha256").update(request).digest("hex")].join("\n");
  const key = hmac(hmac(hmac(hmac(`AWS4${o.secretAccessKey}`, day), region), "s3"), "aws4_request");
  return `https://${o.host}${path}?${query}&X-Amz-Signature=${createHmac("sha256", key).update(text).digest("hex")}`;
}
