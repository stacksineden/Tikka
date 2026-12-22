import { describe, expect, it } from "vitest";
import type { Client, ClientVisit } from "./clients";
import type { Review } from "./types";
import { reviewYear, yearCardSeason, yearReview } from "./year";

const NOW = new Date("2026-12-22T12:00:00Z");

function visit(at: string, over: Partial<ClientVisit> = {}): ClientVisit {
  return { at, kind: "booking", title: "Soft glam", paidKobo: 1_000_000, owedKobo: 0, status: "came", methods: ["cash"], ...over };
}

function client(key: string, history: ClientVisit[]): Client {
  return { key, name: key, visits: history.length, spentKobo: 0, owedKobo: 0, noShows: 0, sources: ["booking"], joined: "online", history, note: {} } as Client;
}

describe("yearReview", () => {
  const clients = [
    client("ada", [visit("2026-03-02T10:00:00Z"), visit("2026-06-10T10:00:00Z"), visit("2026-12-01T10:00:00Z", { title: "Bridal makeup", paidKobo: 5_000_000 })]),
    client("bisi", [visit("2025-11-01T10:00:00Z"), visit("2026-12-05T10:00:00Z", { kind: "tikka", title: "Free lashes", status: "used", paidKobo: 0 })]),
    client("chi", [visit("2026-12-20T10:00:00Z", { status: "no_show" }), visit("2026-12-30T10:00:00Z", { status: "booked" })]),
    client("dayo", [visit("2026-02-01T10:00:00Z", { kind: "past", status: "came", paidKobo: 900_000 }), visit("2026-12-10T10:00:00Z", { kind: "sale", title: "Soft glam" })]),
  ];
  const reviews: Review[] = [
    { id: "r1", name: "Ada", rating: 5, dropName: "", at: "2026-06-11T10:00:00Z" },
    { id: "r2", name: "Bisi", rating: 4, dropName: "", at: "2026-12-06T10:00:00Z" },
    { id: "r3", name: "Old", rating: 1, dropName: "", at: "2025-12-06T10:00:00Z" },
    { id: "r4", name: "Hidden", rating: 1, dropName: "", at: "2026-12-06T10:00:00Z", status: "hidden" },
  ];
  const r = yearReview(clients, reviews, 2026, NOW);

  it("counts people who came, not no-shows, future bookings or past visits", () => {
    expect(r.customers).toBe(3);
    expect(r.visits).toBe(5);
    expect(r.regulars).toBe(1);
  });

  it("new means their first visit ever was this year, past visits the owner added included", () => {
    expect(r.newCustomers).toBe(2);
  });

  it("adds the money recorded for this year's visits, never past visits", () => {
    expect(r.moneyKobo).toBe(1_000_000 * 2 + 5_000_000 + 0 + 1_000_000);
  });

  it("finds the busiest month, the most booked service and Tikkas used", () => {
    expect(r.busiestMonth).toEqual({ name: "December", visits: 3 });
    expect(r.topService).toEqual({ name: "Soft glam", times: 3 });
    expect(r.tikkasUsed).toBe(1);
  });

  it("averages this year's reviews that aren't hidden", () => {
    expect(r.reviews).toEqual({ count: 2, average: 4.5 });
  });

  it("is empty for a business with nothing yet", () => {
    const e = yearReview([], [], 2026, NOW);
    expect(e).toMatchObject({ customers: 0, visits: 0, moneyKobo: 0, busiestMonth: undefined, topService: undefined });
  });
});

describe("which year and when", () => {
  it("January looks back at last year", () => {
    expect(reviewYear(new Date("2027-01-10T12:00:00Z"))).toBe(2026);
    expect(reviewYear(new Date("2026-12-22T12:00:00Z"))).toBe(2026);
    expect(reviewYear(new Date("2026-12-31T23:30:00Z"))).toBe(2026); // 00:30 WAT on 1 Jan 2027: still the year just gone
  });

  it("Today's card shows from 15 December to the end of January", () => {
    expect(yearCardSeason(new Date("2026-12-14T12:00:00Z"))).toBe(false);
    expect(yearCardSeason(new Date("2026-12-15T12:00:00Z"))).toBe(true);
    expect(yearCardSeason(new Date("2027-01-31T12:00:00Z"))).toBe(true);
    expect(yearCardSeason(new Date("2027-02-01T12:00:00Z"))).toBe(false);
  });
});
