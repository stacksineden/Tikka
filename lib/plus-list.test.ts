import { describe, expect, it } from "vitest";
import { fitting } from "./client-files";
import { planOf, PLUS_COMPARE, PLUS_FEATURES, PRO_FEATURES, SPACE_BYTES } from "./plus";

describe("the Tikka Plus list", () => {
  it("stays short enough to read at a glance", () => {
    expect(PLUS_FEATURES.length).toBeLessThanOrEqual(11);
    for (const f of PLUS_FEATURES) expect(f.split(" ").length, f).toBeLessThanOrEqual(10);
  });
  it("only promises AI once there is AI", () => {
    expect([...PLUS_FEATURES, ...PLUS_COMPARE.flatMap((g) => g.rows.map((r) => r.what))].join(" ")).not.toMatch(/\bAI\b/);
  });
  it("marks Spark's messages as coming, never as something they get today", () => {
    expect(PLUS_COMPARE.flatMap((g) => g.rows).filter((r) => r.soon).map((r) => r.what)).toEqual(["Messages a month"]);
    expect([...PLUS_FEATURES, ...PRO_FEATURES].join(" ")).not.toMatch(/Spark/);
  });
  it("gives Free no space for files and no Spark", () => {
    const free = (what: string) => PLUS_COMPARE.flatMap((g) => g.rows).find((r) => r.what === what)?.cells[0];
    expect([SPACE_BYTES.free, free("Gallery for clients\u2019 photos and videos"), free("Space for clients\u2019 files"), free("Messages a month"), free("Smart business assistant")]).toEqual([0, false, false, false, false]);
  });
  it("compares each thing once, and Tikka Pro always has it", () => {
    const rows = PLUS_COMPARE.flatMap((g) => g.rows);
    expect(new Set(rows.map((r) => r.what)).size).toBe(rows.length);
    for (const { what, cells } of rows) expect(cells[2], what).toBeTruthy();
  });
});

describe("which plan a business is on", () => {
  const now = new Date("2027-01-04T12:00:00Z");
  const past = "2027-01-01T00:00:00Z";
  const soon = "2027-01-20T00:00:00Z";
  const later = "2027-02-20T00:00:00Z";
  it("is Pro while Pro lasts, then Plus for the days left, then Free", () => {
    expect(planOf({}, now)).toBe("free");
    expect(planOf({ plusUntil: soon }, now)).toBe("plus");
    expect(planOf({ plusUntil: later, proUntil: soon }, now)).toBe("pro");
    expect(planOf({ plusUntil: later, proUntil: past }, now)).toBe("plus");
    expect(planOf({ plusUntil: past, proUntil: soon }, now)).toBe("free");
  });
  it("lets in only the files that fit, and none when a smaller plan is already over", () => {
    const v = (bytes: number) => ({ bytes });
    expect(fitting([v(4e8), v(9e8), v(1e8)], 495e8, SPACE_BYTES.plus)).toEqual({ fit: [v(4e8), v(1e8)], left: 1 });
    expect(fitting([v(1)], 6e10, SPACE_BYTES.plus)).toEqual({ fit: [], left: 1 });
  });
});
