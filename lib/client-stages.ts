// Customers in stages (9 Dec 2026). Every customer in the client book sits in one stage, worked out
// from their bookings, sales and Tikkas each time (nothing stored, nobody drags anyone), and each
// stage has one next thing to do. When someone fits more than one, the most pressing wins, in the
// order of STAGES: money first, then who's coming, then who hasn't come yet. Pure, so the list, the
// board, the customer's page and the tests agree.

import { passMessage, reviewAskMessage, watParts } from "./bookings";
import { bringBackMessage, BRING_BACK_DAYS } from "./bring-back";
import { relativeDay, tikkaUseBy, type Client } from "./clients";
import { reminderText } from "./ledger";

export type ClientStage = "owes" | "coming" | "new" | "came" | "regular" | "away";

export const STAGES: { id: ClientStage; title: string; todo: string; empty: string }[] = [
  { id: "owes", title: "Owes you", todo: "Remind them, or take it when they come.", empty: "Nobody owes you." },
  { id: "coming", title: "Coming up", todo: "Send their booking pass so they don't forget.", empty: "Nobody booked yet." },
  { id: "new", title: "New", todo: "They haven't come in yet. Book them in.", empty: "Everyone new has come in or booked." },
  { id: "came", title: "Came in", todo: "Ask for a review, then book their next visit.", empty: `Nobody came in the last ${BRING_BACK_DAYS} days.` },
  { id: "regular", title: "Regulars", todo: "Your best customers. Keep them coming.", empty: "Customers with 3 or more visits show here." },
  { id: "away", title: "Not back", todo: `No visit in ${BRING_BACK_DAYS} days. Send them a message.`, empty: `Everyone has been in within ${BRING_BACK_DAYS} days or is booked.` },
];

/** Visits that make a regular (while they still come). */
export const REGULAR_VISITS = 3;
/** How long after a booked visit "Ask for a review" is the next thing (the pass takes a review for 30 days). */
export const REVIEW_ASK_DAYS = 14;

const DAY_MS = 86_400_000;
const naira = (kobo: number) => "₦" + Math.round(kobo / 100).toLocaleString("en-NG");
const plural = (n: number, one: string) => `${n} ${n === 1 ? one : `${one}s`}`;
const first = (name: string) => name.trim().split(/\s+/)[0] || "there";

export function clientStage(c: Client, now: Date): ClientStage {
  if (c.owedKobo > 0) return "owes";
  if (c.next) return "coming";
  if (!c.lastVisit) return "new";
  if (now.getTime() - new Date(c.lastVisit).getTime() > BRING_BACK_DAYS * DAY_MS) return "away";
  return c.visits >= REGULAR_VISITS ? "regular" : "came";
}

/** Why they're in their stage, in a few words: "Owes ₦6,000 for Knotless braids". */
export function stageWhy(c: Client, stage: ClientStage, now: Date): string {
  switch (stage) {
    case "owes": {
      const h = c.history.find((x) => x.owedKobo > 0);
      return `Owes ${naira(c.owedKobo)}${h ? ` for ${h.title}` : ""}`;
    }
    case "coming":
      return `${c.next!.service} · ${relativeDay(c.next!.at, now)}`;
    case "new": {
      if (c.openTikka) return `Tikka: ${c.openTikka.reward}${c.openTikka.expiresAt ? ` · ${tikkaUseBy(c.openTikka.expiresAt, now).text}` : ""}`;
      const latest = c.history[0];
      if (!latest) return "No visit yet";
      if (latest.status === "no_show") return `Didn't come to their booking ${relativeDay(latest.at, now)}`;
      if (latest.status === "cancelled") return `Cancelled their booking ${relativeDay(latest.at, now)}`;
      if (latest.kind === "tikka") return `Claimed a Tikka ${relativeDay(latest.at, now)}, never came`;
      return "No visit yet";
    }
    case "came":
      return `Came ${relativeDay(c.lastVisit!, now)} · ${plural(c.visits, "visit")}`;
    case "regular":
      return `${plural(c.visits, "visit")} · last came ${relativeDay(c.lastVisit!, now)}`;
    case "away":
      return `Last came ${relativeDay(c.lastVisit!, now)} · ${plural(c.visits, "visit")}`;
  }
}

