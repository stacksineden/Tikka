// Today for wedding businesses (19 Dec 2026): a bridal makeup artist or a wedding photographer
// isn't busy every day; what matters is the next wedding and the money still to come before it.
// Pure; worked out from the business's services and its bookings each time.
import type { Booking } from "./bookings";
import type { ServiceItem } from "./types";

type Svc = Pick<ServiceItem, "id" | "name" | "eventDay">;

/** Most of what they offer is booked as a whole day (weddings, events): Today leads with the next wedding. */
export function weddingFocused(services: Svc[]): boolean {
  const events = services.filter((s) => s.eventDay).length;
  return events > 0 && events * 2 >= services.length;
}

/** A booking for a whole-day service: by its service id, else by its name (older bookings). */
export function isEventBooking(b: Pick<Booking, "serviceId" | "service">, services: Svc[]): boolean {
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

export interface WeddingAhead {
  id: string;
  startsAt: string;
  name: string;
  phone?: string;
  service: string;
  detail?: string;
  homeArea?: string;
  viewToken?: string;
  priceKobo: number | null;
  paidKobo: number;
  leftKobo: number;
  /** Whole days from today (WAT): 0 today, 1 tomorrow. */
  inDays: number;
}

export interface WeddingsAhead {
  next: WeddingAhead | null;
  /** Booked weddings and events in the next 30 days, the next one included. */
  soonCount: number;
  /** Still to collect on those. */
  soonLeftKobo: number;
  /** Booked from today on, however far ahead. */
  allCount: number;
}

const DAY = 86_400_000;
/** Days between two WAT day keys ("2026-12-19"). */
const daysBetween = (from: string, to: string) => Math.round((Date.parse(to + "T00:00:00Z") - Date.parse(from + "T00:00:00Z")) / DAY);

/**
 * Booked weddings and events from today on (not cancelled, missed or still being paid for).
 * `dayOf` gives a booking's WAT day key; `today` is today's.
 */
export function weddingsAhead(bookings: Booking[], services: Svc[], today: string, dayOf: (iso: string) => string): WeddingsAhead {
  const ahead = bookings
    .filter((b) => (b.status === "booked" || b.status === "arrived") && isEventBooking(b, services) && dayOf(b.startsAt) >= today)
    .sort((a, b) => a.startsAt.localeCompare(b.startsAt))
    .map((b): WeddingAhead => {
      const price = b.priceKobo && b.priceKobo > 0 ? b.priceKobo : null;
      const left = price == null ? 0 : leftOn(b);
      return {
        id: b.id,
        startsAt: b.startsAt,
        name: b.firstName,
        phone: b.phone,
        service: b.service,
        detail: b.detail,
        homeArea: b.homeArea,
        viewToken: b.viewToken,
        priceKobo: price,
        paidKobo: b.depositPaidKobo ?? 0,
        leftKobo: left,
        inDays: daysBetween(today, dayOf(b.startsAt)),
      };
    });
  const soon = ahead.filter((w) => w.inDays < 30);
  return {
    next: ahead[0] ?? null,
    soonCount: soon.length,
    soonLeftKobo: soon.reduce((n, w) => n + w.leftKobo, 0),
    allCount: ahead.length,
  };
}

/** "Today", "Tomorrow", "In 5 days", "In 3 weeks", "In 2 months". */
export function inDaysText(n: number): string {
  if (n <= 0) return "Today";
  if (n === 1) return "Tomorrow";
  if (n < 14) return `In ${n} days`;
  if (n < 60) return `In ${Math.round(n / 7)} weeks`;
  return `In ${Math.round(n / 30)} months`;
}
