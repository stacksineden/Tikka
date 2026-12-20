// The next full day on Today (20 Dec 2026; replaces the wedding-first Today of 19 Dec). Everyone's
// Today is the same; when a business has a booking for a whole-day service coming (a wedding, an
// event, a full-day studio hire), one small card under Your day shows the next one and what's still
// to collect. Worded from the booking's own service, never "wedding". Pure; worked out each time.
import type { Booking } from "./bookings";
import type { ServiceItem } from "./types";

type Svc = Pick<ServiceItem, "id" | "name" | "eventDay">;

/** A booking for a whole-day service: by its service id, else by its name (older bookings). */
export function isFullDayBooking(b: Pick<Booking, "serviceId" | "service">, services: Svc[]): boolean {
  const svc = (b.serviceId && services.find((s) => s.id === b.serviceId)) || services.find((s) => s.name === b.service);
  return !!svc?.eventDay;
}

/** What's left to pay on a booking: the price less any deposit that counts towards it. */
export function leftOn(b: Pick<Booking, "priceKobo" | "depositPaidKobo" | "depositCounts" | "paidInFull">): number {
  if (b.paidInFull) return 0;
  const price = b.priceKobo ?? 0;
  const deposit = b.depositCounts === false ? 0 : (b.depositPaidKobo ?? 0);
  return Math.max(0, price - deposit);
}

export interface FullDay {
  id: string;
  startsAt: string;
  name: string;
  phone?: string;
  service: string;
  detail?: string;
  homeArea?: string;
  priceKobo: number | null;
  paidKobo: number;
  leftKobo: number;
  /** Whole days from today (WAT): 1 tomorrow. */
  inDays: number;
}

export interface FullDaysAhead {
  next: FullDay | null;
  /** Booked full days in the next 30 days, the next one included. */
  soonCount: number;
  /** Still to collect on those. */
  soonLeftKobo: number;
}

const DAY = 86_400_000;
/** Days between two WAT day keys ("2026-12-19"). */
const daysBetween = (from: string, to: string) => Math.round((Date.parse(to + "T00:00:00Z") - Date.parse(from + "T00:00:00Z")) / DAY);

/**
 * Booked full days from tomorrow on (today's are already in Your day; not cancelled, missed or still
 * being paid for). `dayOf` gives a booking's WAT day key; `today` is today's.
 */
export function fullDaysAhead(bookings: Booking[], services: Svc[], today: string, dayOf: (iso: string) => string): FullDaysAhead {
  const ahead = bookings
    .filter((b) => (b.status === "booked" || b.status === "arrived") && isFullDayBooking(b, services) && dayOf(b.startsAt) > today)
    .sort((a, b) => a.startsAt.localeCompare(b.startsAt))
    .map((b): FullDay => {
      const price = b.priceKobo && b.priceKobo > 0 ? b.priceKobo : null;
      return {
        id: b.id,
        startsAt: b.startsAt,
        name: b.firstName,
        phone: b.phone,
        service: b.service,
        detail: b.detail,
        homeArea: b.homeArea,
        priceKobo: price,
        paidKobo: b.depositPaidKobo ?? 0,
        leftKobo: price == null ? 0 : leftOn(b),
        inDays: daysBetween(today, dayOf(b.startsAt)),
      };
    });
  const soon = ahead.filter((w) => w.inDays < 30);
  return { next: ahead[0] ?? null, soonCount: soon.length, soonLeftKobo: soon.reduce((n, w) => n + w.leftKobo, 0) };
}

/** "today", "tomorrow", "in 5 days", "in 3 weeks", "in 2 months". */
export function inDaysText(n: number): string {
  if (n <= 0) return "today";
  if (n === 1) return "tomorrow";
  if (n < 14) return `in ${n} days`;
  if (n < 60) return `in ${Math.round(n / 7)} weeks`;
  return `in ${Math.round(n / 30)} months`;
}
