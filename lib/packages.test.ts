import { describe, expect, it } from "vitest";
import { buildClients } from "./clients";
import { countedVisits } from "./loyalty";
import { billLine, bookingBill } from "./bill";
import type { Sale } from "./ledger";
import type { Booking } from "./bookings";
import { coveredBookings, dueAfterVisit, eachToday, lastDayFrom, packageChoices, packageFor, packageLeftMessage, packageNudges, packageOfferMessage, packageProblem, packageSaving, soldState, suggestPrice, usedLine, visitsOwed, type SoldPackage } from "./packages";
import type { ServiceItem } from "./types";

const sold = (over: Partial<SoldPackage> = {}): SoldPackage => ({
  id: "p1", token: "t", phone: "+2348030000001", name: "Ada Obi", service: "Gel nails", visits: 5, priceKobo: 6_500_000, eachKobo: 1_500_000, months: 6,
  createdAt: "2026-12-23T09:00:00Z", startedAt: "2026-12-23T09:00:00Z", lastDay: "2027-06-23", byHand: false, cancelled: false, saysPaid: false, boughtOnline: false, uses: [], ...over,
});
const use = (day: string, missed = false) => ({ id: day, day, missed });
const services = [
  { name: "Gel nails", price: 15000 },
  { name: "Braids", price: 20000, options: [{ label: "Short", price: 20000, minutes: 60 }, { label: "Long", price: 30000, minutes: 90 }] },
  { name: "Bridal", price: 300000, eventDay: true },
  { name: "Per hour", price: 5000, unit: "hour" },
  { name: "Each", price: 5000, perPerson: true },
  { name: "Quote", price: null, quote: true },
  { name: "Ask", price: null, priceKind: "ask" },
] as ServiceItem[];

describe("what can be a package", () => {
  it("is anything with one exact price a visit", () => {
    expect(packageChoices(services)).toEqual([
      { service: "Gel nails", eachKobo: 1_500_000 },
      { service: "Braids", option: "Short", eachKobo: 2_000_000 },
      { service: "Braids", option: "Long", eachKobo: 3_000_000 },
    ]);
    expect(eachToday(services, { service: "gel nails" })).toBe(1_500_000);
    expect(eachToday(services, { service: "Braids" })).toBeNull();
    expect(eachToday(services, { service: "Braids", option: "long" })).toBe(3_000_000);
  });
  it("checks the price against paying each time", () => {
    const p = { service: "Gel nails", visits: 5, priceKobo: 6_500_000, months: 6 };
    expect(packageProblem(p, 1_500_000)).toBeNull();
    expect(packageProblem({ ...p, priceKobo: 7_600_000 }, 1_500_000)).toBe("not_cheaper");
    expect(packageProblem({ ...p, visits: 11 }, 1_500_000)).toBe("bad_visits");
    expect(packageProblem({ ...p, months: 5 }, 1_500_000)).toBe("bad_months");
    expect(packageProblem(p, 1_500_000, 5_000_000)).toBe("too_big");
    expect(packageProblem(p, null)).toBe("no_service");
  });
  it("suggests about 10% off, in round numbers", () => {
    expect(suggestPrice(1_500_000, 5)).toBe(6_750_000);
    expect(suggestPrice(1_700_000, 3)).toBe(4_550_000);
    expect(packageSaving({ visits: 5, priceKobo: 6_500_000, eachKobo: 1_500_000 })).toEqual({ usualKobo: 7_500_000, savedKobo: 1_000_000 });
  });
});

