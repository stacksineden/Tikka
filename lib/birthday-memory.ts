// A birthday message with a photo of a look they had here (28 Dec 2026): "Remember this look?". It goes
// with the usual birthday reminder (lib/birthdays.ts) when the client has photos in the gallery. Tikka
// can't tell what a photo was for, so the words never say it was their birthday look unless the owner
// says so. The owner picks the photo, can change the words, and sends it from their own WhatsApp. Pure.

import { birthdayMessage } from "./birthdays";

export interface Look {
  /** The photo in the gallery. */
  id: string;
  /** The visit it's from. */
  at: string;
  service: string;
}

export interface Memory {
  /** Photos to pick from, newest visit first. */
  looks: Look[];
  /** The one shown first. */
  pick: string;
  /** Photos from around their last birthday: the owner can say it was their birthday look. */
  near: string[];
  /** "Remember this look? …" */
  message: string;
  /** "Remember your last birthday look? …", once the owner says it was. */
  birthdayMessage: string;
}

/** A photo from the last few weeks isn't a memory yet. */
export const MEMORY_DAYS = 30;
/** Around their last birthday: this many days before, and after. */
const BEFORE = 14;
const AFTER = 7;
const DAY = 86_400_000;

/**
 * The photo to start with: one from around their last birthday, else the one the owner uses as their
 * picture, else the latest. Null when there's nothing old enough to remember.
 */
export function birthdayMemory(looks: Look[], photo: string | undefined, m: Parameters<typeof birthdayMessage>[0], now: Date): Memory | null {
  const old = looks.filter((l) => now.getTime() - Date.parse(l.at) >= MEMORY_DAYS * DAY);
  if (!old.length) return null;
  const last = Date.parse(`${Number(m.day.slice(0, 4)) - 1}${m.day.slice(4)}T12:00:00+01:00`);
  const near = old.filter((l) => Date.parse(l.at) >= last - BEFORE * DAY && Date.parse(l.at) <= last + AFTER * DAY).map((l) => l.id);
  return {
    looks: old,
    near,
    pick: near[0] ?? old.find((l) => l.id === photo)?.id ?? old[0].id,
    message: birthdayMessage({ ...m, remember: "Remember this look? 😍" }),
    birthdayMessage: birthdayMessage({ ...m, remember: "Remember your last birthday look? 😍" }),
  };
}
