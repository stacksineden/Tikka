import { describe, expect, it } from "vitest";
import { depositsOf, moneyBetween, type Ledger } from "./ledger";
import { compareLine, isPeriod, keptPerHundred, keptSoFar, moneyReport, periodRange, reportCsv } from "./money-report";

// Friday 18 Dec 2026, 13:00 WAT
const now = new Date("2026-12-18T12:00:00Z");

// Marilkay's week (14–18 Dec 2026), after the ₦240,000 was corrected to ₦24,000 Transport.
const ledger: Ledger = {
  sales: [
    { id: "s1", at: "2026-12-17T14:48:00Z", name: "Tofunmi", item: "Soft glam", totalKobo: 8_100_000, payments: [
      { at: "2026-12-17T14:48:00Z", kobo: 3_200_000, method: "transfer" },
      { at: "2026-12-17T14:49:00Z", kobo: 2_600_000, method: "transfer" },
      { at: "2026-12-17T18:03:00Z", kobo: 2_300_000, method: "transfer" },
    ] },
    // Last week: compared with
    { id: "s0", at: "2026-12-09T10:00:00Z", name: "Ola", item: "Gele", totalKobo: 2_000_000, payments: [{ at: "2026-12-09T10:00:00Z", kobo: 2_000_000, method: "cash" }] },
    // Owes ₦5,000
    { id: "s2", at: "2026-12-16T10:00:00Z", name: "Bisi", item: "Braids", totalKobo: 1_500_000, payments: [{ at: "2026-12-16T10:00:00Z", kobo: 1_000_000, method: "cash" }] },
  ],
  expenses: [
    { id: "e1", at: "2026-12-14T19:34:00Z", kind: "Light / fuel", kobo: 350_000 },
    { id: "e2", at: "2026-12-16T22:38:00Z", kind: "Transport", kobo: 1_200_000 },
    { id: "e3", at: "2026-12-18T10:55:00Z", kind: "Transport", kobo: 2_400_000 },
  ],
  regular: [{ id: "r1", kind: "Data", kobo: 500_000, every: "week", from: "2026-12-01T10:00:00Z" }],
};
const deposits = depositsOf([
  { depositPaidKobo: 1_800_000, depositPaidAt: "2026-12-14T20:53:00Z", depositMethod: "pay_link", createdAt: "x", firstName: "Tofunmi", service: "Soft glam" },
  { depositPaidKobo: 1_000_000, depositPaidAt: "2026-12-15T16:38:00Z", firstName: "Rachael", service: "Soft glam", createdAt: "x" },
  { depositPaidKobo: 700_000, depositPaidAt: "2026-12-16T20:56:00Z", depositMethod: "transfer", createdAt: "x", firstName: "Aisha", service: "Photo editing" },
]);

