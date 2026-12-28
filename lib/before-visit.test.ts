import { describe, expect, it } from "vitest";
import { BEFORE_MAX, beforeLines, beforeRows, readyBefore } from "./before-visit";
import { presetRules } from "./presets";

describe("ready-made notes", () => {
  it("fit the service", () => {
    expect(readyBefore("Soft glam")[0]).toBe("Clean, bare face: no makeup or heavy cream");
    expect(readyBefore("Bridal makeup")).toContain("Eat something before we start");
    expect(readyBefore("Knotless braids").join()).toMatch(/washed.*extensions/);
    expect(readyBefore("Lash refill").join()).toMatch(/new set/);
    expect(readyBefore("Acrylic refill").join()).not.toMatch(/polish/);
    expect(readyBefore("Gel polish").join()).toMatch(/old gel/);
    expect(readyBefore("Locs retwist").join()).not.toMatch(/old braids/);
  });
  it("cover both parts of a double service", () => {
    expect(readyBefore("Makeup and gele").join()).toMatch(/bare face.*gele/);
    expect(readyBefore("Manicure and pedicure").join()).toMatch(/old gel.*slippers/);
  });
  it("say nothing where nothing fits", () => {
    for (const s of ["Makeup class (one-on-one)", "Gel or acrylic removal", "Lash removal", "Consultation"]) expect(readyBefore(s)).toEqual([]);
  });
  it("always fit in the box", () => {
    for (const s of ["Bridal makeup and gele", "Makeup and gele", "Manicure and pedicure", "Facial and massage"]) expect(readyBefore(s).join("\n").length).toBeLessThanOrEqual(BEFORE_MAX);
  });
});

it("one row per service, the owner's note kept apart from ours", () => {
  const rows = beforeRows([{ name: "Soft glam" }, { name: "Soft Glam " }, { name: "Gele" }], { gele: "" });
  expect(rows.map((r) => [r.service, r.own])).toEqual([["Soft glam", null], ["Gele", ""]]);
});

it("the pass shows the note and the lateness rule, but not when they go to the client", () => {
  const rules = presetRules("both", false);
  expect(beforeLines("- Bare face\n\n- Loose top", rules, false)).toEqual({ lines: ["Bare face", "Loose top"], late: rules[0] });
  expect(beforeLines(null, rules, true)).toEqual({ lines: [], late: null });
});
