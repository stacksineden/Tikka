import { beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
vi.mock("./data", () => ({ isDbId: () => false, memberBusinessId: async () => null }));
vi.mock("./ledger-db", () => ({}));
import { moneyByDay, spentAt } from "./ledger";
import { addExpense, editExpense, getLedger } from "./ledger-data";
import { watParts } from "./bookings";

const now = new Date("2026-12-26T21:00:00Z"); // 10pm in Lagos

describe("When did you spend it?", () => {
  it("counts today now, an earlier day at noon", () => {
    expect(spentAt("2026-12-26", now)).toBe(now.toISOString());
    expect(spentAt("2026-12-24", now)).toBe("2026-12-24T11:00:00.000Z");
  });
  it("refuses a day ahead, over a year back, or that isn't one", () => {
    for (const d of ["2026-12-27", "2025-12-25", "2026-02-31", "", "yesterday"]) expect(spentAt(d, now)).toBeNull();
    expect(spentAt("2025-12-26", now)).not.toBeNull();
  });
  it("uses Lagos's day just after midnight", () => {
    expect(spentAt("2026-12-27", new Date("2026-12-26T23:30:00Z"))).not.toBeNull();
  });
});

describe("the demo's ledger", () => {
  let user: { id: string; role: "owner" };
  beforeEach(() => void (user = { id: `t-${Math.random()}`, role: "owner" }));
  it("puts it on its day in Money, and Change can move it", async () => {
    expect(await addExpense(user, { kind: "Light / fuel", naira: 15_000, day: "2026-12-24" }, now)).toBe(true);
    expect(await addExpense(user, { kind: "Data", naira: 1, day: "2026-12-28" }, now)).toBe(false);
    const days = moneyByDay(await getLedger(user), [], new Date("2026-12-23T23:00:00Z"), new Date("2026-12-26T23:00:00Z"));
    expect(days.map((d) => [d.day, d.spentKobo])).toEqual([["2026-12-24", 1_500_000], ["2026-12-25", 0], ["2026-12-26", 0]]);
    const e = (await getLedger(user)).expenses[0];
    const today = watParts(new Date()).day;
    expect(await editExpense(user, "once", e.id, { kind: "Light / fuel", naira: 16_000, day: today })).toBe(true);
    const moved = (await getLedger(user)).expenses[0];
    expect([watParts(moved.at).day, moved.kobo]).toEqual([today, 1_600_000]);
    await editExpense(user, "once", e.id, { kind: "Transport", naira: 5 });
    expect((await getLedger(user)).expenses[0].at).toBe(moved.at);
  });
});