describe("money report", () => {
  it("knows its periods in WAT", () => {
    const w = periodRange("week", now);
    expect(w.from.toISOString()).toBe("2026-12-13T23:00:00.000Z");
    expect(w.to.toISOString()).toBe("2026-12-18T23:00:00.000Z"); // the end of today, not Sunday
    expect(w.fullTo.toISOString()).toBe("2026-12-20T23:00:00.000Z");
    expect(w.prevFrom.toISOString()).toBe("2026-12-06T23:00:00.000Z");
    expect(w.prevTo.toISOString()).toBe("2026-12-11T23:00:00.000Z");
    const m = periodRange("month", now);
    expect(m.from.toISOString()).toBe("2026-11-30T23:00:00.000Z");
    expect(m.prevFrom.toISOString()).toBe("2026-10-31T23:00:00.000Z");
    expect(m.prevTo.toISOString()).toBe("2026-11-18T23:00:00.000Z");
    const l = periodRange("last-month", now);
    expect(l.label).toBe("November");
    expect([l.from.toISOString(), l.to.toISOString()]).toEqual(["2026-10-31T23:00:00.000Z", "2026-11-30T23:00:00.000Z"]);
    // Late in a 31-day month, "the same days" last month stops at its end.
    const m31 = periodRange("month", new Date("2026-12-31T12:00:00Z"));
    expect(m31.prevTo.toISOString()).toBe(m31.from.toISOString());
    expect(isPeriod("month")).toBe(true);
    expect(isPeriod("year")).toBe(false);
  });

  it("adds up to the same totals as the rest of Tikka, with one place for each cost", () => {
    const r = moneyReport(ledger, deposits, periodRange("week", now));
    const week = moneyBetween(ledger, deposits, r.range.from, r.range.to);
    expect([r.inKobo, r.spentKobo, r.keptKobo]).toEqual([week.inKobo, week.spentKobo, week.keptKobo]);
    expect(r.income).toEqual({ online: 2_800_000, transfer: 8_800_000, cash: 1_000_000, card: 0 });
    expect(r.income.online + r.income.transfer + r.income.cash + r.income.card).toBe(r.inKobo);
    expect(r.spending.map((g) => [g.what, g.kobo, g.items.length])).toEqual([
      ["Transport", 3_600_000, 2],
      ["Data", 500_000, 1],
      ["Light / fuel", 350_000, 1],
    ]);
    expect(r.spending[0].items[0]).toMatchObject({ id: "e3", kind: "once" }); // newest first
    expect(r.spending[1].items[0]).toMatchObject({ id: "r1", kind: "regular" });
    expect(r.spending.reduce((n, g) => n + g.kobo, 0)).toBe(r.spentKobo);
    expect(r.days.reduce((n, d) => n + d.inKobo, 0)).toBe(r.inKobo);
    expect(r.chart.map((d) => d.day)).toEqual(["2026-12-14", "2026-12-15", "2026-12-16", "2026-12-17", "2026-12-18", "2026-12-19", "2026-12-20"]);
    expect(r.customers[0]).toEqual({ name: "Tofunmi", kobo: 9_900_000, times: 4 });
    expect(r.payments).toBe(7);
  });

  it("compares with before, in plain words", () => {
    const r = moneyReport(ledger, deposits, periodRange("week", now));
    expect(r.prev).toEqual({ inKobo: 2_000_000, spentKobo: 500_000, keptKobo: 1_500_000 });
    expect(compareLine(r)).toEqual({ text: `₦${((r.keptKobo - 1_500_000) / 100).toLocaleString("en-NG")} more than the same days last week`, up: true });
    expect(keptPerHundred({ inKobo: 10_000_00, keptKobo: 6_600_00 })).toBe(66);
    expect(keptPerHundred({ inKobo: 0, keptKobo: -100 })).toBeNull();
    expect(compareLine({ ...r, prev: { inKobo: 0, spentKobo: 0, keptKobo: 0 } })).toBeNull();
  });

  it("downloads as a spreadsheet that can't run formulas", () => {
    const r = moneyReport(ledger, deposits, periodRange("week", now));
    const csv = reportCsv(r, "=Maril kay");
    const lines = csv.trim().split("\r\n");
    expect(lines[0]).toBe("'=Maril kay: money this week so far");
    expect(lines).toContain("You kept (₦)," + Math.round(r.keptKobo / 100));
    expect(lines).toContain("2026-12-18,11:55,Spent,Transport,Added by you,-24000");
    expect(lines).toContain('2026-12-17,15:48,In,Tofunmi,Soft glam · Transfer,32000');
  });
  it("draws what they kept so far, up with money in and down with spending, stopping at today", () => {
    const r = moneyReport(ledger, deposits, periodRange("week", now));
    const line = keptSoFar(r.chart, "2026-12-18");
    expect(line).toHaveLength(7);
    expect(line.slice(5)).toEqual([null, null]);
    expect(line[4]).toBe(r.keptKobo);
    expect(line[4]! < line[3]!).toBe(true); // Friday's ₦24,000 transport takes it down
    const fri = r.days[4].entries.find((e) => e.kind === "out");
    expect(fri?.expense).toEqual({ id: "e3", kind: "once", what: "Transport" });
  });
});
