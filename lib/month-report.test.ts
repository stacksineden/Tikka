import { describe, expect, it } from "vitest";
import type { Client, ClientVisit } from "./clients";
import type { Ledger } from "./ledger";
import { addMonths, defaultMonth, firstReportMonth, headlineMoney, isMonthKey, monthPeople, monthRange, monthReport, newsMonth, peopleLine, reportAlertDue, reportAlertText } from "./month-report";

const now = new Date("2027-01-03T12:00:00Z");
const visit = (day: string, over: Partial<ClientVisit> = {}): ClientVisit => ({ at: `${day}T10:00:00Z`, kind: "sale", title: "Braids", paidKobo: 1_000_000, owedKobo: 0, status: "paid", methods: [], ...over });
let n = 0;
const client = (...history: ClientVisit[]) => ({ key: `c${++n}`, name: "Ada", phone: `+23480300000${10 + n}`, history }) as unknown as Client;
const sale = (day: string, kobo: number, item = "Braids") => ({ id: `s${day}${item}`, at: `${day}T10:00:00Z`, name: "Ada", item, totalKobo: kobo, payments: [{ at: `${day}T10:00:00Z`, kobo, method: "cash" as const }] });
const ledger = (over: Partial<Ledger> = {}): Ledger => ({ sales: [sale("2026-12-04", 3_000_000), sale("2026-11-06", 2_000_000)], expenses: [], regular: [], ...over });
const base = { key: "2026-12", now, deposits: [], bookings: [], clients: [] as Client[] };
const spend = (day: string, kobo: number) => ({ id: day, at: `${day}T10:00:00Z`, kind: "Products" as const, kobo });

describe("months", () => {
  it("knows a month in WAT, and stops this one at today", () => {
    expect(monthRange("2026-12", now)).toMatchObject({ running: false, label: "December", prevLabel: "November" });
    expect(monthRange("2026-12", now).from.toISOString()).toBe("2026-11-30T23:00:00.000Z");
    const jan = monthRange("2027-01", now);
    expect(jan.to.toISOString()).toBe("2027-01-03T23:00:00.000Z");
    expect(jan.prevTo.toISOString()).toBe("2026-12-03T23:00:00.000Z");
    expect(addMonths("2026-12", 1)).toBe("2027-01");
    expect([isMonthKey("2026-12"), isMonthKey("2026-13"), isMonthKey("x")]).toEqual([true, false, false]);
  });
  it("opens the month just finished while it's news", () => {
    expect(defaultMonth("2026-11", now)).toBe("2026-12");
    expect(defaultMonth("2027-01", now)).toBe("2027-01");
    expect(defaultMonth("2026-11", new Date("2027-01-15T12:00:00Z"))).toBe("2027-01");
    expect(newsMonth(now)).toBe("2026-12");
    expect(newsMonth(new Date("2027-01-15T12:00:00Z"))).toBeNull();
    expect([reportAlertDue(now), reportAlertDue(new Date("2027-01-04T12:00:00Z"))]).toEqual([true, false]);
  });
  it("starts at their first month, a year back at most", () => {
    expect(firstReportMonth({ ledger: ledger(), deposits: [], clients: [], now })).toBe("2026-11");
    expect(firstReportMonth({ ledger: ledger({ sales: [sale("2024-01-02", 1)] }), deposits: [], clients: [], now })).toBe("2026-02");
    expect(firstReportMonth({ ledger: ledger({ sales: [] }), deposits: [], clients: [], now })).toBe("2027-01");
  });
});

