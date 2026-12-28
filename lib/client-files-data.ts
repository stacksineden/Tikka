import "server-only";

// Files sent to customers, kept (docs/FILE_DELIVERY.md; rules in lib/client-files.ts). Real businesses go
// through open_delivery(), add_client_file(), send_delivery() and the rest (owner only) and
// delivery_page() / delivery_file() (server only): supabase/migrations/20261231940000_client_files.sql, and 20261231950000_change_files.sql for changing a sent link.
// The demo keeps the rows in memory. Both keep the files themselves in R2, in {business}/{delivery}/.

import { randomBytes, randomUUID } from "node:crypto";
import { connection } from "next/server";
import { getBookings } from "./bookings-data";
import { deletesAt, type FileKind } from "./client-files";
import { SPACE_BYTES } from "./plus";
import { getBusiness, isDbId } from "./data";
import { deleteFile, deleteFolder, fileUrl, finishUpload, partBytesFor, partUrl, PART_BYTES, putUrl, r2Configured, startUpload, storedBytes, uploadedParts } from "./r2";
import { demoAllowed, getOwnerUser } from "./session";
import { adminClient } from "./supabase/admin";
import { createClient } from "./supabase/server";
import type { Business, SessionUser } from "./types";

type Owner = Pick<SessionUser, "id" | "role" | "businessOwnerId">;
type Biz = Pick<Business, "id" | "slug" | "plusUntil">;

export interface StoredFile {
  id: string;
  name: string;
  kind: FileKind;
  mime: string;
  bytes: number;
  preview: boolean;
  done: boolean;
  fingerprint: string;
}
export interface StoredDelivery {
  id: string;
  bookingId: string;
  token: string;
  sentAt?: string;
  endsAt?: string;
  downloadedAt?: string;
  deletedAt?: string;
  /** Something was added after it was sent. */
  changedAt?: string;
  files: StoredFile[];
}
export interface ClientPage {
  slug: string;
  name: string;
  what: string;
  /** Their booking pass, for the review once they came in. */
  pass?: string;
  live: boolean;
  sentAt: string;
  files: Pick<StoredFile, "id" | "name" | "kind" | "mime" | "bytes" | "preview">[];
}

/* ------------------------------------------------------------ demo */

type DemoFile = StoredFile & { uploadId?: string; removed?: boolean };
/** Files can still go in or out: being put together, or a link that's working. */
const demoOpen = (d: DemoDelivery) => !d.deletedAt && (!d.sentAt || demoLive(d));
type DemoDelivery = Omit<StoredDelivery, "files"> & { owner: string; slug: string; name: string; what: string; pass?: string; files: DemoFile[]; purged?: boolean };
const demo: Map<string, DemoDelivery> = ((globalThis as { __tikkaFiles?: Map<string, DemoDelivery> }).__tikkaFiles ??= new Map());
const DEMO = "demo";
const demoLive = (d: DemoDelivery) => !!d.sentAt && !d.deletedAt && new Date() < deletesAt(d.sentAt);
const plain = (d: DemoDelivery): StoredDelivery => ({ id: d.id, bookingId: d.bookingId, token: d.token, sentAt: d.sentAt, endsAt: d.sentAt && deletesAt(d.sentAt).toISOString(), downloadedAt: d.downloadedAt, deletedAt: d.deletedAt, changedAt: d.changedAt, files: d.files.filter((f) => !f.removed).map(({ uploadId: _u, removed: _r, ...f }) => (void _u, void _r, f)) });
const demoUsed = (owner: string) => [...demo.values()].filter((d) => d.owner === owner).reduce((n, d) => n + d.files.reduce((m, f) => m + f.bytes, 0), 0);

/* ------------------------------------------------------------ owner */

interface Row {
  id: string;
  booking_id: string;
  token: string;
  sent_at: string | null;
  ends_at: string | null;
  downloaded_at: string | null;
  deleted_at: string | null;
  changed_at?: string | null;
  files: StoredFile[];
}
const from = (r: Row): StoredDelivery => ({ id: r.id, bookingId: r.booking_id, token: r.token, sentAt: r.sent_at ?? undefined, endsAt: r.ends_at ?? undefined, downloadedAt: r.downloaded_at ?? undefined, deletedAt: r.deleted_at ?? undefined, changedAt: r.changed_at ?? undefined, files: r.files });

