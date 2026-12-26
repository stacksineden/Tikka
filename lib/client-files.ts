// Sending finished photos and videos to a customer (Tikka Plus): the owner uploads them, sends one
// link in the business's own colours, and the customer downloads. Tikka only holds the files for a
// short time, says so on every screen, then deletes them. Pure rules (docs/FILE_DELIVERY.md); the rows
// are in lib/client-files-data.ts.

import { WAT } from "./format";

/** How long the customer has to download before the files are deleted. */
export const KEEP_DAYS = 14;
/** What one business can send in a month with Tikka Plus. */
export const MONTH_BYTES = 100_000_000_000;
/** The owner is asked to remind the customer from this many days before. */
export const REMIND_DAYS = 2;

const DAY = 86_400_000;
const HOUR = 3_600_000;

export type FileKind = "photo" | "video";
export interface ClientFile {
  id: string;
  name: string;
  kind: FileKind;
  bytes: number;
  url: string;
}
export interface Delivery {
  id: string;
  /** Customer's name and what it's for. */
  name: string;
  what: string;
  files: ClientFile[];
  sentAt: string;
  downloadedAt?: string;
  /** The owner deleted them early. */
  deletedAt?: string;
}
export type DeliveryState = "ready" | "ending" | "gone";

export function fileKind(type: string): FileKind | null {
  return type.startsWith("image/") ? "photo" : type.startsWith("video/") ? "video" : null;
}

/** The moment they're deleted: the end of the last day, West Africa Time, so the last day is a full one. */
export function deletesAt(sentAt: string): Date {
  const wat = new Date(sentAt).getTime() + HOUR;
  return new Date((Math.floor(wat / DAY) + KEEP_DAYS + 1) * DAY - HOUR);
}

/** The last day they can be downloaded, as "Friday 8 January". */
export function lastDay(sentAt: string): string {
  const d = new Date(deletesAt(sentAt).getTime() - 1);
  const part = (o: Intl.DateTimeFormatOptions) => d.toLocaleDateString("en-GB", { ...o, timeZone: WAT });
  return `${part({ weekday: "long" })} ${part({ day: "numeric", month: "long" })}`;
}

/** Whole days after today; 0 on the last day. */
export function daysLeft(sentAt: string, now: Date): number {
  return Math.max(0, Math.ceil((deletesAt(sentAt).getTime() - now.getTime()) / DAY) - 1);
}

export function deliveryState(d: Pick<Delivery, "sentAt" | "deletedAt">, now: Date): DeliveryState {
  if (d.deletedAt || now >= deletesAt(d.sentAt)) return "gone";
  return daysLeft(d.sentAt, now) <= REMIND_DAYS ? "ending" : "ready";
}

export function leftWords(days: number): string {
  return days === 0 ? "Today is the last day" : days === 1 ? "1 day left" : `${days} days left`;
}

export function fileSize(bytes: number): string {
  if (bytes >= 1e9) return `${(bytes / 1e9).toFixed(1).replace(/\.0$/, "")} GB`;
  if (bytes >= 1e6) return `${Math.round(bytes / 1e6)} MB`;
  return bytes ? `${Math.max(1, Math.round(bytes / 1e3))} KB` : "0 MB";
}

export const totalBytes = (files: Pick<ClientFile, "bytes">[]) => files.reduce((n, f) => n + f.bytes, 0);

/** "6 photos and 1 video" */
export function filesWord(files: Pick<ClientFile, "kind">[]): string {
  const videos = files.filter((f) => f.kind === "video").length;
  const photos = files.length - videos;
  const n = (x: number, w: string) => `${x} ${w}${x === 1 ? "" : "s"}`;
  return [photos && n(photos, "photo"), videos && n(videos, "video")].filter(Boolean).join(" and ") || "No files";
}

/** "photos", "video", "photos and videos": what to call them in a sentence. */
export function filesCalled(files: Pick<ClientFile, "kind">[]): string {
  const videos = files.filter((f) => f.kind === "video").length;
  const photos = files.length - videos;
  return [photos && (photos === 1 ? "photo" : "photos"), videos && (videos === 1 ? "video" : "videos")].filter(Boolean).join(" and ");
}

/** The files that still fit in this month, in the order they were picked, and how many didn't. */
export function fitting<T extends Pick<ClientFile, "bytes">>(files: T[], usedBytes: number): { fit: T[]; left: number } {
  let room = MONTH_BYTES - usedBytes;
  const fit = files.filter((f) => {
    if (f.bytes > room) return false;
    room -= f.bytes;
    return true;
  });
  return { fit, left: files.length - fit.length };
}

const first = (name: string) => name.trim().split(/\s+/)[0];
const are = (files: Pick<ClientFile, "kind">[]) => (files.length === 1 ? "is" : "are");
const them = (files: Pick<ClientFile, "kind">[]) => (files.length === 1 ? "it" : "them");

/** From the owner's own WhatsApp, with the link last. */
export function deliveryMessage(d: Delivery, business: string, link: string): string {
  return `Hi ${first(d.name)}, it's ${business}. Your ${filesCalled(d.files)} ${are(d.files)} ready! Please save ${them(d.files)} to your phone now. The link only works until ${lastDay(d.sentAt)}, then the files are deleted. ${link}`;
}

/** After changing the files on a link they already have: the same link and last day. */
export function changedMessage(d: Delivery, business: string, link: string): string {
  return `Hi ${first(d.name)}, it's ${business}. I've updated your link. Please open it again and save your ${filesCalled(d.files)} to your phone now. It only works until ${lastDay(d.sentAt)}, then the files are deleted. ${link}`;
}

export function endingMessage(d: Delivery, business: string, link: string): string {
  return `Hi ${first(d.name)}, it's ${business}. Have you saved your ${filesCalled(d.files)}? Please do it now. The link only works until ${lastDay(d.sentAt)}, and I don't want you to lose ${them(d.files)}. ${link}`;
}

/** To the owner's phone, 2 days before, when the customer hasn't saved them. First name only. */
export function endingAlert(a: { name: string; business: string; sentAt: string; now: Date }): { title: string; body: string } {
  const days = daysLeft(a.sentAt, a.now);
  return { title: `${first(a.name)} hasn't downloaded their files`, body: `${leftWords(days)}, then ${a.business}'s files for ${first(a.name)} are deleted. Tap to remind them.` };
}
