// "Before you come" (28 Dec 2026): what a client should do before a service, on their booking pass. Only
// ever the owner's own words: Tikka suggests nothing (founder, 28 Dec 2026). An owner writes a note once
// and picks the services it's for. The lateness line is the owner's own booking rule, never asked for
// twice. Pure.

import { splitTips } from "./aftercare";

export const BEFORE_MAX = 400;

export const beforeKey = (service: string) => service.trim().toLowerCase();

export interface BeforeNote {
  notes: string;
  services: string[];
}

/** The owner's notes with the services each is for, and the services without one. */
export function beforeNotes(services: { name: string }[], own: Record<string, string>): { notes: BeforeNote[]; without: string[] } {
  const notes = new Map<string, string[]>();
  const without: string[] = [];
  const seen = new Set<string>();
  for (const { name } of services) {
    const key = beforeKey(name);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    const text = own[key]?.trim();
    if (text) notes.set(text, [...(notes.get(text) ?? []), name.trim()]);
    else without.push(name.trim());
  }
  return { notes: [...notes].map(([text, list]) => ({ notes: text, services: list })), without };
}

/** What the pass shows: the note's lines, then the owner's own rule about coming late (not when they go to the client). */
export function beforeLines(notes: string | null, rules: string[], home: boolean): { lines: string[]; late: string | null } {
  return { lines: notes ? splitTips(notes) : [], late: home ? null : (rules.find((r) => /\blate\b/i.test(r)) ?? null) };
}
