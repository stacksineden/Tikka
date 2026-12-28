import { afterEach, describe, expect, it, vi } from "vitest";
import * as features from "./features";

// Hidden features (lib/features.ts, 28 Dec 2026): one word brings each back, so both ways must keep working.
const SWITCHES = ["LIMITED_OFFERS", "PREPAID_VISITS", "YOUR_CIRCLE", "TEAM_PAY", "BEST_DAYS"] as const;
const load = async (on: boolean) => {
  vi.resetModules();
  vi.doMock("./features", () => ({ ...features, ...Object.fromEntries(SWITCHES.map((k) => [k, on])) }));
  const [{ PLUS_FEATURES, PLUS_COMPARE }, { plusReminderText }] = await Promise.all([import("./plus"), import("./plus-reminder")]);
  return { list: PLUS_FEATURES.join("\n"), rows: PLUS_COMPARE.flatMap((g) => g.rows.map((r) => r[0])), push: plusReminderText("last_day", 2).body };
};
afterEach(() => vi.doUnmock("./features"));

describe("hidden features", () => {
  it("leave the pricing lists and the reminder when off", async () => {
    const x = await load(false);
    expect(x.list).not.toMatch(/limited offers|prepaid|circle|schedules and pay/i);
    expect(x.rows.join("\n")).not.toMatch(/limited offers|prepaid|circle|best days|schedules and pay/i);
    expect(x.push).toBe("Renew to keep Spark's full list and your loyalty card going.");
  });
  it("come back with their switch", async () => {
    const x = await load(true);
    expect(x.list).toMatch(/Limited offers[\s\S]*Prepaid visits[\s\S]*Staff schedules and pay[\s\S]*Vendor circle/);
    expect(x.rows).toEqual(expect.arrayContaining(["Limited offers", "Prepaid visits", "Best days and services", "Staff schedules and pay", "Vendor circle"]));
    expect(x.push).toContain("your offers and your loyalty card");
    expect(x.push).toContain("You still have 2 offers to use");
  });
});
