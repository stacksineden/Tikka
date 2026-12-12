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
  const hi = `Hi ${first(c.name)}, it's ${businessName}.`;
  const book = link ? ` Book a time here: ${link}` : "";
  if (list === "birthday") return `${hi} Happy birthday this month! Come and treat yourself, we'd love to see you.${book}`;
  if (list === "never") return `${hi} Your reward from us is still waiting. Come in and use it before it runs out.${book}`;
  return `${hi} We miss you! It's been a while, come and see us soon.${book}`;
}
