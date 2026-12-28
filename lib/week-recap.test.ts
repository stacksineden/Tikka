import { describe, expect, it } from "vitest";
import type { Ledger } from "./ledger";
import { recapWeek, weekRecap } from "./week-recap";

const sale = (id: string, at: string, kobo: number, item = "Soft glam") => ({ id, at, name: "Ada", item, totalKobo: kobo, payments: [{ at, kobo, method: "cash" as const }] });
const ledger: Ledger = {
  sales: [sale("a", "2026-12-16T10:00:00Z", 100_000), sale("b", "2026-12-21T10:00:00Z", 2_000_000), sale("c", "2026-12-27T21:30:00Z", 500_000, "Lashes"), sale("d", "2026-12-28T09:00:00Z", 900_000)],
  expenses: [{ id: "e", at: "2026-12-23T10:00:00Z", kind: "Transport", kobo: 300_000 }],
  regular: [],
};
const day = (iso: string) => recapWeek(new Date(iso)).from.toISOString();

describe("Your week on Money", () => {
  it("changes on Sunday at 7pm WAT and stays until the next one", () => {
    expect(day("2026-12-27T17:59:59Z")).toBe("2026-12-13T23:00:00.000Z"); // Sun 6:59pm: 14 to 20 Dec
    expect(day("2026-12-27T18:00:00Z")).toBe("2026-12-20T23:00:00.000Z"); // Sun 7pm: 21 to 27 Dec
    expect(day("2026-12-28T08:00:00Z")).toBe("2026-12-20T23:00:00.000Z");
    expect(day("2027-01-03T17:59:59Z")).toBe("2026-12-20T23:00:00.000Z");
    expect(day("2027-01-03T18:00:00Z")).toBe("2026-12-27T23:00:00.000Z");
  });
  it("adds up that week only, late Sunday included", () => {
    expect(weekRecap(ledger, [{ at: "2026-12-22T10:00:00Z", kobo: 1_000_000, name: "Bisi", item: "Soft glam" }], new Date("2026-12-28T10:00:00Z"))).toEqual({ dates: "21 to 27 December", inKobo: 3_500_000, spentKobo: 300_000, keptKobo: 3_200_000, best: "Soft glam" });
    expect(weekRecap(ledger, [], new Date("2027-01-03T18:00:00Z"))).toMatchObject({ dates: "28 December to 3 January", inKobo: 900_000 });
  });
  it("is left out when nothing was recorded", () => {
    expect(weekRecap(ledger, [], new Date("2027-01-12T10:00:00Z"))).toBeNull();
  });
});
