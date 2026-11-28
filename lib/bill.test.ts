import { describe, expect, it } from "vitest";
import { billLine, bookingBill } from "./bill";

describe("a booking's bill", () => {
  it("before the visit: price and deposit", () => {
    const b = bookingBill({ priceKobo: 1_600_000, depositPaidKobo: 1_000_000 });
    expect(b).toEqual({ totalKobo: 1_600_000, paidKobo: 1_000_000, leftKobo: 600_000 });
    expect(billLine(b)).toBe("₦16,000 · ₦10,000 paid · ₦6,000 left");
    expect(billLine(bookingBill({ priceKobo: 1_600_000, depositPaidKobo: 1_600_000 }))).toBe("Paid in full · ₦16,000");
    expect(billLine(bookingBill({ priceKobo: 1_600_000 }))).toBe("₦16,000 · nothing paid yet");
    expect(billLine(bookingBill({ priceKobo: null, depositPaidKobo: 500_000 }))).toBe("₦5,000 paid · no price yet");
    expect(billLine(bookingBill({}))).toBe("No price yet");
  });

  it("after the visit: the sale plus the deposit", () => {
    const sale = { id: "s1", totalKobo: 800_000, payments: [{ at: "", kobo: 400_000, method: "cash" as const }] };
    const b = bookingBill({ priceKobo: 400_000, depositPaidKobo: 800_000 }, sale);
    expect(b).toEqual({ totalKobo: 1_600_000, paidKobo: 1_200_000, leftKobo: 400_000, saleId: "s1" });
    expect(billLine(b)).toBe("₦16,000 · ₦12,000 paid · ₦4,000 left");
  });

  it("a deposit that doesn't count towards the bill", () => {
    expect(bookingBill({ priceKobo: 1_000_000, depositPaidKobo: 200_000, depositCounts: false }).leftKobo).toBe(1_000_000);
  });
});
