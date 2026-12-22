import { describe, expect, it } from "vitest";
import { assistantName, cleanAssistantName } from "./assistant-name";

describe("the assistant's name", () => {
  it("is Spark until the owner names it", () => {
    expect(assistantName({})).toBe("Spark");
    expect(assistantName({ assistantName: "Ada" })).toBe("Ada");
  });

  it("takes names in any language, tidied, the same as the database", () => {
    expect(cleanAssistantName("  Mama   Ada ")).toBe("Mama Ada");
    expect(cleanAssistantName("Ọlá")).toBe("Ọlá");
    expect(cleanAssistantName("T'Challa-Jo")).toBe("T'Challa-Jo");
  });

  it("goes back to Spark when empty or Spark", () => {
    expect(cleanAssistantName("")).toBe("");
    expect(cleanAssistantName("spark")).toBe("");
  });

  it("takes any name the owner wants", () => {
    for (const ok of ["J", "Ada 2.0 ✨", "😀Ada", "-Ada-", "Mummy's helper", "Aunty B. (my PA)"]) expect(cleanAssistantName(ok)).toBe(ok);
  });

  it("refuses only links, phone numbers and very long names", () => {
    for (const bad of ["Abcdefghijklmnopqrstuvwxy", "usetikka.com", "www.ada", "ada@mail", "Call 08031234567"]) expect(cleanAssistantName(bad)).toBeNull();
  });
});
