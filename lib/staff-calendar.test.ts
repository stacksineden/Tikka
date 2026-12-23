import { describe, expect, it } from "vitest";
import { clashOf, cleanPersonName, whoIsFree, type Slot } from "./staff-calendar";

const at = (h: number, m = 0) => new Date(Date.UTC(2026, 11, 26, h - 1, m)).toISOString();
const slot = (id: string, personId: string | undefined, from: number, to: number, status = "booked"): Slot => ({ id, personId, startsAt: at(from), endsAt: at(to), firstName: id, service: "Braids", status });
const bisi = { id: "p1", name: "Bisi" };
const tola = { id: "p2", name: "Tola" };

describe("who is free", () => {
  const all = [slot("Ada", "p1", 14, 16), slot("Kemi", "p2", 16, 17), slot("Ngozi", undefined, 14, 15)];
  it("puts free people first and says what the others have", () => {
    const r = whoIsFree([bisi, tola], at(14), at(15), all);
    expect(r.map((x) => [x.person.name, x.clash?.firstName ?? null])).toEqual([["Tola", null], ["Bisi", "Ada"]]);
  });
  it("doesn't count a booking right before or after", () => {
    expect(clashOf("p1", at(16), at(17), all)).toBeNull();
    expect(clashOf("p1", at(13), at(14), all)).toBeNull();
  });
  it("doesn't count the booking itself, cancelled ones or no-shows", () => {
    expect(clashOf("p1", at(14), at(16), all, "Ada")).toBeNull();
    expect(clashOf("p1", at(14), at(16), [slot("a", "p1", 14, 15, "cancelled"), slot("b", "p1", 14, 15, "no_show")])).toBeNull();
    expect(clashOf("p1", at(14), at(16), [slot("a", "p1", 14, 15, "arrived")])?.id).toBe("a");
  });
  it("gives the earliest of several", () => {
    expect(clashOf("p1", at(9), at(18), [slot("late", "p1", 15, 16), slot("early", "p1", 10, 11)])?.id).toBe("early");
  });
});

describe("names", () => {
  it("tidies spaces and keeps 2 to 30 characters", () => {
    expect(cleanPersonName("  Bisi   A ")).toBe("Bisi A");
    expect(cleanPersonName("B")).toBeNull();
    expect(cleanPersonName("x".repeat(31))).toBeNull();
    expect(cleanPersonName(null)).toBeNull();
  });
});
