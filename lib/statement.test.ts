import { describe, expect, it } from "vitest";
import type { Client, ClientVisit } from "./clients";
import type { Ledger, PayMethod } from "./ledger";
import { finishedMonths, pickLength, statement, statementChoices, statementNotes, statementPeriod } from "./statement";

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
  it("adds up finished months only, an empty month included", () => {
    expect(finishedMonths(input)).toBe(3);
    const s = statement(input, 3);
    expect(s.months.map((m) => [m.key, m.inKobo, m.spentKobo, m.keptKobo, m.customers])).toEqual([
      ["2026-10", 3_000_000, 1_000_000, 2_000_000, 1],
      ["2026-11", 0, null, null, 0],
      ["2026-12", 6_600_000, 2_000_000, 4_600_000, 2],
    ]);
    expect(s).toMatchObject({ inKobo: 9_600_000, averageKobo: 3_200_000, spentKobo: 3_000_000, keptKobo: 6_600_000, customers: 2, returning: 1 });
    expect(s.income).toEqual({ online: 1_600_000, transfer: 5_000_000, cash: 3_000_000, card: 0 });
    expect(Object.values(s.income).reduce((a, b) => a + b)).toBe(s.inKobo);
  });
  it("gives no total for what was kept when a month that earned has no spending", () => {
    const s = statement({ ...input, ledger: { ...ledger, expenses: [spend("2026-12-10", 2_000_000)] } }, 3);
    expect([s.spentKobo, s.keptKobo, s.months[2].keptKobo]).toEqual([null, null, 4_600_000]);
    expect(statementNotes(s, "Glow").join(" ")).toContain("no total for what was kept");
  });
  it("has nothing until a month is finished", () => {
    expect(finishedMonths({ ...input, deposits: [], ledger: { ...ledger, sales: [sale("2027-01-05", 1)] } })).toBe(0);
    expect(statementChoices(0)).toEqual([]);
  });
  it("offers 3, 6 and everything, and opens on 6", () => {
    expect([1, 3, 5, 6, 9, 12].map(statementChoices)).toEqual([[1], [3], [3, 5], [3, 6], [3, 6, 9], [3, 6, 12]]);
    expect([pickLength(undefined, 12), pickLength("3", 12), pickLength("99", 12), pickLength(undefined, 4), pickLength("12", 4)]).toEqual([6, 3, 6, 4, 4]);
  });
  it("names the period", () => {
    expect(statementPeriod({ from: "2026-07", to: "2026-12" })).toBe("July to December 2026");
    expect(statementPeriod({ from: "2026-11", to: "2027-01" })).toBe("November 2026 to January 2027");
    expect(statementPeriod({ from: "2026-12", to: "2026-12" })).toBe("December 2026");
  });
});

describe("a regular cost the owner stopped", () => {
  const rent = (until?: string) => ({ id: "r", kind: "Rent" as const, kobo: 500_000, every: "month" as const, from: "2026-10-01T09:00:00Z", until });
  const spent = (until?: string) => statement({ ...input, ledger: { ...ledger, expenses: [], regular: [rent(until)] } }, 3).months.map((m) => m.spentKobo);
  it("keeps the months before it was stopped", () => {
    expect(spent()).toEqual([500_000, 500_000, 500_000]);
    expect(spent("2027-01-10T10:00:00Z")).toEqual([500_000, 500_000, 500_000]);
    expect(spent("2026-11-20T10:00:00Z")).toEqual([500_000, 500_000, null]);
  });
  it("never counts when it was added and stopped the same day", () => {
    expect(spent("2026-10-01T15:00:00Z")).toEqual([null, null, null]);
  });
});
