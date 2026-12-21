import { describe, expect, it } from "vitest";
import { billLine, bookingBill, looksLikePayment, openBookingFor, paidUpByDeposit, takenOn } from "./bill";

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
    expect(b).toEqual({ totalKobo: 1_600_000, paidKobo: 1_200_000, leftKobo: 400_000, saleId: "s1", sale: { totalKobo: 800_000, paidKobo: 400_000, item: "" } });
    expect(billLine(b)).toBe("₦16,000 · ₦12,000 paid · ₦4,000 left");
  });

  it("a deposit that doesn't count towards the bill", () => {
    expect(bookingBill({ priceKobo: 1_000_000, depositPaidKobo: 200_000, depositCounts: false }).leftKobo).toBe(1_000_000);
  });
});

describe("money taken on a day", () => {
  it("counts payments and deposits paid that day, by how", () => {
    const isDay = (iso: string) => iso.startsWith("2026-11-28");
    const sales = [{ payments: [{ at: "2026-11-28T10:00:00Z", kobo: 600_000, method: "pay_link" as const }, { at: "2026-11-27T10:00:00Z", kobo: 100_000, method: "cash" as const }] }];
    const bookings = [
      { depositPaidKobo: 1_000_000, depositPaidAt: "2026-11-28T05:12:00Z", depositMethod: "pay_link", createdAt: "2026-11-27T00:00:00Z" },
      { depositPaidKobo: 500_000, depositPaidAt: "2026-11-28T09:00:00Z", depositMethod: null, createdAt: "2026-11-28T09:00:00Z" },
      { depositPaidKobo: 800_000, depositPaidAt: "2026-11-27T20:20:00Z", depositMethod: "pay_link", createdAt: "2026-11-27T00:00:00Z" },
    ];
    expect(takenOn(isDay, sales, bookings)).toEqual({ totalKobo: 2_100_000, by: { pay_link: 1_600_000, online: 500_000 } });
  });
});

describe("the price list for Add to bill", () => {
  it("each service at its price (options: the first), leaving out ones without a price", async () => {
    const { billServices } = await import("./bill");
    expect(billServices([{ name: "Soft glam", price: 25_000 }, { name: "Bridal", price: null, options: [{ price: 80_000 }, { price: 120_000 }] }, { name: "Consultation", price: null }])).toEqual([
      { label: "Soft glam", naira: 25_000 },
      { label: "Bridal", naira: 80_000 },
    ]);
  });
});

describe("paid up before the visit (Arrived finishes it)", () => {
  it("a deposit that covers the price", () => {
    // Aisha at Maril kay: ₦7,000 sent, total changed to ₦7,000.
    expect(paidUpByDeposit({ priceKobo: 700000, depositPaidKobo: 700000 })).toBe(true);
    expect(paidUpByDeposit({ priceKobo: 700000, depositPaidKobo: 900000 })).toBe(true);
  });
  it("marked paid in full", () => {
    expect(paidUpByDeposit({ priceKobo: 2000000, depositPaidKobo: 500000, paidInFull: true })).toBe(true);
  });
  it("money still to take, no price, or a deposit that doesn't count", () => {
    expect(paidUpByDeposit({ priceKobo: 1000000, depositPaidKobo: 500000 })).toBe(false);
    expect(paidUpByDeposit({ priceKobo: null, depositPaidKobo: 500000 })).toBe(false);
    expect(paidUpByDeposit({ priceKobo: 500000, depositPaidKobo: 500000, depositCounts: false })).toBe(false);
  });
});

describe("a payment that belongs to a booking (21 Dec 2026)", () => {
  it("Add to bill spots payment words, not services", () => {
    for (const t of ["Balance", "balance", "Balac", "Bal", "Deposit", "Paid 10k", "Payment", "Transfer", "Cash", "the rest"]) expect(looksLikePayment(t), t).toBe(true);
    for (const t of ["Lashes", "Balayage", "2 extra photos", "Gele tying"]) expect(looksLikePayment(t), t).toBe(false);
  });

  const lois = { id: "bk1", phone: "+2348160000543", firstName: "Lois", service: "Soft glam makeup", startsAt: "2026-12-21T10:00:00Z", status: "arrived", priceKobo: 2_000_000, depositPaidKobo: 1_000_000, depositCounts: true };
  const today = (iso: string) => iso.startsWith("2026-12-21");

  it("finds their booking today with money left", () => {
    expect(openBookingFor("+2348160000543", [lois], () => false, today)).toEqual({ bookingId: "bk1", name: "Lois", service: "Soft glam makeup", startsAt: lois.startsAt, leftKobo: 1_000_000 });
  });

  it("not once it's marked paid, nothing's left, it's another number, another day or cancelled", () => {
    expect(openBookingFor(lois.phone, [lois], () => true, today)).toBeNull();
    expect(openBookingFor(lois.phone, [{ ...lois, depositPaidKobo: 2_000_000 }], () => false, today)).toBeNull();
    expect(openBookingFor("+2348160000999", [lois], () => false, today)).toBeNull();
    expect(openBookingFor(lois.phone, [{ ...lois, startsAt: "2026-12-22T10:00:00Z" }], () => false, today)).toBeNull();
    expect(openBookingFor(lois.phone, [{ ...lois, status: "cancelled" }], () => false, today)).toBeNull();
    expect(openBookingFor(lois.phone, [{ ...lois, priceKobo: null }], () => false, today)).toBeNull();
    expect(openBookingFor(undefined, [lois], () => false, today)).toBeNull();
  });
});
