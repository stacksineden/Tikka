import { describe, expect, it } from "vitest";
import { namesLine, topPrice } from "./deposit-list";

describe("deposit lists", () => {
  it("names read like a sentence, then 'and N more'", () => {
    expect(namesLine(["Soft glam"])).toBe("Soft glam");
    expect(namesLine(["Soft glam", "Gele"])).toBe("Soft glam and Gele");
    expect(namesLine(["A", "B", "C"])).toBe("A, B and C");
    expect(namesLine(["A", "B", "C", "D", "E"])).toBe("A, B, C and 2 more");
  });
  it("a service with choices shows its dearest", () => {
    expect(topPrice({ price: 20000 })).toBe(20000);
    expect(topPrice({ price: 15000, options: [{ price: 15000 }, { price: 25000 }] })).toBe(25000);
    expect(topPrice({ price: null })).toBe(0);
  });
});
