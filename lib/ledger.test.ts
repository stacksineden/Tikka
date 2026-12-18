import { describe, expect, it } from "vitest";
import { depositsOf, moneyBetween, moneyByDay, owedList, reminderText, regularDates, waLink, weekStart, type Ledger } from "./ledger";

// Wednesday 25 Nov 2026, 10:00 WAT
const now = new Date("2026-11-25T09:00:00Z");

describe("ledger", () => {
  it("starts the week on Monday in WAT", () => {
    expect(weekStart(now).toISOString()).toBe("2026-11-22T23:00:00.000Z");
  });

  it("counts regular costs on the days they fall", () => {
    const from = weekStart(now);
    const to = new Date(from.getTime() + 7 * 86_400_000);
    expect(regularDates({ id: "r", kind: "Helper", kobo: 1, every: "week", from: "2026-11-07T10:00:00Z" }, from, to)).toHaveLength(1);
    expect(regularDates({ id: "r", kind: "Rent", kobo: 1, every: "month", from: "2026-10-01T10:00:00Z" }, from, to)).toHaveLength(0);
    expect(regularDates({ id: "r", kind: "Rent", kobo: 1, every: "month", from: "2026-10-24T10:00:00Z" }, from, to)).toHaveLength(1);
  });

  it("adds up money in, spent and kept, with where each came from", () => {
    const ledger: Ledger = {
      sales: [
        { id: "a", at: "2026-11-24T10:00:00Z", name: "Ada", item: "Knotless braids", totalKobo: 2_000_000, payments: [{ at: "2026-11-24T10:00:00Z", kobo: 2_000_000, method: "cash" }] },
        { id: "b", at: "2026-11-25T08:00:00Z", name: "Bisi", item: "Cornrows", totalKobo: 800_000, payments: [{ at: "2026-11-25T08:00:00Z", kobo: 500_000, method: "transfer" }] },
        { id: "c", at: "2026-11-10T08:00:00Z", name: "Old", item: "Cornrows", totalKobo: 100_000, payments: [{ at: "2026-11-10T08:00:00Z", kobo: 100_000, method: "cash" }] },
      ],
      expenses: [{ id: "e", at: "2026-11-24T12:00:00Z", kind: "Products", kobo: 300_000 }],
      regular: [{ id: "r", kind: "Helper", kobo: 500_000, every: "week", from: "2026-11-21T10:00:00Z" }],
    };
    const from = weekStart(now);
    const m = moneyBetween(ledger, [{ at: "2026-11-23T09:00:00Z", kobo: 800_000, name: "Ada", item: "Knotless braids" }], from, new Date(from.getTime() + 7 * 86_400_000));
    expect(m.inKobo).toBe(3_300_000);
    expect(m.came.find((l) => l.source === "auto")?.kobo).toBe(800_000);
    expect(m.spentKobo).toBe(800_000);
    expect(m.keptKobo).toBe(2_500_000);
    expect(m.best?.service).toBe("Knotless braids");
    expect(m.topCustomer?.name).toBe("Ada");
    expect(owedList(ledger)).toEqual([{ sale: ledger.sales[1], owedKobo: 300_000 }]);
  });

  it("counts a deposit the owner took with cash or transfers, on the day it was paid", () => {
    const from = weekStart(now);
    const to = new Date(from.getTime() + 7 * 86_400_000);
    const deposits = depositsOf([
      { depositPaidKobo: 1_000_000, depositPaidAt: "2026-11-24T09:00:00Z", depositMethod: "transfer", createdAt: "2026-11-01T09:00:00Z", firstName: "Ada", service: "Makeup" },
      { depositPaidKobo: 500_000, depositMethod: "pay_link", depositPaidAt: "2026-11-24T10:00:00Z", createdAt: "2026-11-24T10:00:00Z", firstName: "Ayo", service: "Makeup" },
      { createdAt: "2026-11-24T10:00:00Z", firstName: "None", service: "Makeup" },
    ]);
    expect(deposits).toHaveLength(2);
    const m = moneyBetween({ sales: [], expenses: [], regular: [] }, deposits, from, to);
    expect(m.came.find((l) => l.label === "Transfers and card")?.kobo).toBe(1_000_000);
    expect(m.came.find((l) => l.source === "auto")?.kobo).toBe(500_000);
    expect(m.inKobo).toBe(1_500_000);
  });

  it("writes reminders and WhatsApp links", () => {
    expect(reminderText("balance", { first: "Bisi", business: "Ada's", dueKobo: 300_000 })).toContain("₦3,000 balance");
    expect(waLink("0803 123 4567", "Hi")).toBe("https://wa.me/2348031234567?text=Hi");
    expect(waLink(undefined, "Hi")).toBeNull();
  });
  it("splits the week day by day, adding up to the week (Marilkay, 14–18 Dec 2026)", () => {
    const from = new Date("2026-12-13T23:00:00Z"); // Monday 14 Dec, 00:00 WAT
    const to = new Date("2026-12-18T23:00:00Z"); // the end of Friday
    const ledger: Ledger = {
      sales: [
        { id: "s", at: "2026-12-17T14:48:00Z", name: "Tofunmi", item: "Soft glam", totalKobo: 8_100_000, payments: [
          { at: "2026-12-17T14:48:00Z", kobo: 3_200_000, method: "transfer" },
          { at: "2026-12-17T18:03:00Z", kobo: 4_900_000, method: "transfer" },
        ] },
      ],
      expenses: [
        { id: "e1", at: "2026-12-14T19:34:00Z", kind: "Light / fuel", kobo: 350_000 },
        { id: "e2", at: "2026-12-16T22:38:00Z", kind: "Transport", kobo: 1_200_000 }, // 11:38pm WAT: still Wednesday
        { id: "e3", at: "2026-12-18T10:55:00Z", kind: "Transport", kobo: 2_400_000 },
      ],
      regular: [{ id: "r", kind: "Data", kobo: 500_000, every: "week", from: "2026-12-01T10:00:00Z" }], // Tuesdays
    };
    const deposits = depositsOf([
      { depositPaidKobo: 1_800_000, depositPaidAt: "2026-12-14T20:53:00Z", depositMethod: "pay_link", createdAt: "x", firstName: "Tofunmi", service: "Soft glam" },
      { depositPaidKobo: 700_000, depositPaidAt: "2026-12-16T20:56:00Z", depositMethod: "transfer", createdAt: "x", firstName: "Aisha", service: "Photo editing" },
    ]);
    const days = moneyByDay(ledger, deposits, from, to);
    expect(days.map((d) => d.day)).toEqual(["2026-12-14", "2026-12-15", "2026-12-16", "2026-12-17", "2026-12-18"]);
    expect(days.map((d) => d.inKobo)).toEqual([1_800_000, 0, 700_000, 8_100_000, 0]);
    expect(days.map((d) => d.spentKobo)).toEqual([350_000, 500_000, 1_200_000, 0, 2_400_000]);
    expect(days[0].entries[0]).toMatchObject({ kind: "out", label: "Light / fuel" });
    expect(days[0].entries[1]).toMatchObject({ kind: "in", label: "Tofunmi", sub: "Deposit · Soft glam · Payment link" });
    expect(days[1].entries).toEqual([expect.objectContaining({ kind: "out", label: "Data", sub: "Every week" })]);
    expect(days[3].entries.map((e) => e.sub)).toEqual(["Soft glam · Transfer", "Soft glam · Transfer"]);
    const week = moneyBetween(ledger, deposits, from, to);
    expect(days.reduce((n, d) => n + d.inKobo, 0)).toBe(week.inKobo);
    expect(days.reduce((n, d) => n + d.spentKobo, 0)).toBe(week.spentKobo);
    expect(days[4].keptKobo).toBe(-2_400_000);
  });
});
