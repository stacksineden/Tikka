import { describe, expect, it } from "vitest";
import { groupIdeas, groupNameProblem, MAX_GROUPS, serviceForGroup } from "./work-groups";

describe("groupIdeas", () => {
  it("starts with the first trade and never repeats", () => {
    expect(groupIdeas(["makeup", "gele"])).toEqual(["Bridal", "Owambe", "Birthdays", "Soft glam", "Photoshoot", "Bridal gele", "Groups"]);
  });
  it("stops at the collections limit", () => {
    expect(groupIdeas(["makeup", "hair", "nails", "photo"]).length).toBe(MAX_GROUPS);
  });
});

describe("serviceForGroup", () => {
  const services = [{ name: "Bridal makeup" }, { name: "Soft glam", group: "Owambe" }, { name: "Wedding photography" }];
  it("matches a word in the service's name", () => {
    expect(serviceForGroup("Bridal", services)).toBe("Bridal makeup");
    expect(serviceForGroup("Weddings", services)).toBe("Wedding photography");
  });
  it("falls back to the service's group", () => {
    expect(serviceForGroup("Owambe", services)).toBe("Soft glam");
  });
  it("leaves it empty when nothing fits", () => {
    expect(serviceForGroup("Kids", services)).toBeUndefined();
  });
});

describe("groupNameProblem", () => {
  it("wants a short, new name", () => {
    expect(groupNameProblem("B", [])).toMatch(/name/);
    expect(groupNameProblem("bridal", ["Bridal"])).toMatch(/already/);
    expect(groupNameProblem("Bridal", [])).toBeNull();
  });
});
