import { describe, expect, it } from "vitest";
import { bestDays, bestLine } from "./best-days";
import type { Client, ClientVisit } from "./clients";

// Wednesday. Full weeks end on Tuesday 22 December.
const now = new Date("2026-12-23T12:00:00Z");
const DAY = 86_400_000;
const hours = { weekdays: { open: true, from: "09:00", to: "18:00" }, saturday: { open: true, from: "09:00", to: "18:00" }, sunday: { open: false, from: "", to: "" } };
/** `n` visits, one a week, on the weekday `back` days before today. */
const weekly = (back: number, n: number, over: Partial<ClientVisit> = {}): ClientVisit[] =>
  Array.from({ length: n }, (_, i) => ({ at: new Date(now.getTime() - (back + 7 * i) * DAY - 3 * 3_600_000).toISOString(), kind: "booking", title: "Braids", paidKobo: 1_000_000, owedKobo: 0, settled: true, minutes: 120, status: "came", methods: [], ...over }));
const people = (...history: ClientVisit[][]) => history.map((h, i) => ({ key: `c${i}`, name: "Ada", history: h })) as unknown as Client[];
const run = (...history: ClientVisit[][]) => {
  const x = bestDays(people(...history), hours, now);
  if (!x.ready) throw new Error("not ready");
  return x.r;
};
const SAT = 4;
const FRI = 5;
const THU = 6;
const MON = 2;
const TUE = 1;

describe("best days", () => {
  it("waits for enough weeks and visits", () => {
    expect(bestDays([], hours, now)).toEqual({ ready: false, weeks: 0, visits: 0 });
    expect(bestDays(people(weekly(SAT, 3), weekly(SAT, 3), weekly(SAT, 3), weekly(SAT, 3)), hours, now).ready).toBe(false);
    expect(bestDays(people(weekly(SAT, 8)), hours, now)).toMatchObject({ ready: false, visits: 8 - 1 });
  });
  it("names the best day and the quiet one, averaged over whole weeks", () => {
    const r = run(weekly(SAT, 9), weekly(SAT, 9), weekly(FRI, 9), weekly(THU, 9), weekly(MON, 9), weekly(TUE, 2));
    expect(r.weeks).toBe(8);
    expect(bestLine(r)).toBe("Saturdays bring in the most.");
    expect(r.best[0]).toMatchObject({ name: "Saturday", visits: 16, averageKobo: 2_000_000 });
    // Wednesday had nobody at all; Sunday is closed, so it isn't quiet and isn't listed.
    expect(r.quiet).toMatchObject({ name: "Wednesday", visits: 0 });
    expect(r.days.map((d) => d.name)).toEqual(["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"]);
  });
  it("names two days when they're about the same, and none when all are", () => {
    expect(bestLine(run(weekly(SAT, 9), weekly(FRI, 9), weekly(MON, 3)))).toBe("Fridays and Saturdays are your best days.");
    expect(run(weekly(SAT, 9), weekly(FRI, 9), weekly(MON, 9)).best).toEqual([]);
  });
  it("doesn't call one big job a pattern", () => {
    const r = run(weekly(SAT, 9), weekly(FRI, 5), weekly(MON, 1, { paidKobo: 90_000_000, minutes: 900 }));
    expect(r.best.map((d) => d.name)).toEqual(["Saturday"]);
  });
  it("goes by visits when no money was recorded", () => {
    const free = { paidKobo: 0 };
    expect(bestLine(run(weekly(SAT, 9, free), weekly(SAT, 9, free), weekly(MON, 5, free)))).toBe("Saturdays are your busiest days.");
  });
  it("compares what an hour of each service brings in", () => {
    const nails = { title: "Gel nails", paidKobo: 900_000, minutes: 60 };
    const r = run(weekly(SAT, 9), weekly(FRI, 6, nails), weekly(MON, 4, { title: "Bridal", minutes: 1440 }), weekly(TUE, 4, { title: "Owing", owedKobo: 5 }), weekly(THU, 4, { title: "Prepaid visits", pkg: "visit", paidKobo: 0 }));
    expect(r.rates).toEqual([
      { name: "Gel nails", visits: 6, koboPerHour: 900_000 },
      { name: "Braids", visits: 8, koboPerHour: 500_000 },
    ]);
    expect(run(weekly(SAT, 9), weekly(FRI, 9)).rates).toEqual([]);
  });
  it("adds a payment link paid for a visit to that visit, not to the day it was paid", () => {
    const [booked] = weekly(MON, 1, { bookingId: "b1" });
    const [link] = weekly(THU, 1, { kind: "sale", paidKobo: 500_000, towards: { bookingId: "b1", at: booked.at, title: "Braids" } });
    const r = run(weekly(SAT, 9), weekly(FRI, 9), [booked, link]);
    expect(r.days.find((d) => d.name === "Monday")).toMatchObject({ visits: 1, kobo: 1_500_000 });
    expect(r.days.find((d) => d.name === "Thursday")).toMatchObject({ visits: 0, kobo: 0 });
  });
  it("says when most appointments are, never from walk-ins", () => {
    expect(run(weekly(SAT, 9), weekly(FRI, 9)).time).toMatchObject({ name: "mornings", visits: 16 });
    expect(run(weekly(SAT, 9, { kind: "sale" }), weekly(FRI, 9, { kind: "sale" })).time).toBeUndefined();
  });
});