/** The latest for each booking. Null when files can't be sent at all (no storage keys, or before the migration). */
export async function getDeliveries(user: Owner, b: Biz): Promise<StoredDelivery[] | null> {
  if (user.role !== "owner" || !r2Configured()) return null;
  if (!isDbId(b.id)) {
    await connection();
    const latest = new Map<string, DemoDelivery>();
    for (const d of demo.values()) if (d.owner === user.id && (d.sentAt || (!d.deletedAt && d.files.length))) latest.set(d.bookingId, d);
    return [...latest.values()].map(plain);
  }
  const { data, error } = await (await createClient()).rpc("my_deliveries", { p_business: b.id });
  return error || !Array.isArray(data) ? null : (data as Row[]).map(from);
}

export type OpenResult = { kind: "open"; delivery: StoredDelivery; used: number; limit: number } | { kind: "sent"; delivery: StoredDelivery; used: number; limit: number } | { kind: "needs_plus" | "not_found" | "cancelled" | "error" };

export async function openDelivery(user: Owner, b: Biz, bookingId: string): Promise<OpenResult> {
  if (user.role !== "owner" || !r2Configured()) return { kind: "error" };
  if (!isDbId(b.id)) {
    const day = 86_400_000;
    const k = (await getBookings(user, new Date(Date.now() - 400 * day), new Date(Date.now() + 400 * day))).find((x) => x.id === bookingId);
    if (!k) return { kind: "not_found" };
    const all = [...demo.values()].filter((d) => d.owner === user.id && d.bookingId === bookingId);
    const sent = all.find(demoLive);
    if (sent) return { kind: "sent", delivery: plain(sent), used: demoUsed(user.id), limit: SPACE_BYTES.pro };
    if (k.status !== "booked" && k.status !== "arrived") return { kind: "cancelled" };
    let d = all.find((x) => !x.sentAt && !x.deletedAt);
    if (!d) {
      d = { id: randomUUID(), owner: user.id, slug: b.slug, bookingId, token: randomBytes(12).toString("hex"), name: k.firstName, what: k.service, pass: k.viewToken, files: [] };
      demo.set(d.id, d);
    }
    return { kind: "open", delivery: plain(d), used: demoUsed(user.id), limit: SPACE_BYTES.pro };
  }
  if (!isDbId(bookingId)) return { kind: "not_found" };
  const { data, error } = await (await createClient()).rpc("open_delivery", { p_business: b.id, p_booking: bookingId });
  if (error || !data) return { kind: "error" };
  const r = data as { kind: "open" | "sent" | "needs_plus" | "not_found" | "cancelled"; delivery?: Row; used?: number; limit?: number };
  if (r.kind === "open" && r.delivery) return { kind: "open", delivery: from(r.delivery), used: Number(r.used ?? 0), limit: Number(r.limit ?? SPACE_BYTES.free) };
  if (r.kind === "sent" && r.delivery) return { kind: "sent", delivery: from(r.delivery), used: Number(r.used ?? 0), limit: Number(r.limit ?? SPACE_BYTES.free) };
  return { kind: r.kind as "needs_plus" };
}

const PREVIEW = "-p";
/** Storage key of a file: {business}/{delivery}/{file}. The demo has a folder of its own. */
const keyOf = (business: string, delivery: string, file: string) => `${isDbId(business) ? business : DEMO}/${delivery}/${file}`;

export interface NewFile {
  name: string;
  kind: FileKind;
  mime: string;
  bytes: number;
  fingerprint: string;
}
/** Where to send it. `have`: the pieces already there. One piece only: a single address. */
export type UploadPlan = { kind: "ready"; id: string; done: boolean; partBytes: number; have: number[] };
export type AddResult = UploadPlan | { kind: "too_big" | "too_many" | "bad" | "not_found" | "needs_plus" | "error" };

interface Mine {
  id: string;
  key: string;
  bytes: number;
  uploadId?: string;
  done: boolean;
}