describe("its time and its visits", () => {
  it("ends on the same date some months on", () => {
    expect(lastDayFrom("2026-12-23", 6)).toBe("2027-06-23");
    expect(lastDayFrom("2026-08-31", 6)).toBe("2027-02-28");
    expect(lastDayFrom("2027-01-31", 1)).toBe("2027-02-28");
    expect(lastDayFrom("2026-12-31", 12)).toBe("2027-12-31");
  });
  it("knows where it stands", () => {
    const day = "2027-01-05";
    expect(soldState(sold(), day)).toBe("active");
    expect(soldState(sold({ lastDay: day }), day)).toBe("active");
    expect(soldState(sold({ lastDay: "2027-01-04" }), day)).toBe("ended");
    expect(soldState(sold({ uses: ["1", "2", "3", "4", "5"].map((d) => use(d)) }), day)).toBe("used_up");
    expect(soldState(sold({ startedAt: undefined }), day)).toBe("waiting");
    expect(soldState(sold({ startedAt: undefined, saysPaid: true }), day)).toBe("says_paid");
    expect(soldState(sold({ startedAt: undefined, cancelled: true }), day)).toBe("cancelled");
  });
  it("adds up the visits still to give at the price paid", () => {
    const list = [sold({ uses: [use("2026-12-24"), use("2027-01-02", true)] }), sold({ id: "p2", phone: "+2348030000002" }), sold({ id: "p3", lastDay: "2026-12-30" }), sold({ id: "p4", startedAt: undefined })];
    expect(visitsOwed(list, "2027-01-05")).toEqual({ visits: 8, kobo: 3_900_000 + 6_500_000, people: 2 });
  });
  it("picks the client's own, for that service, ending first", () => {
    const list = [sold(), sold({ id: "soon", lastDay: "2027-02-01" }), sold({ id: "other", service: "Braids" })];
    expect(packageFor(list, "+2348030000001", "gel nails", "2027-01-05")?.id).toBe("soon");
    expect(packageFor(list, "+2348030000001", "Gel nails", "2027-03-05")?.id).toBe("p1");
    expect(packageFor(list, "+2348030000009", "Gel nails", "2027-01-05")).toBeNull();
    expect(packageFor(list, undefined, "Gel nails", "2027-01-05")).toBeNull();
    expect(packageFor(list, "+2348030000001", "Pedicure", "2027-01-05")).toBeNull();
  });
  it("covers the earliest bookings first, never more than the visits left", () => {
    const day = (iso: string) => iso.slice(0, 10);
    const at = (id: string, startsAt: string, service = "Gel nails") => ({ id, phone: "+2348030000001", service, startsAt });
    const two = sold({ visits: 2 });
    const list = [at("c", "2027-01-20T10:00:00Z"), at("a", "2027-01-05T10:00:00Z"), at("x", "2027-01-06T10:00:00Z", "Pedicure"), at("b", "2027-01-10T10:00:00Z")];
    expect([...coveredBookings([two], list, day).keys()]).toEqual(["a", "b"]);
    // One used already: only the next one.
    expect([...coveredBookings([{ ...two, uses: [{ id: "u", day: "2026-12-24", missed: false }] }], list, day).keys()]).toEqual(["a"]);
    // After the last day nothing is covered; a second package picks up where the first stops.
    expect(coveredBookings([two], [at("z", "2027-07-01T10:00:00Z")], day).size).toBe(0);
    expect([...coveredBookings([two, sold({ id: "p2", visits: 2, lastDay: "2027-12-01" })], list, day).values()].map((p) => p.id)).toEqual(["p1", "p1", "p2"]);
  });
  it("leaves only the extras to pay, whatever the price is now", () => {
    expect(dueAfterVisit({ priceKobo: 1_500_000 }, 1_500_000, 1_500_000)).toBe(0);
    expect(dueAfterVisit({ priceKobo: 2_300_000 }, 1_500_000, 1_800_000)).toBe(500_000);
    expect(dueAfterVisit({ priceKobo: 1_200_000 }, 1_500_000, 1_500_000)).toBe(0);
    expect(dueAfterVisit({ priceKobo: 2_000_000, depositPaidKobo: 300_000 }, 1_500_000, null)).toBe(200_000);
    expect(dueAfterVisit({ priceKobo: null }, 1_500_000, null)).toBe(0);
  });
});

describe("the words", () => {
  it("reads like the owner talking", () => {
    const o = { service: "Gel nails", visits: 5, priceKobo: 6_500_000, months: 6, eachKobo: 1_500_000 };
    expect(packageOfferMessage("Divora", "Ada Obi", o, "https://x/pk/t")).toBe(
      "Hi Ada, here are your prepaid visits at Divora: 5 visits for Gel nails, ₦65,000 instead of ₦75,000.\n\nYou pay once, then come any time in the next 6 months.\n\nSee it and pay here: https://x/pk/t",
    );
    expect(packageLeftMessage("Divora", sold({ uses: [use("a"), use("b"), use("c"), use("d")] }), "u")).toBe("Hi Ada, you have 1 visit left for Gel nails at Divora. Use it by 23 June 2027. See your visits and book here: u");
    expect(usedLine("Ada Obi", 3, 0)).toBe("Ada's visit is used. 3 visits left. Nothing to pay.");
    expect(usedLine("Ada", 0, 500_000)).toBe("Ada's visit is used. That was their last prepaid visit. ₦5,000 left to pay for the extras.");
  });
});

