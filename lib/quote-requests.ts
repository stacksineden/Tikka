// Get a quote (19 Dec 2026): a bride asks from the business page, the request lands in the owner's
// Quotes, and Send a quote opens the quote form filled in from it. Pure rules here; data in
// lib/quote-requests-data.ts, the database in supabase/migrations/20261231600000_quote_requests.sql.

import { shortDate } from "./format";
import type { ServiceItem } from "./types";

export interface QuoteRequest {
  id: string;
  service: string;
  firstName: string;
  /** Owners only (rule 4). */
  phone: string;
  /** "2027-02-14"; none when she isn't sure yet. */
  day?: string;
  place?: string;
  people?: number;
  note?: string;
  createdAt: string;
}

export interface QuoteRequestInput {
  service: string;
  firstName: string;
  phone: string;
  day?: string;
  place?: string;
  people?: number;
  note?: string;
}

export type QuoteRequestProblem = "bad_name" | "bad_phone" | "bad_day" | "bad_people" | "too_many" | "not_found";

export const QUOTE_REQUEST_PROBLEM_TEXT: Record<QuoteRequestProblem | "error" | "slow_down", string> = {
  bad_name: "Add your name.",
  bad_phone: "Add your WhatsApp number, like 0803 123 4567, or with + and the country code, like +44.",
  bad_day: "Pick a day from today on, or tick Not sure yet.",
  bad_people: "How many people? 1 to 50.",
  too_many: "You've already asked for 3 quotes here. They'll message you on WhatsApp.",
  not_found: "This service can't take quote requests right now. Message them on WhatsApp.",
  error: "That didn't go through. Try again.",
  slow_down: "Too many tries. Wait a little, then try again.",
};

export const REQUEST_LIMITS = { name: 30, place: 120, note: 300, people: 50 } as const;

/** WAT today, "2026-12-19". */
export function watToday(now: Date): string {
  return new Date(now.getTime() + 3_600_000).toISOString().slice(0, 10);
}

/** The browser's check before sending; the server checks again. */
export function requestProblem(r: QuoteRequestInput, now: Date): QuoteRequestProblem | null {
  const name = r.firstName.trim();
  if (name.length < 2 || name.length > REQUEST_LIMITS.name) return "bad_name";
  if (r.phone.replace(/\D/g, "").length < 10) return "bad_phone";
  if (r.day) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(r.day) || Number.isNaN(Date.parse(`${r.day}T00:00:00Z`))) return "bad_day";
    if (r.day < watToday(now)) return "bad_day";
    const far = new Date(Date.parse(`${watToday(now)}T00:00:00Z`) + 730 * 86_400_000).toISOString().slice(0, 10);
    if (r.day > far) return "bad_day";
  }
  if (r.people !== undefined && (!Number.isInteger(r.people) || r.people < 1 || r.people > REQUEST_LIMITS.people)) return "bad_people";
  return null;
}

/** "Sat 14 Feb · Ikoyi · 4 people", or "Day not sure yet · …". */
export function requestLine(r: Pick<QuoteRequest, "day" | "place" | "people">): string {
  const day = r.day ? shortDate(`${r.day}T12:00:00+01:00`) : "Day not sure yet";
  return [day, r.place, r.people ? `${r.people} ${r.people === 1 ? "person" : "people"}` : ""].filter(Boolean).join(" · ");
}

/** The web push: "Ada wants a quote" / "Bridal makeup, Sat 14 Feb. Send her a price from Quotes." */
export function requestAlertText(a: { businessName: string; firstName: string; service: string; day?: string | null }): { title: string; body: string } {
  const when = a.day ? `, ${shortDate(`${a.day}T12:00:00+01:00`)}` : "";
  return { title: `${a.firstName} wants a quote`, body: `${a.service}${when}. Send a price from Quotes.` };
}

export const QUOTE_REQUEST_URL = "/app/quotes";

/** "Hi Ada, it's Glow Studio. Thanks for asking about Bridal makeup. …": when the owner wants to ask more first. */
export function requestReplyMessage(businessName: string, r: Pick<QuoteRequest, "firstName" | "service" | "day">): string {
  const when = r.day ? ` on ${shortDate(`${r.day}T12:00:00+01:00`)}` : "";
  return `Hi ${r.firstName}, it's ${businessName}. Thanks for asking about ${r.service}${when}. I'll send your price soon. Is there anything else I should know?`;
}

/** The quote form, filled in from a request: who, what, the day (the whole day), where and her note. */
export function requestPrefill(r: QuoteRequest): {
  firstName: string;
  phone: string;
  title: string;
  date: string;
  place: string;
  note: string;
} {
  const people = r.people && r.people > 1 ? ` for ${r.people} people` : "";
  return {
    firstName: r.firstName,
    phone: r.phone,
    title: `${r.service}${people}`.slice(0, 60),
    date: r.day ?? "",
    place: r.place ?? "",
    note: "",
  };
}

/**
 * The quote's first lines from the service she asked about, when it has prices: per person, the
 * first option once and the next for everyone else ("Each bridesmaid × 3"); one price, that price.
 * The owner changes them before sending. Nothing when the service has no price.
 */
export function requestLines(s: Pick<ServiceItem, "name" | "price" | "priceKind" | "options" | "perPerson"> | undefined, people?: number): { label: string; kobo: number }[] {
  if (!s) return [];
  const opts = (s.options ?? []).filter((o) => o.price > 0);
  if (s.perPerson && opts.length > 1) {
    const extra = Math.max(0, (people ?? 1) - 1);
    const lines = [{ label: `${s.name}: ${opts[0].label}`, kobo: opts[0].price * 100 }];
    if (extra > 0) lines.push({ label: `${opts[1].label} × ${extra}`, kobo: opts[1].price * 100 * extra });
    return lines.map((l) => ({ ...l, label: l.label.slice(0, 60) }));
  }
  if (!opts.length && s.priceKind !== "ask" && s.price && s.price > 0) return [{ label: s.name.slice(0, 60), kobo: s.price * 100 }];
  return [];
}

/** "Bridal makeup · Sat 14 Feb · Ikoyi · 4 people" for the request box on the quote form. */
export function requestSummary(r: QuoteRequest): string {
  return `${r.service} · ${requestLine(r)}`;
}