export type StageAction = { kind: "whatsapp"; label: string; text: string } | { kind: "link"; label: string; href: string };

const bookHref = (c: Client) => `/app/bookings?for=${encodeURIComponent(c.key)}`;

/**
 * The one next thing for this customer, on their row and on their page. A WhatsApp message goes from
 * the owner's own phone (the owner can change it before sending); a link opens the right screen.
 * Null when there's nothing to tap (no number to message).
 */
export function stageAction(c: Client, stage: ClientStage, ctx: { business: string; link?: string }, now: Date): StageAction | null {
  const name = first(c.name);
  const wa = (label: string, text: string): StageAction | null => (c.phone ? { kind: "whatsapp", label, text } : null);
  const book = (label: string): StageAction | null => (c.phone ? { kind: "link", label, href: bookHref(c) } : null);
  switch (stage) {
    case "owes":
      return wa("Remind", reminderText("balance", { first: name, business: ctx.business, dueKobo: c.owedKobo }));
    case "coming": {
      const n = c.next!;
      if (n.passToken && c.phone) return { kind: "whatsapp", label: "Send pass", text: passMessage(ctx.business, { firstName: name, service: n.service, startsAt: n.at }, n.passToken) };
      return { kind: "link", label: "See it", href: `/app/bookings#day-${watParts(n.at).day}` };
    }
    case "new":
      if (c.openTikka && !c.openTikka.booked) return book("Book them in");
      if (c.history.some((h) => h.kind === "tikka")) {
        const book = ctx.link ? ` Or pick a time here: ${ctx.link}` : "";
        return wa("Message", `Hi ${name}! It's ${ctx.business}. We'd love to see you. When would you like to come in?${book}`);
      }
      return book("Book them in");
    case "came": {
      // Their last visit was a booking with a pass, not long ago: the pass takes their review.
      const v = c.history.find((h) => h.kind === "booking" && h.status === "came" && new Date(h.at).getTime() <= now.getTime());
      if (v?.passToken && c.lastVisit === v.at && now.getTime() - new Date(v.at).getTime() <= REVIEW_ASK_DAYS * DAY_MS)
        return wa("Ask for a review", reviewAskMessage(ctx.business, { firstName: name, service: v.title }, v.passToken));
      return book("Book again");
    }
    case "regular":
      return book("Book again");
    case "away":
      return wa("Message", bringBackMessage("away", c, ctx.business, ctx.link));
  }
}

/** Each stage's people, most pressing first: biggest balance, soonest booking, newest, latest visit, most visits. */
export function byStage(clients: Client[], now: Date): Record<ClientStage, Client[]> {
  const out: Record<ClientStage, Client[]> = { owes: [], coming: [], new: [], came: [], regular: [], away: [] };
  for (const c of clients) out[clientStage(c, now)].push(c);
  const latest = (c: Client) => c.history[0]?.at ?? "";
  out.owes.sort((a, b) => b.owedKobo - a.owedKobo);
  out.coming.sort((a, b) => a.next!.at.localeCompare(b.next!.at));
  out.new.sort((a, b) => Number(!!b.openTikka) - Number(!!a.openTikka) || latest(b).localeCompare(latest(a)));
  out.came.sort((a, b) => (b.lastVisit ?? "").localeCompare(a.lastVisit ?? ""));
  out.regular.sort((a, b) => b.visits - a.visits || b.spentKobo - a.spentKobo);
  out.away.sort((a, b) => b.visits - a.visits || b.spentKobo - a.spentKobo);
  return out;
}
