import { describe, expect, it } from "vitest";
import type { Client, ClientVisit } from "./clients";
import type { Ledger, PayMethod } from "./ledger";
import { monthsToShow, pickLength, statement, statementChoices, statementDates, statementNotes, statementPeriod } from "./statement";

const now = new Date("2027-01-15T12:00:00Z");
const sale = (day: string, kobo: number, method: PayMethod = "cash") => ({ id: day + method, at: `${day}T10:00:00Z`, name: "Ada", item: "Braids", totalKobo: kobo, payments: [{ at: `${day}T10:00:00Z`, kobo, method }] });
const spend = (day: string, kobo: number) => ({ id: day, at: `${day}T10:00:00Z`, kind: "Products" as const, kobo });
const visit = (day: string): ClientVisit => ({ at: `${day}T10:00:00Z`, kind: "sale", title: "Braids", paidKobo: 1, owedKobo: 0, status: "paid", methods: [] });
const client = (...days: string[]) => ({ key: days.join(), name: "Ada", phone: "+2348030000001", history: days.map(visit) }) as unknown as Client;
const ledger: Ledger = {
  sales: [sale("2026-10-04", 3_000_000), sale("2026-12-06", 5_000_000, "transfer"), sale("2026-12-20", 1_000_000, "pay_link"), sale("2027-01-05", 9_000_000)],
  expenses: [spend("2026-10-10", 1_000_000), spend("2026-12-10", 2_000_000)],
  regular: [],
};
const input = { ledger, deposits: [{ at: "2026-12-28T10:00:00Z", kobo: 600_000, name: "Bisi", item: "Bridal" }], clients: [client("2026-10-04", "2026-12-06"), client("2026-12-20", "2027-01-05"), client("2027-01-06")], now };