async function myFile(user: Owner, id: string): Promise<Mine | null> {
  if (!isDbId(user.id)) {
    for (const d of demo.values()) {
      const f = d.owner === user.id && demoOpen(d) ? d.files.find((x) => x.id === id && !x.removed) : undefined;
      if (f) return { id, key: keyOf(DEMO, d.id, id), bytes: f.bytes, uploadId: f.uploadId, done: f.done };
    }
    return null;
  }
  if (!isDbId(id)) return null;
  const { data } = await (await createClient()).rpc("my_client_file", { p_file: id });
  const r = data as { id: string; delivery_id: string; business_id: string; bytes: number; upload_id: string | null; done: boolean } | null;
  return r ? { id, key: keyOf(r.business_id, r.delivery_id, id), bytes: Number(r.bytes), uploadId: r.upload_id ?? undefined, done: r.done } : null;
}
async function keepUpload(user: Owner, id: string, uploadId: string): Promise<string> {
  if (!isDbId(user.id)) {
    for (const d of demo.values()) {
      const f = d.files.find((x) => x.id === id);
      if (f) return (f.uploadId ??= uploadId);
    }
    return uploadId;
  }
  const { data } = await adminClient().rpc("client_file_uploading", { p_file: id, p_upload_id: uploadId });
  return typeof data === "string" ? data : uploadId;
}

export async function addFile(user: Owner, b: Biz, deliveryId: string, f: NewFile): Promise<AddResult> {
  if (user.role !== "owner" || !r2Configured()) return { kind: "error" };
  let id: string;
  if (!isDbId(b.id)) {
    const d = demo.get(deliveryId);
    if (!d || d.owner !== user.id || !demoOpen(d)) return { kind: "not_found" };
    const had = d.files.find((x) => x.fingerprint === f.fingerprint && !x.removed);
    if (!had && demoUsed(user.id) + f.bytes > SPACE_BYTES.pro) return { kind: "too_big" };
    id = had?.id ?? randomUUID();
    if (!had) d.files.push({ ...f, id, preview: false, done: false });
  } else {
    if (!isDbId(deliveryId)) return { kind: "not_found" };
    const { data, error } = await (await createClient()).rpc("add_client_file", { p_delivery: deliveryId, p_name: f.name, p_kind: f.kind, p_mime: f.mime, p_bytes: f.bytes, p_fingerprint: f.fingerprint });
    const r = data as { kind: string; id?: string } | null;
    if (error || !r) return { kind: "error" };
    if (r.kind !== "added" || !r.id) return { kind: r.kind as "bad" };
    id = r.id;
  }
  const m = await myFile(user, id);
  if (!m) return { kind: "not_found" };
  const partBytes = partBytesFor(m.bytes);
  if (m.done || m.bytes <= PART_BYTES) return { kind: "ready", id, done: m.done, partBytes, have: [] };
  let have: number[] = [];
  const parts = m.uploadId ? await uploadedParts(m.key, m.uploadId) : null;
  // Pieces of the right size only; a cut-off one goes again.
  if (parts) have = parts.filter((p) => p.bytes === Math.min(partBytes, m.bytes - (p.part - 1) * partBytes)).map((p) => p.part);
  else if (m.uploadId && (await finishFile(user, id))) return { kind: "ready", id, done: true, partBytes, have: [] };
  if (!m.uploadId) await keepUpload(user, id, await startUpload(m.key));
  return { kind: "ready", id, done: false, partBytes, have };
}

/** Addresses for the next pieces (or for the whole file when it's small). */
export async function pieceUrls(user: Owner, id: string, parts: number[]): Promise<Record<number, string> | null> {
  const m = await myFile(user, id);
  if (!m || m.done) return null;
  if (m.bytes <= PART_BYTES) return { 1: putUrl(m.key) };
  if (!m.uploadId) return null;
  const last = Math.ceil(m.bytes / partBytesFor(m.bytes));
  return Object.fromEntries(parts.filter((p) => Number.isInteger(p) && p >= 1 && p <= last).slice(0, 50).map((p) => [p, partUrl(m.key, m.uploadId!, p)]));
}

