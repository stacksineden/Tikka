import { describe, expect, it } from "vitest";
import type { Booking } from "./bookings";
import { fullDaysAhead, inDaysText, isFullDayBooking, leftOn } from "./full-days";

const services = [
  { id: "b", name: "Bridal makeup", eventDay: true },
  { id: "h", name: "Studio hire (full day)", eventDay: true },
  { id: "s", name: "Soft glam" },
];

const booking = (over: Partial<Booking>): Booking => ({
  id: "x",
  service: "Bridal makeup",
  serviceId: "b",
  minutes: 600,
  startsAt: "2027-01-09T05:00:00Z",
  endsAt: "2027-01-09T15:00:00Z",
  firstName: "Ada",
  source: "page",
  status: "booked",
  code: "BK-1",
  moved: false,
  createdAt: "2026-12-01T10:00:00Z",
  priceKobo: 15_000_000,
  depositPaidKobo: 7_500_000,
  ...over,
});

const dayOf = (iso: string) => iso.slice(0, 10);

describe("isFullDayBooking", () => {
  it("finds the service by id, else by name", () => {
    expect(isFullDayBooking({ serviceId: "b", service: "Old name" }, services)).toBe(true);
    expect(isFullDayBooking({ service: "Studio hire (full day)" }, services)).toBe(true);
    expect(isFullDayBooking({ serviceId: "s", service: "Soft glam" }, services)).toBe(false);
  });
});

describe("leftOn", () => {
  it("takes off a deposit that counts, nothing when paid in full", () => {
    expect(leftOn({ priceKobo: 100, depositPaidKobo: 40 })).toBe(60);
    expect(leftOn({ priceKobo: 100, depositPaidKobo: 40, depositCounts: false })).toBe(100);
    expect(leftOn({ priceKobo: 100, depositPaidKobo: 40, paidInFull: true })).toBe(0);
  });
});

describe("fullDaysAhead", () => {
  it("gives the next full day from tomorrow and what's left to collect in the next 30 days", () => {
    const w = fullDaysAhead(
      [
        booking({ id: "far", startsAt: "2027-06-01T05:00:00Z" }),
        booking({ id: "next", startsAt: "2026-12-26T05:00:00Z" }),
        booking({ id: "studio", serviceId: "h", service: "Studio hire (full day)", startsAt: "2027-01-09T05:00:00Z", depositPaidKobo: 0 }),
        booking({ id: "today", startsAt: "2026-12-19T05:00:00Z" }),
        booking({ id: "glam", serviceId: "s", service: "Soft glam", startsAt: "2026-12-20T09:00:00Z" }),
        booking({ id: "gone", status: "cancelled", startsAt: "2026-12-21T05:00:00Z" }),
        booking({ id: "past", startsAt: "2026-12-10T05:00:00Z" }),
      ],
      services,
      "2026-12-19",
      dayOf,
    );
    expect(w.next?.id).toBe("next");
    expect(w.next?.inDays).toBe(7);
    expect(w.next?.leftKobo).toBe(7_500_000);
    expect(w.soonCount).toBe(2);
    expect(w.soonLeftKobo).toBe(7_500_000 + 15_000_000);
  });

  it("has nothing when no full day is booked, and nothing to collect without a price", () => {
    expect(fullDaysAhead([booking({ serviceId: "s", service: "Soft glam" })], services, "2026-12-19", dayOf).next).toBeNull();
    const w = fullDaysAhead([booking({ priceKobo: undefined })], services, "2026-12-19", dayOf);
    expect(w.next?.priceKobo).toBeNull();
    expect(w.soonLeftKobo).toBe(0);
  });
});

describe("inDaysText", () => {
  it("says it plainly", () => {
    expect(inDaysText(1)).toBe("tomorrow");
    expect(inDaysText(6)).toBe("in 6 days");
    expect(inDaysText(21)).toBe("in 3 weeks");
    expect(inDaysText(120)).toBe("in 4 months");
  });
});