describe("the business statement", () => {
  it("adds up the months and this month so far, an empty month included", () => {
    expect(monthsToShow(input)).toBe(4);
    const s = statement(input, 4);
    expect(s.months.map((m) => [m.key, m.running, m.inKobo, m.spentKobo, m.keptKobo, m.customers])).toEqual([
      ["2026-10", false, 3_000_000, 1_000_000, 2_000_000, 1],
      ["2026-11", false, 0, null, null, 0],
      ["2026-12", false, 6_600_000, 2_000_000, 4_600_000, 2],
      ["2027-01", true, 9_000_000, null, null, 2],
    ]);
    // The average leaves the running month out.
    expect(s).toMatchObject({ inKobo: 18_600_000, averageKobo: 3_200_000, spentKobo: null, keptKobo: null, customers: 3, returning: 2 });
    expect(s.income).toEqual({ online: 1_600_000, transfer: 5_000_000, cash: 12_000_000, card: 0, counter: 0 });
  });
  it("lists every payment on its day, adding up to the total", () => {
    const extra = {
      ...input,
      counter: [{ at: "2026-12-06T09:00:00Z", kobo: 700_000, name: "Kemi" }, { at: "2026-09-30T09:00:00Z", kobo: 1, name: "Early" }],
      cancelled: [{ at: "2026-12-08T10:00:00Z", kobo: 900_000, name: "Halima", item: "Soft glam,", method: "transfer" as const }],
    };
    for (const n of [1, 2, 4]) {
      const s = statement(extra, n);
      expect(s.days.at(-1)!.soFarKobo).toBe(s.inKobo);
      expect(s.days.reduce((t, d) => t + d.inKobo, 0)).toBe(s.inKobo);
      expect(s.days.flatMap((d) => d.payments).reduce((t, p) => t + p.kobo, 0)).toBe(s.inKobo);
      expect(Object.values(s.income).reduce((a, b) => a + b)).toBe(s.inKobo);
      expect(s.spent.reduce((t, d) => t + d.kobo, 0)).toBe(s.months.reduce((t, m) => t + (m.spentKobo ?? 0), 0));
    }
    const s = statement(extra, 4);
    expect(s.days.map((d) => [d.day, d.inKobo, d.soFarKobo])).toEqual([
      ["2026-10-04", 3_000_000, 3_000_000],
      ["2026-12-06", 5_700_000, 8_700_000],
      ["2026-12-20", 1_000_000, 9_700_000],
      ["2026-12-28", 600_000, 10_300_000],
      ["2027-01-05", 9_000_000, 19_300_000],
    ]);
    expect(s.days[1].payments[0]).toEqual({ who: "Kemi", what: "Visit with their Tikka", how: "At the counter", kobo: 700_000 });
    expect(s.leftOut).toEqual([{ day: "2026-12-08", who: "Halima", what: "Soft glam", kobo: 900_000 }]);
    expect(statementNotes(s, "Glow").join(" ")).toContain("cancelled bookings");
  });
  it("puts a payment just after midnight in Lagos on the new day", () => {
    const s = statement({ ...input, deposits: [{ at: "2026-12-31T23:30:00Z", kobo: 100, name: "A", item: "B" }] }, 1);
    expect(s.days[0].day).toBe("2027-01-01");
  });
  it("gives no total for what was kept when a month that earned has no spending", () => {
    const with_ = (...expenses: Ledger["expenses"]) => statement({ ...input, ledger: { ...ledger, expenses } }, 4);
    const s = with_(spend("2026-12-10", 2_000_000));
    expect([s.spentKobo, s.keptKobo, s.months[2].keptKobo]).toEqual([null, null, 4_600_000]);
    expect(statementNotes(s, "Glow").join(" ")).toContain("no total for what was kept");
    expect(with_(spend("2026-10-10", 1), spend("2026-12-10", 1), spend("2027-01-10", 1)).keptKobo).toBe(18_600_000 - 3);
  });
  it("starts with the first payment, this month included", () => {
    const none = { ...input, deposits: [], ledger: { ...ledger, sales: [] } };
    expect(monthsToShow(none)).toBe(0);
    expect(statementChoices(0)).toEqual([]);
    expect(monthsToShow({ ...none, counter: [{ at: "2027-01-05T10:00:00Z", kobo: 1, name: "A" }] })).toBe(1);
  });
  it("offers this month, 3, 6 and everything, and opens on 6", () => {
    expect([1, 3, 5, 6, 9, 12].map(statementChoices)).toEqual([[1], [1, 3], [1, 3, 5], [1, 3, 6], [1, 3, 6, 9], [1, 3, 6, 12]]);
    expect([pickLength(undefined, 12), pickLength("3", 12), pickLength("99", 12), pickLength(undefined, 4), pickLength("12", 4)]).toEqual([6, 3, 6, 4, 4]);
  });
  it("gives the exact dates", () => {
    expect(statementDates({ from: "2026-11", lastDay: "2026-12-24" })).toBe("1 November to 24 December 2026");
    expect(statementDates({ from: "2026-11", lastDay: "2027-01-05" })).toBe("1 November 2026 to 5 January 2027");
    expect(statementDates({ from: "2027-01", lastDay: "2027-01-01" })).toBe("1 January 2027");
  });
  it("names the period", () => {
    expect(statementPeriod({ from: "2026-07", to: "2026-12" })).toBe("July to December 2026");
    expect(statementPeriod({ from: "2026-11", to: "2027-01" })).toBe("November 2026 to January 2027");
    expect(statementPeriod({ from: "2026-12", to: "2026-12" })).toBe("December 2026");
  });
});

describe("a regular cost the owner stopped", () => {
  const rent = (until?: string) => ({ id: "r", kind: "Rent" as const, kobo: 500_000, every: "month" as const, from: "2026-10-01T09:00:00Z", until });
  const spent = (until?: string) => statement({ ...input, ledger: { ...ledger, expenses: [], regular: [rent(until)] } }, 4).months.map((m) => m.spentKobo);
  it("keeps the months before it was stopped", () => {
    expect(spent()).toEqual([500_000, 500_000, 500_000, 500_000]);
    expect(spent("2027-01-10T10:00:00Z")).toEqual([500_000, 500_000, 500_000, 500_000]);
    expect(spent("2026-11-20T10:00:00Z")).toEqual([500_000, 500_000, null, null]);
  });
  it("never counts when it was added and stopped the same day", () => {
    expect(spent("2026-10-01T15:00:00Z")).toEqual([null, null, null, null]);
  });
});