/** Puts the pieces together, and counts the file only if storage has every byte of it. */
export async function finishFile(user: Owner, id: string): Promise<boolean> {
  const m = await myFile(user, id);
  if (!m) return false;
  if (m.done) return true;
  if (m.bytes > PART_BYTES && m.uploadId) {
    const parts = await uploadedParts(m.key, m.uploadId);
    if (parts) {
      const size = partBytesFor(m.bytes);
      const want = Math.ceil(m.bytes / size);
      const by = new Map(parts.map((p) => [p.part, p]));
      const etags = Array.from({ length: want }, (_, i) => by.get(i + 1));
      if (etags.some((p, i) => !p || p.bytes !== Math.min(size, m.bytes - i * size))) return false;
      await finishUpload(m.key, m.uploadId, etags.map((p) => p!.etag));
    }
  }
  const there = await storedBytes(m.key);
  if (there !== m.bytes) return false;
  if (!isDbId(user.id)) {
    for (const d of demo.values())
      for (const f of d.files)
        if (f.id === id) {
          Object.assign(f, { done: true, uploadId: undefined });
          if (d.sentAt) Object.assign(d, { changedAt: new Date().toISOString(), downloadedAt: undefined });
        }
    return true;
  }
  const { data } = await adminClient().rpc("client_file_done", { p_file: id, p_bytes: there });
  return data === true;
}

export async function previewUrl(user: Owner, id: string): Promise<string | null> {
  const m = await myFile(user, id);
  return m && putUrl(m.key + PREVIEW);
}
export async function previewDone(user: Owner, id: string): Promise<void> {
  const m = await myFile(user, id);
  const size = m && (await storedBytes(m.key + PREVIEW));
  if (!size || size > 3_000_000) return;
  if (!isDbId(user.id)) {
    for (const d of demo.values()) for (const f of d.files) if (f.id === id) f.preview = true;
  } else await adminClient().rpc("client_file_previewed", { p_file: id });
}
/** The owner's own picture of a file that's up (carrying on after closing the page). */
export async function ownerPreview(user: Owner, id: string): Promise<string | null> {
  const m = await myFile(user, id);
  return m && fileUrl(m.key + PREVIEW, { mime: "image/jpeg" });
}

/** Takes a file out, before or after sending. On a sent link it's gone from their page at once, and from
 *  storage right after. `last`: a sent link keeps at least one. */
export async function removeFile(user: Owner, id: string): Promise<"ok" | "last" | "not_found"> {
  let where: { business: string; delivery: string } | null = null;
  if (!isDbId(user.id)) {
    const d = [...demo.values()].find((x) => x.owner === user.id && demoOpen(x) && x.files.some((f) => f.id === id && !f.removed));
    const f = d?.files.find((x) => x.id === id);
    if (!d || !f) return "not_found";
    if (d.sentAt && f.done) {
      if (!d.files.some((x) => x !== f && x.done && !x.removed)) return "last";
      f.removed = true;
    } else d.files = d.files.filter((x) => x !== f);
    where = { business: DEMO, delivery: d.id };
  } else {
    if (!isDbId(id)) return "not_found";
    const { data, error } = await (await createClient()).rpc("take_out_client_file", { p_file: id });
    if (error) throw new Error(`take_out_client_file: ${error.message}`);
    const r = data as { kind: "removed" | "last" | "not_found"; business_id?: string; delivery_id?: string };
    if (r.kind !== "removed" || !r.business_id || !r.delivery_id) return r.kind === "last" ? "last" : "not_found";
    where = { business: r.business_id, delivery: r.delivery_id };
  }
  const key = keyOf(where.business, where.delivery, id);
  // If storage doesn't answer, the bytes go with the delivery's folder on its last day.
  await Promise.all([deleteFile(key), deleteFile(key + PREVIEW)]).catch(() => {});
  return "ok";
}

export async function sendDelivery(user: Owner, id: string): Promise<{ kind: "sent"; delivery: StoredDelivery } | { kind: "empty" | "uploading" | "not_found" | "error" }> {
  if (!isDbId(user.id)) {
    const d = demo.get(id);
    if (!d || d.owner !== user.id || d.deletedAt) return { kind: "not_found" };
    if (!d.files.length) return { kind: "empty" };
    if (d.files.some((f) => !f.done)) return { kind: "uploading" };
    d.sentAt ??= new Date().toISOString();
    return { kind: "sent", delivery: plain(d) };
  }
  if (!isDbId(id)) return { kind: "not_found" };
  const { data, error } = await (await createClient()).rpc("send_delivery", { p_delivery: id });
  const r = data as { kind: "sent" | "empty" | "uploading" | "not_found"; delivery?: Row } | null;
  if (error || !r) return { kind: "error" };
  return r.kind === "sent" && r.delivery ? { kind: "sent", delivery: from(r.delivery) } : { kind: r.kind as "empty" };
}

