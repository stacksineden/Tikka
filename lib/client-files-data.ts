import "server-only";

// Files sent to customers, kept (docs/FILE_DELIVERY.md; rules in lib/client-files.ts). Real businesses go
// through open_delivery(), add_client_file(), send_delivery() and the rest (owner only) and
// delivery_page() / delivery_file() (server only): supabase/migrations/20261231940000_client_files.sql and 20261231996000_gallery.sql (files are kept while the plan lasts).
// The demo keeps the rows in memory. Both keep the files themselves in R2, in {business}/{delivery}/.

import type { Look } from "./birthday-memory";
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
  /** Picked for the link; the others are only in the gallery. */
  onLink: boolean;
}
/** One booking's folder: its files, and the one link that carries the picked ones. */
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
  /** False on links sent before the gallery: their client was told the files go on the last day, and they do. */
  kept: boolean;
  files: StoredFile[];
}
/** A folder in the gallery. Owner only: it has the client's number. */
export interface GalleryFolder {
  id: string;
  bookingId: string;
  name: string;
  phone?: string;
  service: string;
  startsAt: string;
  /** Booked it themselves. */
  online: boolean;
  sentAt?: string;
  endsAt?: string;
  downloadedAt?: string;
  kept: boolean;
  count: number;
  bytes: number;
  /** A file with a small picture, for the list. */
  cover?: string;
  /** Only when one client is open. */
  files?: StoredFile[];
}
export interface Gallery {
  used: number;
  limit: number;
  /** The plan has ended: the day the files are deleted (YYYY-MM-DD). */
  endsOn?: string;
  folders: GalleryFolder[];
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

type DemoFile = StoredFile & { uploadId?: string; face?: boolean };
/** In the gallery: files can go in or out. */
const demoOpen = (d: DemoDelivery) => !d.deletedAt;
type DemoDelivery = Omit<StoredDelivery, "files"> & { owner: string; slug: string; name: string; what: string; pass?: string; phone?: string; startsAt: string; online: boolean; addedAt: string; files: DemoFile[] };
const demo: Map<string, DemoDelivery> = ((globalThis as { __tikkaFiles?: Map<string, DemoDelivery> }).__tikkaFiles ??= new Map());
const DEMO = "demo";
const demoLive = (d: DemoDelivery) => !!d.sentAt && !d.deletedAt && !!d.endsAt && Date.now() < Date.parse(d.endsAt);
const plain = (d: DemoDelivery): StoredDelivery => ({ id: d.id, bookingId: d.bookingId, token: d.token, sentAt: d.sentAt, endsAt: d.endsAt, downloadedAt: d.downloadedAt, deletedAt: d.deletedAt, changedAt: d.changedAt, kept: true, files: d.files.map(({ uploadId: _u, face: _f, ...f }) => (void _u, void _f, f)) });
const demoUsed = (owner: string) => [...demo.values()].filter((d) => d.owner === owner && demoOpen(d)).reduce((n, d) => n + d.files.reduce((m, f) => m + f.bytes, 0), 0);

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
  kept?: boolean;
  files: RowFile[];
}
type RowFile = Omit<StoredFile, "onLink"> & { on_link?: boolean };
const fileFrom = ({ on_link, ...f }: RowFile): StoredFile => ({ ...f, onLink: !!on_link });
const from = (r: Row): StoredDelivery => ({ id: r.id, bookingId: r.booking_id, token: r.token, sentAt: r.sent_at ?? undefined, endsAt: r.ends_at ?? undefined, downloadedAt: r.downloaded_at ?? undefined, deletedAt: r.deleted_at ?? undefined, changedAt: r.changed_at ?? undefined, kept: r.kept !== false, files: r.files.map(fileFrom) });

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
    let d = all.find(demoOpen);
    if (!d) {
      d = { id: randomUUID(), owner: user.id, slug: b.slug, bookingId, token: randomBytes(12).toString("hex"), name: k.firstName, what: k.service, pass: k.viewToken, phone: k.phone, startsAt: k.startsAt, online: k.source !== "owner", addedAt: new Date().toISOString(), kept: true, files: [] };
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

/** The gallery's list, or with `folder` that client's folders with their files. Null when there's no storage. */
export async function getGallery(user: Owner, b: Biz, folder?: string): Promise<Gallery | null> {
  if (user.role !== "owner" || !r2Configured()) return null;
  if (!isDbId(b.id)) {
    await connection();
    const all = [...demo.values()].filter((d) => d.owner === user.id && demoOpen(d) && d.files.length).sort((x, y) => y.addedAt.localeCompare(x.addedAt));
    const one = folder ? demo.get(folder) : undefined;
    const mine = folder ? all.filter((d) => d.id === folder || (!!one?.phone && d.phone === one.phone)) : all;
    return {
      used: demoUsed(user.id),
      limit: SPACE_BYTES.pro,
      folders: mine.map((d) => ({ id: d.id, bookingId: d.bookingId, name: d.name, phone: d.phone, service: d.what, startsAt: d.startsAt, online: d.online, sentAt: d.sentAt, endsAt: d.endsAt, downloadedAt: d.downloadedAt, kept: true, count: d.files.length, bytes: d.files.reduce((n, f) => n + f.bytes, 0), cover: d.files.find((f) => f.preview)?.id, files: folder ? plain(d).files : undefined })),
    };
  }
  if (folder && !isDbId(folder)) return null;
  const { data, error } = await (await createClient()).rpc("my_gallery", { p_business: b.id, p_delivery: folder ?? null });
  if (error || !data) return null;
  type F = { id: string; booking_id: string; name: string; phone: string | null; service: string; starts_at: string; online: boolean; sent_at: string | null; ends_at: string | null; downloaded_at: string | null; kept: boolean; count: number; bytes: number; cover: string | null; files: RowFile[] | null };
  const r = data as { used: number; limit: number; ends_on: string | null; folders: F[] };
  return {
    used: Number(r.used),
    limit: Number(r.limit),
    endsOn: r.ends_on ?? undefined,
    folders: r.folders.map((f) => ({ id: f.id, bookingId: f.booking_id, name: f.name, phone: f.phone ?? undefined, service: f.service, startsAt: f.starts_at, online: f.online, sentAt: f.sent_at ?? undefined, endsAt: f.ends_at ?? undefined, downloadedAt: f.downloaded_at ?? undefined, kept: f.kept, count: f.count, bytes: Number(f.bytes), cover: f.cover ?? undefined, files: f.files?.map(fileFrom) })),
  };
}

/** Today's notice once the plan has ended with files still in the gallery. */
export async function filesEnding(b: Biz): Promise<{ endsOn: string; files: number } | null> {
  if (!isDbId(b.id)) return null;
  const { data } = await (await createClient()).rpc("files_ending", { p_business: b.id });
  const r = data as { ends_on: string; files: number } | null;
  return r ? { endsOn: r.ends_on, files: r.files } : null;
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
  name: string;
  mime: string;
}

async function myFile(user: Owner, id: string): Promise<Mine | null> {
  if (!isDbId(user.id)) {
    for (const d of demo.values()) {
      const f = d.owner === user.id && demoOpen(d) ? d.files.find((x) => x.id === id) : undefined;
      if (f) return { id, key: keyOf(DEMO, d.id, id), bytes: f.bytes, uploadId: f.uploadId, done: f.done, name: f.name, mime: f.mime };
    }
    return null;
  }
  if (!isDbId(id)) return null;
  const { data } = await (await createClient()).rpc("my_client_file", { p_file: id });
  const r = data as { id: string; delivery_id: string; business_id: string; bytes: number; upload_id: string | null; done: boolean; name: string; mime: string } | null;
  return r ? { id, key: keyOf(r.business_id, r.delivery_id, id), bytes: Number(r.bytes), uploadId: r.upload_id ?? undefined, done: r.done, name: r.name, mime: r.mime } : null;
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
    const had = d.files.find((x) => x.fingerprint === f.fingerprint);
    if (!had && demoUsed(user.id) + f.bytes > SPACE_BYTES.pro) return { kind: "too_big" };
    id = had?.id ?? randomUUID();
    if (!had) d.files.push({ ...f, id, preview: false, done: false, onLink: false });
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
        if (f.id === id) Object.assign(f, { done: true, uploadId: undefined });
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
/** The owner opening or saving one of their own files, in full. */
export async function ownerFileUrl(user: Owner, id: string, how: "open" | "save"): Promise<string | null> {
  const m = await myFile(user, id);
  return m?.done ? fileUrl(m.key, how === "save" ? { saveAs: m.name, mime: m.mime, seconds: 12 * 3600 } : { mime: m.mime, seconds: 12 * 3600 }) : null;
}
/** The owner's own picture of a file that's up. */
export async function ownerPreview(user: Owner, id: string): Promise<string | null> {
  const m = await myFile(user, id);
  return m && fileUrl(m.key + PREVIEW, { mime: "image/jpeg" });
}

/* ---- a client's picture, and their photos for a birthday (20261231997000_client_photos.sql) */

const shown = (f: DemoFile) => f.kind === "photo" && f.done && f.preview;

/** "Use as their picture", or take it off: one photo per WhatsApp number. */
export async function setClientPhoto(user: Owner, id: string, on: boolean): Promise<boolean> {
  if (user.role !== "owner") return false;
  if (!isDbId(user.id)) {
    const mine = [...demo.values()].filter((d) => d.owner === user.id && demoOpen(d));
    const phone = mine.find((d) => d.files.some((f) => f.id === id && shown(f)))?.phone;
    if (!phone) return false;
    for (const d of mine) if (d.phone === phone) for (const f of d.files) f.face = f.id === id && on;
    return true;
  }
  if (!isDbId(id)) return false;
  const { data, error } = await (await createClient()).rpc("set_client_photo", { p_file: id, p_on: on });
  return !error && data === true;
}

/** Each client's picture, by number: a file's id. */
export async function getClientPhotos(user: Owner, businessId: string): Promise<Record<string, string>> {
  if (user.role !== "owner" || !r2Configured()) return {};
  if (!isDbId(businessId)) {
    const out: Record<string, string> = {};
    for (const d of demo.values()) if (d.owner === user.id && demoOpen(d) && d.phone) for (const f of d.files) if (f.face && shown(f)) out[d.phone] = f.id;
    return out;
  }
  const { data, error } = await (await createClient()).rpc("client_photos", { p_business: businessId });
  return error || !data ? {} : (data as Record<string, string>);
}

/** These clients' photos, newest visit first. */
export async function getLooks(user: Owner, businessId: string, phones: string[]): Promise<Record<string, Look[]>> {
  if (user.role !== "owner" || !phones.length || !r2Configured()) return {};
  if (!isDbId(businessId)) {
    const out: Record<string, Look[]> = {};
    for (const d of [...demo.values()].sort((a, b) => b.startsAt.localeCompare(a.startsAt)))
      if (d.owner === user.id && demoOpen(d) && d.phone && phones.includes(d.phone)) (out[d.phone] ??= []).push(...d.files.filter(shown).map((f) => ({ id: f.id, at: d.startsAt, service: d.what })));
    return out;
  }
  const { data, error } = await (await createClient()).rpc("client_looks", { p_business: businessId, p_phones: phones.slice(0, 200) });
  return error || !data ? {} : (data as Record<string, Look[]>);
}

/** Deletes files for good, from the gallery and from any link. Answers how many went. */
export async function deleteFiles(user: Owner, ids: string[]): Promise<number> {
  let gone: { id: string; delivery_id: string; business_id: string }[] = [];
  if (!isDbId(user.id)) {
    for (const d of demo.values()) {
      if (d.owner !== user.id || !demoOpen(d)) continue;
      const out = d.files.filter((f) => ids.includes(f.id));
      if (!out.length) continue;
      gone.push(...out.map((f) => ({ id: f.id, delivery_id: d.id, business_id: DEMO })));
      d.files = d.files.filter((f) => !ids.includes(f.id));
      if (demoLive(d) && !d.files.some((f) => f.onLink)) d.endsAt = new Date().toISOString();
    }
  } else {
    const { data, error } = await (await createClient()).rpc("delete_client_files", { p_files: ids.filter(isDbId).slice(0, 500) });
    if (error) throw new Error(`delete_client_files: ${error.message}`);
    gone = data as typeof gone;
  }
  await fromStorage(gone).catch(() => {}); // What storage didn't answer for goes with the daily job.
  return gone.length;
}
/** Takes marked files out of storage, then forgets their rows. */
async function fromStorage(files: { id: string; delivery_id: string; business_id: string }[]): Promise<void> {
  for (let i = 0; i < files.length; i += 10) {
    const some = files.slice(i, i + 10);
    await Promise.all(some.flatMap((f) => [deleteFile(keyOf(f.business_id, f.delivery_id, f.id)), deleteFile(keyOf(f.business_id, f.delivery_id, f.id) + PREVIEW)]));
    const real = some.map((f) => f.id).filter((_, n) => some[n].business_id !== DEMO);
    if (real.length) await adminClient().rpc("client_files_gone", { p_files: real });
  }
}

/** Makes the link with these files on it, or changes what's on one that works (same address, same last day). */
export async function sendDelivery(user: Owner, id: string, files: string[]): Promise<{ kind: "sent"; delivery: StoredDelivery } | { kind: "empty" | "uploading" | "needs_plus" | "not_found" | "error" }> {
  if (!isDbId(user.id)) {
    const d = demo.get(id);
    if (!d || d.owner !== user.id || d.deletedAt) return { kind: "not_found" };
    const picked = d.files.filter((f) => files.includes(f.id));
    if (!picked.length) return { kind: "empty" };
    if (picked.some((f) => !f.done)) return { kind: "uploading" };
    const live = demoLive(d);
    const more = picked.some((f) => !f.onLink);
    for (const f of d.files) f.onLink = picked.includes(f);
    const now = new Date().toISOString();
    if (!live) Object.assign(d, { sentAt: now, endsAt: deletesAt(now).toISOString(), changedAt: undefined, downloadedAt: undefined });
    else if (more) Object.assign(d, { changedAt: now, downloadedAt: undefined });
    return { kind: "sent", delivery: plain(d) };
  }
  if (!isDbId(id)) return { kind: "not_found" };
  const { data, error } = await (await createClient()).rpc("send_delivery", { p_delivery: id, p_files: files.filter(isDbId).slice(0, 500) });
  const r = data as { kind: "sent" | "empty" | "uploading" | "needs_plus" | "not_found"; delivery?: Row } | null;
  if (error || !r) return { kind: "error" };
  return r.kind === "sent" && r.delivery ? { kind: "sent", delivery: from(r.delivery) } : { kind: r.kind as "empty" };
}

/** The link stops at once; the files stay in the gallery. */
export async function stopDelivery(user: Owner, id: string): Promise<boolean> {
  if (!isDbId(user.id)) {
    const d = demo.get(id);
    if (!d || d.owner !== user.id || !demoLive(d)) return false;
    d.endsAt = new Date().toISOString();
    return true;
  }
  if (!isDbId(id)) return false;
  const { data } = await (await createClient()).rpc("stop_delivery", { p_delivery: id });
  return data === true;
}

/* ------------------------------------------------------------ the customer */

const TOKEN = /^[a-f0-9]{24}$/;

export async function getClientPage(token: string): Promise<ClientPage | null> {
  if (!TOKEN.test(token)) return null;
  if (demoAllowed) {
    await connection();
    const d = [...demo.values()].find((x) => x.token === token && x.sentAt);
    if (d) return { slug: d.slug, name: d.name, what: d.what, pass: undefined, live: demoLive(d), sentAt: d.sentAt!, files: demoLive(d) ? plain(d).files.filter((f) => f.done && f.onLink) : [] };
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
    const f = demoLive(d) ? d.files.find((x) => x.id === id && x.done && x.onLink) : undefined;
    if (f) r = { business_id: DEMO, delivery_id: d.id, name: f.name, mime: f.mime, preview: f.preview, ends_at: d.endsAt! };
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

/** Deletes what storage should lose: single files, then whole folders (a plan that ended 30 days ago, a
 *  booking that's gone, a link from before the gallery that ended). Answers how many folders. */
export async function purgeDeliveries(): Promise<number> {
  if (!r2Configured()) return 0;
  let n = 0;
  const admin = adminClient();
  const { data, error } = await admin.rpc("deliveries_to_purge", { p_limit: 200 });
  if (error) throw new Error(`deliveries_to_purge: ${error.message}`);
  const { data: single } = await admin.rpc("client_files_to_purge", { p_limit: 500 });
  await fromStorage((single ?? []) as { id: string; delivery_id: string; business_id: string }[]).catch(() => {});
  for (const d of (data ?? []) as { id: string; business_id: string }[]) {
    await deleteFolder(`${d.business_id}/${d.id}/`);
    await admin.rpc("delivery_purged", { p_delivery: d.id });
    n++;
  }
  await admin.rpc("purge_delivery_rows");
  return n;
}
