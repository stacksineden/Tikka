import { describe, expect, it } from "vitest";
import { billLine, bookingBill, freeWithTikka, moneyOffReward, paidUpByDeposit } from "./bill";
import { tomorrowText } from "./jobs";

const free = { claimId: "c1", priceKobo: 0, paidInFull: true };
const sale = (totalKobo: number, paid = 0) => ({ id: "s1", totalKobo, item: "Soft glam", payments: paid ? [{ at: "2026-12-27T14:00:00Z", kobo: paid, method: "cash" as const }] : [] });

describe("a visit covered by a free reward", () => {
  it("has nothing to pay, before and after it's finished", () => {
    expect(freeWithTikka(free)).toBe(true);
    expect(bookingBill(free)).toMatchObject({ totalKobo: 0, leftKobo: 0, free: true });
    expect(billLine(bookingBill(free))).toBe("Free with their reward · nothing to pay");
    expect(billLine(bookingBill(free, sale(0)))).toBe("Free with their reward · nothing to pay");
    // They're here finishes it in the same tap.
    expect(paidUpByDeposit(free)).toBe(true);
  });
  it("is a normal bill without a Tikka, at a price, or not said to be free", () => {
    expect(freeWithTikka({ ...free, claimId: undefined })).toBe(false);
    expect(freeWithTikka({ ...free, priceKobo: 2_600_000, paidInFull: false })).toBe(false);
    expect(freeWithTikka({ ...free, paidInFull: false })).toBe(false);
    expect(billLine(bookingBill({ claimId: "c1", priceKobo: 2_600_000 }))).toBe("₦26,000 · nothing paid yet");
  });
  it("owes what was added after it was finished", () => {
    const b = bookingBill(free, sale(500_000));
    expect(b.free).toBeUndefined();
    expect(b.leftKobo).toBe(500_000);
  });
  it("keeps money out of the reminder", () => {
    const t = (leftKobo: number) => tomorrowText({ name: "Joy", business: "Glow", service: "Soft glam", startsAt: "2026-12-27T13:30:00Z", leftKobo });
    expect(t(bookingBill(free).leftKobo)).not.toMatch(/₦/);
    expect(t(2_600_000)).toMatch(/₦26,000/);
  });
});

describe("rewards that are money off", () => {
  it("are never asked about", () => {
    for (const r of ["₦5,000 off any makeup", "20% off braids", "₦5k off", "10 % off"]) expect(moneyOffReward(r)).toBe(true);
    for (const r of ["Free Christmas glam, photos + content video", "Free lashes", "Free trim with ₦10,000 spend", "Free day off treatment"]) expect(moneyOffReward(r)).toBe(false);
  });
});