/** The link stops at once; the files go right after (or with the daily job, if storage doesn't answer). */
export async function deleteDelivery(user: Owner, b: Biz, id: string): Promise<boolean> {
  if (!isDbId(b.id)) {
    const d = demo.get(id);
    if (!d || d.owner !== user.id) return false;
    d.deletedAt ??= new Date().toISOString();
    return true;
  }
  if (!isDbId(id)) return false;
  const { data } = await (await createClient()).rpc("delete_delivery", { p_delivery: id });
  return data === true;
}

/* ------------------------------------------------------------ the customer */

const TOKEN = /^[a-f0-9]{24}$/;

export async function getClientPage(token: string): Promise<ClientPage | null> {
  if (!TOKEN.test(token)) return null;
  if (demoAllowed) {
    await connection();
    const d = [...demo.values()].find((x) => x.token === token && x.sentAt);
    if (d) return { slug: d.slug, name: d.name, what: d.what, pass: undefined, live: demoLive(d), sentAt: d.sentAt!, files: demoLive(d) ? plain(d).files.filter((f) => f.done) : [] };
  }
  const { data, error } = await adminClient().rpc("delivery_page", { p_token: token });
  const r = data as { slug: string; name: string | null; what: string | null; pass: string | null; arrived: boolean | null; live: boolean; sent_at: string; files: ClientPage["files"] } | null;
  if (error || !r) return null;
  return { slug: r.slug, name: r.name ?? "", what: r.what ?? "", pass: r.arrived && r.pass ? r.pass : undefined, live: r.live, sentAt: r.sent_at, files: r.files };
}

/** The signed-in owner looking at their own link. */
export async function ownsDelivery(token: string): Promise<boolean> {
  const user = await getOwnerUser();
  if (user?.role !== "owner") return false;
  const b = await getBusiness(user);
  return !!b && (await getClientPage(token))?.slug === b.slug;
}

/** A fresh address for one file of a working link: long enough for a slow download, never past the last day. */
export async function clientFileUrl(token: string, id: string, how: "preview" | "open" | "save", count = how === "save"): Promise<string | null> {
  if (!TOKEN.test(token) || !isDbId(id)) return null;
  let r: { business_id: string; delivery_id: string; name: string; mime: string; preview: boolean; ends_at: string } | null = null;
  const d = demoAllowed ? [...demo.values()].find((x) => x.token === token) : undefined;
  if (d) {
    const f = demoLive(d) ? d.files.find((x) => x.id === id && x.done && !x.removed) : undefined;
    if (f) r = { business_id: DEMO, delivery_id: d.id, name: f.name, mime: f.mime, preview: f.preview, ends_at: deletesAt(d.sentAt!).toISOString() };
    if (f && count) d.downloadedAt ??= new Date().toISOString();
  } else {
    const { data } = await adminClient().rpc("delivery_file", { p_token: token, p_file: id, p_save: count });
    r = data as typeof r;
  }
  if (!r) return null;
  const key = keyOf(r.business_id, r.delivery_id, id);
  const seconds = Math.max(60, Math.min(12 * 3600, Math.floor((Date.parse(r.ends_at) - Date.now()) / 1000)));
  if (how === "preview") return r.preview ? fileUrl(key + PREVIEW, { mime: "image/jpeg", seconds }) : null;
  return fileUrl(key, how === "save" ? { saveAs: r.name, mime: r.mime, seconds } : { mime: r.mime, seconds });
}

/* ------------------------------------------------------------ the daily job */

/** Deletes the files of links that ended, were deleted, or were never sent. Answers how many deliveries. */
export async function purgeDeliveries(): Promise<number> {
  if (!r2Configured()) return 0;
  let n = 0;
  if (demoAllowed)
    for (const d of demo.values())
      if (!d.purged && (d.deletedAt || (d.sentAt && !demoLive(d)))) {
        await deleteFolder(`${DEMO}/${d.id}/`);
        d.purged = true;
        n++;
      }
  const admin = adminClient();
  const { data, error } = await admin.rpc("deliveries_to_purge", { p_limit: 200 });
  if (error) throw new Error(`deliveries_to_purge: ${error.message}`);
  for (const d of (data ?? []) as { id: string; business_id: string }[]) {
    await deleteFolder(`${d.business_id}/${d.id}/`);
    await admin.rpc("delivery_purged", { p_delivery: d.id });
    n++;
  }
  await admin.rpc("purge_delivery_rows");
  return n;
}
