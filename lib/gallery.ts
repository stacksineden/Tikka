// The gallery (docs/FILE_DELIVERY.md): every client's photos and videos, kept while the plan lasts. Pure:
// folders (one per booking) put together per client, and the few words that say where each stands.

import { daysLeft, leftWords } from "./client-files";
import type { GalleryFolder } from "./client-files-data";
import { WAT } from "./format";

export interface GalleryClient {
  /** The folder their screen opens on: the newest. */
  id: string;
  name: string;
  phone?: string;
  count: number;
  bytes: number;
  cover?: string;
  state: string;
  /** Their newest visit whose files haven't been sent. */
  unsent?: string;
  /** Files they've saved from their link: the visit with the most, and how much all of them take. */
  saved?: { id: string; bytes: number };
}

const live = (f: Pick<GalleryFolder, "endsAt">, now: Date) => !!f.endsAt && now < new Date(f.endsAt);
const day = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: WAT });

/** "Not sent yet", "Sent · 9 days left", "Sent · they saved them", "Sent 12 Dec". */
export function folderState(f: Pick<GalleryFolder, "sentAt" | "endsAt" | "downloadedAt" | "count">, now: Date): string {
  if (!f.sentAt) return "Not sent yet";
  if (!live(f, now)) return `Sent ${day(f.sentAt)}`;
  return f.downloadedAt ? "Sent · they saved them" : `Sent · ${leftWords(daysLeft(f.sentAt, now)).toLowerCase()}`;
}

/** One row per client (by WhatsApp number), newest first; a working link says more than an old folder. */
export function galleryClients(folders: GalleryFolder[], names: Record<string, string>, now: Date): GalleryClient[] {
  const by = new Map<string, GalleryFolder[]>();
  for (const f of folders) {
    const key = f.phone ?? f.id;
    by.set(key, [...(by.get(key) ?? []), f]);
  }
  return [...by.values()].map((all) => {
    const newest = all[0];
    const tell = all.find((f) => live(f, now)) ?? newest;
    const saved = all.filter((f) => f.sentAt && f.downloadedAt).sort((a, b) => b.bytes - a.bytes);
    return {
      id: newest.id,
      name: (newest.phone && names[newest.phone]) || newest.name,
      phone: newest.phone,
      count: all.reduce((n, f) => n + f.count, 0),
      bytes: all.reduce((n, f) => n + f.bytes, 0),
      cover: all.find((f) => f.cover)?.cover,
      state: folderState(tell, now),
      unsent: all.find((f) => !f.sentAt)?.id,
      saved: saved.length ? { id: saved[0].id, bytes: saved.reduce((n, f) => n + f.bytes, 0) } : undefined,
    };
  });
}

export type GalleryView = "all" | "unsent" | "space";
/** Not sent yet, so nobody is forgotten; or what clients have saved, biggest first, to make room. */
export function galleryView(clients: GalleryClient[], view: GalleryView): GalleryClient[] {
  if (view === "unsent") return clients.filter((c) => c.unsent);
  if (view === "space") return clients.filter((c) => c.saved).sort((a, b) => b.saved!.bytes - a.saved!.bytes);
  return clients;
}

/* ------------------------------------------------------------ after the plan ends */

/** "Wednesday 27 January", from the day they're deleted (YYYY-MM-DD). */
export function deletedOn(endsOn: string): string {
  const d = new Date(`${endsOn}T12:00:00+01:00`);
  const part = (o: Intl.DateTimeFormatOptions) => d.toLocaleDateString("en-GB", { ...o, timeZone: WAT });
  return `${part({ weekday: "long" })} ${part({ day: "numeric", month: "long" })}`;
}
/** Whole days from today (WAT) to the day they're deleted. */
export function daysToDeletion(endsOn: string, now: Date): number {
  const today = Math.floor((now.getTime() + 3_600_000) / 86_400_000);
  return Math.max(0, Math.round(Date.parse(`${endsOn}T00:00:00Z`) / 86_400_000) - today);
}

/** The four warnings (days 0, 15, 23 and 29 after the plan ends), on the phone and by email. */
export function filesWarning(a: { endsOn: string; files: number; business: string }, now: Date): { title: string; body: string } {
  const n = daysToDeletion(a.endsOn, now);
  const title = n <= 1 ? "Your files will be deleted tomorrow" : n === 7 ? "One week left to keep your files" : `You have ${n} days to keep your files`;
  const files = a.files === 1 ? "1 file" : `${a.files} files`;
  return { title, body: `${a.business} has ${files} in the gallery and your plan has ended. Renew, or save them to your phone, before ${deletedOn(a.endsOn)}. After that they're gone for good.` };
}
