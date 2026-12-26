import { describe, expect, it } from "vitest";
import { PLUS_COMPARE, PLUS_FEATURES } from "./plus";

describe("the Tikka Plus list", () => {
  it("stays short enough to read at a glance", () => {
    expect(PLUS_FEATURES.length).toBeLessThanOrEqual(11);
    for (const f of PLUS_FEATURES) expect(f.split(" ").length, f).toBeLessThanOrEqual(10);
  });
  it("only promises AI once there is AI", () => {
    expect([...PLUS_FEATURES, ...PLUS_COMPARE.flatMap((g) => g.rows.map((r) => r[0]))].join(" ")).not.toMatch(/\bAI\b/);
  });
  it("compares each thing once, and Tikka Plus always has it", () => {
    const rows = PLUS_COMPARE.flatMap((g) => g.rows);
    expect(new Set(rows.map((r) => r[0])).size).toBe(rows.length);
    for (const [what, , plus] of rows) expect(plus, what).toBeTruthy();
  });
});