describe("people", () => {
  it("counts who came, new and returning; a visit from before Tikka means not new", () => {
    const list = [
      client(visit("2026-12-02"), visit("2026-12-20")),
      client(visit("2026-12-05"), visit("2026-11-05")),
      client(visit("2026-12-05"), visit("2026-08-05", { kind: "past", status: "came" })),
      client(visit("2026-12-06", { status: "no_show" })),
      client(visit("2026-12-31", { at: "2026-12-31T23:30:00Z" })), // 1 January in Nigeria
    ];
    expect(monthPeople(list, "2026-12", now)).toEqual({ customers: 3, newCustomers: 1, returning: 2, visits: 4 });
  });
  it("says it in one line", () => {
    const p = (customers: number, newCustomers: number) => peopleLine({ customers, newCustomers, returning: 0, visits: customers });
    expect(p(14, 5)).toBe("14 customers came in, 5 of them new");
    expect(p(3, 0)).toBe("3 customers came in");
    expect(p(1, 1)).toBe("1 new customer came in");
    expect(p(2, 2)).toBe("2 customers came in, all of them new");
    expect(p(0, 0)).toBeNull();
  });
});

describe("monthReport", () => {
  it("never says kept without any spending", () => {
    const r = monthReport({ ...base, ledger: ledger() });
    expect(r.knowsSpending).toBe(false);
    expect(headlineMoney(r)).toEqual({ label: "Came in during December", kobo: 3_000_000, compare: "₦10,000 more than November", up: true });
    expect(r.missing.map((m) => m.id)).toEqual(["spending"]);
  });
  it("compares what they kept only with a month that had spending too", () => {
    const one = monthReport({ ...base, ledger: ledger({ expenses: [spend("2026-12-05", 500_000)] }) });
    expect(headlineMoney(one)).toMatchObject({ label: "You kept in December", kobo: 2_500_000, compare: null });
    const both = monthReport({ ...base, ledger: ledger({ expenses: [spend("2026-12-05", 500_000), spend("2026-11-05", 500_000)] }) });
    expect(headlineMoney(both)).toMatchObject({ compare: "₦10,000 more than November" });
    expect(both.months.map((m) => m.key)).toEqual(["2026-11", "2026-12"]);
  });
  it("finds the best day and a quiet open day, never a closed one", () => {
    const hours = { weekdays: { open: true, from: "09:00", to: "18:00" }, saturday: { open: true, from: "09:00", to: "18:00" }, sunday: { open: false, from: "", to: "" } };
    const day = (d: string, times: number) => Array.from({ length: times }, () => client(visit(d)));
    // Fri 4 ×6, Mon 7 ×3, Wed 9 ×3, Thu 10 ×3, Sat 5 ×3, Tue 8 ×1, no Sundays
    const clients = [...day("2026-12-04", 6), ...day("2026-12-07", 3), ...day("2026-12-09", 3), ...day("2026-12-10", 3), ...day("2026-12-05", 3), ...day("2026-12-08", 1)];
    const r = monthReport({ ...base, clients, hours, ledger: ledger() });
    expect(r.bestDay).toEqual({ name: "Friday", visits: 6 });
    expect(r.quietDay).toEqual({ name: "Tuesday", visits: 1 });
    expect(r.next?.ask).toBe("Fill my empty slots");
    expect(monthReport({ ...base, clients: clients.slice(0, 8), hours, ledger: ledger() }).quietDay).toBeUndefined();
  });
  it("counts no-shows, says what wasn't marked, and leaves cancelled and held out", () => {
    const b = (id: string, status: string) => ({ id, status, startsAt: "2026-12-10T10:00:00Z" });
    const r = monthReport({ ...base, ledger: ledger(), bookings: [b("1", "arrived"), b("2", "no_show"), b("3", "no_show"), b("4", "no_show"), b("5", "booked"), b("6", "cancelled"), b("7", "held")] });
    expect([r.booked, r.noShows]).toEqual([5, 3]);
    expect(r.missing.find((m) => m.id === "unmarked")?.text).toContain("1 booking wasn't");
    expect(r.next?.href).toBe("/app/bookings?edit=1");
  });
});

it("the alert has no amounts and opens that month", () => {
  for (const plus of [true, false]) {
    const a = reportAlertText({ businessName: "Glow", month: "2026-12", plus });
    expect(a.title).toContain("December");
    expect(a.title + a.body).not.toContain("₦");
    expect(a.url).toBe("/app/report?m=2026-12");
  }
});
