// "Bring them back" (docs/PLAN_DEC_2026.md, Step 9): the message the owner sends from their own
// WhatsApp, one per list. Plain, warm, business first (no Tikka explanation). The owner can change
// it in WhatsApp before sending.

import type { Client } from "./clients";

export type BringBackList = "away" | "birthday" | "never";

export const BRING_BACK_DAYS = 60;

export const BRING_BACK_LISTS: { id: BringBackList; title: string; why: string; empty: string }[] = [
  { id: "away", title: "Haven't been back", why: `Came in before, but not in the last ${BRING_BACK_DAYS} days.`, empty: `Nobody yet: everyone has been in within ${BRING_BACK_DAYS} days or is booked.` },
  { id: "birthday", title: "Birthdays this month", why: "Add birthdays on a customer's page and they show here.", empty: "No birthdays saved for this month." },
  { id: "never", title: "Claimed but never came", why: "Got a Tikka from your drop but haven't come in yet.", empty: "Nobody: everyone who claimed has come in or booked." },
];

const first = (name: string) => name.trim().split(/\s+/)[0] || "there";

export function bringBackMessage(list: BringBackList, c: Pick<Client, "name">, businessName: string, link?: string): string {
  const name = first(c.name);
  const book = link ? ` Or pick a time here: ${link}` : "";
  if (list === "birthday") return `Hi ${name}! It's ${businessName}. Happy birthday month 🎉 Come and treat yourself, we'd love to have you. Shall I book you in?${book}`;
  if (list === "never") return `Hi ${name}, it's ${businessName}. You still have our offer waiting for you, and I don't want you to miss it. When can you come in?${book}`;
  return `Hi ${name}, it's ${businessName}. It's been a while, how are you? We'd love to see you again. Shall I book you in?${book}`;
}
