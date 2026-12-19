import { describe, expect, it } from "vitest";
import { CHRISTMAS, inWindow, lastDayLabel, saleLive, STUDIO_SALE } from "./promo";

describe("promo", () => {
  it("the sale's last day is 3 January", () => {
    expect(lastDayLabel(CHRISTMAS.until)).toBe("3 January");
  });

  it("is on until midnight WAT at the end of 3 January", () => {
    expect(inWindow(CHRISTMAS, new Date("2027-01-03T22:59:00Z"))).toBe(true);
    expect(inWindow(CHRISTMAS, new Date("2027-01-03T23:00:00Z"))).toBe(false);
    expect(inWindow(CHRISTMAS, new Date("2026-12-09T22:00:00Z"))).toBe(false);
    expect(saleLive({ endsAt: CHRISTMAS.until }, new Date("2026-12-24T12:00:00Z"))).toBe(true);
    expect(saleLive(null)).toBe(false);
  });

  it("ends Studio's offer on 21 December, the hat stays until 4 January", () => {
    expect(lastDayLabel(STUDIO_SALE.endsAt)).toBe("20 December");
    expect(saleLive(STUDIO_SALE, new Date("2026-12-20T22:59:00Z"))).toBe(true);
    expect(saleLive(STUDIO_SALE, new Date("2026-12-20T23:00:00Z"))).toBe(false);
    expect(inWindow(CHRISTMAS, new Date("2026-12-25T12:00:00Z"))).toBe(true);
  });
});
