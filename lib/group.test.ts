import { describe, expect, it } from "vitest";
import { cleanPeople, groupSum, groupWords, withGroupWords } from "./group";

describe("a group at an agreed price each", () => {
  it("says it plainly", () => {
    expect(groupWords(4, 2_000_000)).toBe("4 people × ₦20,000");
    expect(groupWords(1, 2_000_000)).toBe("");
    expect(groupSum(4, 2_000_000)).toBe("4 × ₦20,000 = ₦80,000");
  });
  it("replaces earlier words and keeps what was added", () => {
    expect(withGroupWords(undefined, 4, 2_000_000)).toBe("4 people × ₦20,000");
    expect(withGroupWords("4 people × ₦20,000 + Lashes", 5, 1_800_000)).toBe("5 people × ₦18,000 + Lashes");
    expect(withGroupWords("4 people × ₦20,000 + Lashes", 1, 2_000_000)).toBe("Lashes");
    expect(withGroupWords("4 people × ₦20,000", 1, 2_000_000)).toBeUndefined();
  });
  it("keeps people between 1 and 50", () => {
    expect(cleanPeople("4")).toBe(4);
    expect(cleanPeople(0)).toBe(1);
    expect(cleanPeople(500)).toBe(50);
    expect(cleanPeople("x")).toBe(1);
  });
});
