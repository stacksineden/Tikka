// Team pay (docs/TEAM_PAY.md): what each person has earned from finished jobs and hasn't been paid yet.
// Pure; the database only keeps how they're paid and which jobs were paid (20261231830000_team_pay.sql).

import { bookingBill } from "./bill";
import { dayLabel, type Booking } from "./bookings";
import { naira } from "./format";
import type { Sale } from "./ledger";

export type PayRule = { kind: "share"; percent: number } | { kind: "job"; kobo: number };

export interface PayPerson {
  id: string;
  name: string;
  userId?: string;
  /** Off the owner's list: shows only until they're paid for what they finished. */
  removed?: boolean;
  pay?: PayRule;
}

export interface Payout {
  id: string;
  personId: string;
  name: string;
  at: string;
  kobo: number;
  jobs: number;
  /** Counted as spending on Money. */
  spent: boolean;
}

export interface TeamPayBook {
  people: PayPerson[];
  paidJobs: string[];
  payouts: Payout[];
}

export interface Job {
  bookingId: string;
  at: string;
  customer: string;
  service: string;
  /** What the job brought in; null while it waits. */
  worthKobo: number | null;
  /** Why it isn't counted yet. */
  waiting?: string;
}

export interface PersonPay {
  person: PayPerson;
  ready: (Job & { worthKobo: number; earnKobo: number })[];
  waiting: Job[];
  /** What the finished jobs brought in, and what the person gets for them. */
  worthKobo: number;
  dueKobo: number;
}

/** How far back it looks, like the ledger. */
export const TEAM_PAY_DAYS = 365;

/** "40% of each job", "₦5,000 for each job". */
export function payRuleText(r: PayRule): string {
  return r.kind === "share" ? `${r.percent}% of each job` : `${naira(r.kobo / 100)} for each job`;
}

/** What someone gets for a job, to the naira. */
export function earnFor(r: PayRule, worthKobo: number): number {
  return r.kind === "job" ? r.kobo : Math.round((worthKobo * r.percent) / 10_000) * 100;
}

type SoldForJob = { id: string; priceKobo: number; visits: number };

/** A booking as someone's job: what it brought in, or why it waits. Null when they didn't come in. */
export function jobOf(b: Booking, sale: Sale | undefined, sold: SoldForJob[]): Job | null {
  if (b.status !== "arrived") return null;
  const base = { bookingId: b.id, at: b.startsAt, customer: b.firstName, service: b.service };
  if (!sale) return { ...base, worthKobo: null, waiting: "Not closed on Today yet" };
  const bill = bookingBill(b, sale);
  if (bill.leftKobo > 0) return { ...base, worthKobo: null, waiting: `${b.firstName} still owes ${naira(bill.leftKobo / 100)}` };
  // A package visit brings in its part of the package's price, and any extras paid on the day.
  const p = sale.packageUse ? sold.find((x) => x.id === sale.packageUse) : undefined;
  return { ...base, worthKobo: (bill.totalKobo ?? 0) + (p ? Math.round(p.priceKobo / p.visits / 100) * 100 : 0) };
}

/** Everyone who does the work (never the owner), with what they're owed. Biggest first. */
export function teamPay(book: TeamPayBook, bookings: Booking[], sales: Sale[], sold: SoldForJob[], ownerUserId: string): PersonPay[] {
  const saleFor = new Map(sales.filter((s) => s.bookingId).map((s) => [s.bookingId!, s]));
  const paid = new Set(book.paidJobs);
  return book.people
    .filter((p) => p.userId !== ownerUserId)
    .map((person) => {
      const jobs = bookings
        .filter((b) => b.personId === person.id && !paid.has(b.id))
        .sort((a, b) => a.startsAt.localeCompare(b.startsAt))
        .flatMap((b) => jobOf(b, saleFor.get(b.id), sold) ?? []);
      const ready = jobs.flatMap((j) => (j.worthKobo === null ? [] : [{ ...j, worthKobo: j.worthKobo, earnKobo: person.pay ? earnFor(person.pay, j.worthKobo) : 0 }]));
      return {
        person,
        ready,
        waiting: jobs.filter((j) => j.worthKobo === null),
        worthKobo: ready.reduce((n, j) => n + j.worthKobo, 0),
        dueKobo: ready.reduce((n, j) => n + j.earnKobo, 0),
      };
    })
    .filter((x) => !x.person.removed || x.ready.length + x.waiting.length > 0)
    .sort((a, b) => b.dueKobo - a.dueKobo);
}

/** The breakdown the owner sends from their own WhatsApp: the jobs, never a customer's name. */
export function payMessage(name: string, business: string, jobs: { at: string; service: string; earnKobo: number }[], paidKobo: number): string {
  const lines = jobs.slice(0, 25).map((j) => `${dayLabel(j.at)}: ${j.service}, ${naira(j.earnKobo / 100)}`);
  if (jobs.length > 25) lines.push(`and ${jobs.length - 25} more`);
  const total = jobs.reduce((n, j) => n + j.earnKobo, 0);
  return [`Hi ${name}, your pay from ${business}: ${naira(paidKobo / 100)} for ${jobs.length} ${jobs.length === 1 ? "job" : "jobs"}.`, "", ...lines, ...(total !== paidKobo ? ["", `Your jobs come to ${naira(total / 100)}. You're getting ${naira(paidKobo / 100)}.`] : [])].join("\n");
}
