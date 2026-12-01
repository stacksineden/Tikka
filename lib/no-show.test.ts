import { describe, expect, it } from "vitest";
import { countNoShows, noShowRuleText, paysInFull } from "./no-show";

const now = new Date("2026-12-01T12:00:00Z");
const b = (phone: string, status: string, startsAt: string) => ({ phone, status, startsAt });
const list = [
  b("+2348030000001", "no_show", "2026-11-20T10:00:00Z"),
  b("+2348030000001", "no_show", "2026-10-01T10:00:00Z"),
  b("+2348030000001", "arrived", "2026-11-25T10:00:00Z"),
  b("+2348030000002", "no_show", "2026-11-10T10:00:00Z"),
  b("+2348030000002", "no_show", "2025-10-01T10:00:00Z"),
];

describe("no-show protection", () => {
  it("counts missed bookings in the last 12 months for that number", () => {
    expect(countNoShows(list, "+2348030000001", now)).toBe(2);
    expect(countNoShows(list, "+2348030000002", now)).toBe(1);
    expect(countNoShows(list, undefined, now)).toBe(0);
  });
  it("stops counting the ones before the owner forgave them", () => {
    expect(countNoShows(list, "+2348030000001", now, "2026-11-01T00:00:00Z")).toBe(1);
    expect(countNoShows(list, "+2348030000001", now, "2026-11-30T00:00:00Z")).toBe(0);
  });
  it("pays in full at the limit, only while the rule is on", () => {
    expect(paysInFull(undefined, 2)).toBe(true);
    expect(paysInFull(undefined, 1)).toBe(false);
    expect(paysInFull({ on: true, limit: 1 }, 1)).toBe(true);
    expect(paysInFull({ on: false, limit: 2 }, 5)).toBe(false);
  });
  it("words the rule", () => {
    expect(noShowRuleText(2)).toBe("Anyone who has missed 2 bookings pays in full to book again");
    expect(noShowRuleText(1)).toBe("Anyone who has missed a booking pays in full to book again");
  });
});
