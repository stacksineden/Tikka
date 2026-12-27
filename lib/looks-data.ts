import "server-only";

// A picture of the look a client wants, added while booking (27 Dec 2026;
// supabase/migrations/20261231990000_booking_looks.sql). Real ones are in private storage (R2); the demo's
// are in memory. A booking never depends on its picture: if anything here fails, they're still booked.

import { randomBytes } from "node:crypto";
import { demoBookingByToken } from "./bookings-data";
import { isDbId } from "./data";
import { deleteFile, fileUrl, putUrl, r2Configured } from "./r2";
import { adminClient } from "./supabase/admin";
import { createClient } from "./supabase/server";

interface DemoLooks {
  staged: Map<string, Buffer>;
  /** By booking id. */
  on: Map<string, Buffer>;
}
const demo: DemoLooks = ((globalThis as { __tikkaLooks?: DemoLooks }).__tikkaLooks ??= { staged: new Map(), on: new Map() });

export const isLookKey = (v: unknown): v is string => typeof v === "string" && /^looks\/[0-9a-f]{32}\.webp$/.test(v);

/** Keeps a picture sent while booking, under a key only its sender has. Deleted in a day unless a booking takes it. */
export async function stageLook(businessId: string, photo: Buffer): Promise<string | null> {
  const key = `looks/${randomBytes(16).toString("hex")}.webp`;
  if (!isDbId(businessId)) {
    if (demo.staged.size > 50) demo.staged.clear();
    demo.staged.set(key, photo);
    return key;
  }
  if (!r2Configured()) return null;
  const { error } = await adminClient().rpc("stage_look", { p_key: key });
  if (error) return null;
  const put = await fetch(putUrl(key), { method: "PUT", body: new Uint8Array(photo), headers: { "content-type": "image/webp" } });
  return put.ok ? key : null;
}

/** Puts it on the booking just made (its pass link). Never throws. */
export async function attachLook(token: string, key: string): Promise<void> {
  try {
    const d = demoBookingByToken(token);
    if (!d) return void (await adminClient().rpc("attach_look", { p_token: token, p_key: key }));
    const photo = demo.staged.get(key);
    if (photo) demo.on.set(d.booking.id, photo);
  } catch {
    // They're booked either way.
  }
}

/** The bookings that have a picture, for the signed-in team (staff: only the bookings they can see). */
export async function getLooks(businessId: string): Promise<string[]> {
  if (!isDbId(businessId)) return [...demo.on.keys()];
  try {
    const sb = await createClient();
    const { data } = await sb.rpc("booking_looks_for", { p_business: businessId });
    return Array.isArray(data) ? data.map(String) : [];
  } catch {
    return [];
  }
}

/** A booking's picture, for the signed-in team. */
export async function openLook(businessId: string, bookingId: string): Promise<{ url: string } | { bytes: Buffer } | null> {
  if (!isDbId(businessId)) {
    const bytes = demo.on.get(bookingId);
    return bytes ? { bytes } : null;
  }
  if (!isDbId(bookingId) || !r2Configured()) return null;
  const sb = await createClient();
  const { data, error } = await sb.rpc("booking_look", { p_booking: bookingId });
  return error || !isLookKey(data) ? null : { url: fileUrl(data, { mime: "image/webp", seconds: 600 }) };
}

/** The daily job: pictures no booking took, and those of bookings gone, cancelled or over 60 days ago. */
export async function deleteOldLooks(): Promise<number> {
  if (!r2Configured()) return 0;
  const { data, error } = await adminClient().rpc("looks_to_delete", { p_limit: 200 });
  if (error) throw new Error(`looks_to_delete: ${error.message}`);
  const keys = ((data ?? []) as string[]).filter(isLookKey);
  for (let i = 0; i < keys.length; i += 10) await Promise.all(keys.slice(i, i + 10).map(deleteFile));
  if (keys.length) await adminClient().rpc("looks_deleted", { p_keys: keys });
  return keys.length;
}
