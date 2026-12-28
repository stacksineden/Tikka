import { expect, it } from "vitest";
import { beforeLines, beforeNotes } from "./before-visit";
import { presetRules } from "./presets";

it("one note with every service it's for, and the services still without one", () => {
  const services = [{ name: "Soft glam" }, { name: "Soft Glam " }, { name: "Full glam" }, { name: "Gele" }, { name: "Lashes" }];
  expect(beforeNotes(services, { "soft glam": "Bare face", "full glam": "Bare face", gele: "" })).toEqual({
    notes: [{ notes: "Bare face", services: ["Soft glam", "Full glam"] }],
    without: ["Gele", "Lashes"],
  });
});

it("suggests nothing", () => {
  expect(beforeNotes([{ name: "Bridal makeup" }], {})).toEqual({ notes: [], without: ["Bridal makeup"] });
});

it("the pass shows the note and the lateness rule, but not when they go to the client", () => {
  const rules = presetRules("both", false);
  expect(beforeLines("- Bare face\n\n- Loose top", rules, false)).toEqual({ lines: ["Bare face", "Loose top"], late: rules[0] });
  expect(beforeLines(null, rules, true)).toEqual({ lines: [], late: null });
});