describe("the money once, the visits as visits", () => {
  const phone = "+2348030000001";
  const bought: Sale = { id: "s1", at: "2026-12-23T09:00:00Z", name: "Ada", item: "5 visits: Gel nails", totalKobo: 6_500_000, payments: [{ at: "2026-12-23T09:00:00Z", kobo: 6_500_000, method: "pay_link" }], phone, packageId: "p1" };
  const used: Sale = { id: "s2", at: "2026-12-24T10:00:00Z", name: "Ada", item: "Gel nails", totalKobo: 0, payments: [], phone, bookingId: "b1", packageUse: "p1" };
  const booking = { id: "b1", firstName: "Ada", phone, service: "Gel nails", startsAt: "2026-12-24T09:00:00Z", createdAt: "2026-12-23T08:00:00Z", status: "arrived", source: "owner", priceKobo: 1_500_000 } as unknown as Booking;
  const now = new Date("2026-12-25T09:00:00Z");
  const [c] = buildClients({ bookings: [booking], sales: [bought, used], claims: [], notes: {}, now });

  it("counts the money on the day it was paid and one visit when they came", () => {
    expect(c.spentKobo).toBe(6_500_000);
    expect(c.visits).toBe(1);
    expect(c.lastVisit).toBe("2026-12-24T09:00:00Z");
    expect(c.owedKobo).toBe(0);
  });
  it("isn't money towards the booking near it", () => {
    const b2 = { ...booking, status: "booked", startsAt: "2026-12-26T09:00:00Z" } as Booking;
    const [d] = buildClients({ bookings: [b2], sales: [bought], claims: [], notes: {}, now });
    expect(d.visits).toBe(0);
    expect(d.history.find((h) => h.kind === "booking")?.settled).toBe(false);
  });
  it("stamps the loyalty card, minimum spend or not, and buying it doesn't", () => {
    expect(countedVisits(c.history, { minKobo: 1_000_000, countFrom: "2026-12-01T00:00:00Z" }, { now }).map((v) => v.day)).toEqual(["2026-12-24"]);
  });
  it("says so on the bill", () => {
    expect(billLine(bookingBill(booking, used))).toBe("Prepaid visit, already paid");
    expect(billLine(bookingBill(booking, { ...used, totalKobo: 500_000 }))).toBe("Prepaid visit · ₦5,000 left for extras");
    expect(billLine(bookingBill(booking, { ...used, totalKobo: 500_000, payments: [{ at: "x", kobo: 500_000, method: "cash" }] }))).toBe("Prepaid visit · ₦5,000 paid for extras");
  });
});

describe("reminders", () => {
  const go = (list: SoldPackage[], now: string, booked = new Map<string, number>()) =>
    packageNudges(list, booked, { now: new Date(now), today: now.slice(0, 10), business: "Glow", site: "https://usetikka.com" });
  it("asks 3 weeks before the end, then once more in the last week", () => {
    const s = sold({ uses: [use("2027-01-05"), use("2027-02-05"), use("2027-03-05")] });
    expect(go([s], "2027-05-20T09:00:00Z")).toEqual([]);
    const [soon] = go([s], "2027-06-02T09:00:00Z");
    expect(soon).toMatchObject({ stage: "soon", ref: "p1:2027-06-23:soon", title: "Ada has 2 visits left", detail: "Gel nails · 3 weeks to use them" });
    expect(soon.message).toBe("Hi Ada, it's Glow. You still have 2 visits for Gel nails, already paid for. Please use them by 23 June 2027. Shall I book you in? Or pick a time here: https://usetikka.com/pk/t");
    expect(go([s], "2027-06-18T09:00:00Z")[0]).toMatchObject({ stage: "last", detail: "Gel nails · 5 days to use them" });
    expect(go([s], "2027-06-23T09:00:00Z")[0].message).toContain("Today is the last day.");
    expect(go([s], "2027-06-24T09:00:00Z")).toEqual([]);
  });
  it("leaves out visits already booked, and gives a one-month package two weeks", () => {
    const s = sold({ uses: [use("2027-01-05"), use("2027-02-05"), use("2027-03-05")] });
    expect(go([s], "2027-06-02T09:00:00Z", new Map([["p1", 1]]))[0].title).toBe("Ada has 1 visit left");
    expect(go([s], "2027-06-02T09:00:00Z", new Map([["p1", 2]]))).toEqual([]);
    expect(go([sold({ months: 1, lastDay: "2027-01-23" })], "2027-01-05T09:00:00Z")).toEqual([]);
    expect(go([sold({ months: 1, lastDay: "2027-01-23" })], "2027-01-09T09:00:00Z")).toHaveLength(1);
  });
  it("helps someone who bought on the page book, and asks who hasn't paid", () => {
    expect(go([sold({ boughtOnline: true })], "2026-12-23T12:00:00Z")[0].stage).toBe("bought");
    expect(go([sold()], "2026-12-23T12:00:00Z")).toEqual([]);
    const waiting = sold({ id: "w", boughtOnline: true, startedAt: undefined, lastDay: undefined });
    expect(go([waiting], "2026-12-23T09:30:00Z")).toEqual([]);
    expect(go([waiting], "2026-12-23T11:00:00Z")[0].stage).toBe("unpaid");
    expect(go([waiting], "2026-12-27T11:00:00Z")).toEqual([]);
    // Paid for another one since: only the thank-you.
    expect(go([waiting, sold({ boughtOnline: true, createdAt: "2026-12-23T09:10:00Z" })], "2026-12-23T12:00:00Z").map((x) => x.stage)).toEqual(["bought"]);
    expect(go([{ ...waiting, saysPaid: true }], "2026-12-23T11:00:00Z")).toEqual([]);
  });
});
