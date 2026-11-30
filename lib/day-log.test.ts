import { describe, expect, it } from "vitest";
import { appointmentLine, dayTotals, eventText, type DayEvent } from "./day-log";

describe("the admin day log", () => {
  const events: DayEvent[] = [
    { at: "1", kind: "deposit", name: "Adeola", what: "Mobile Photography", kobo: 1_000_000, method: "pay_link" },
    { at: "2", kind: "sale_made", name: "Adeola", kobo: 1_000_000, linked_deposit: true },
    { at: "3", kind: "payment", name: "Adeola", kobo: 1_000_000, method: "pay_link", linked_deposit: true },
    { at: "4", kind: "sale_made", name: "Dammy", phone: "5703", what: "4 photos", kobo: 1_600_000 },
    { at: "5", kind: "payment", name: "Dammy", what: "4 photos", kobo: 1_200_000, method: "pay_link" },
    { at: "6", kind: "link_cancelled", name: "Dammy", kobo: 1_600_000 },
  ];

  it("counts each naira once, by how", () => {
    expect(dayTotals({ events, owed: [{ name: "Dammy", what: "", at: "", owed_kobo: 400_000 }] })).toEqual({ inKobo: 2_200_000, by: { pay_link: 2_200_000 }, owedKobo: 400_000 });
  });

  it("reads in plain words", () => {
    expect(eventText(events[0])).toBe("Adeola paid a ₦10,000 deposit by payment link · Mobile Photography");
    expect(eventText(events[3])).toBe("New sale: Dammy (…5703) · 4 photos · ₦16,000");
    expect(eventText(events[2])).toBe("Adeola paid ₦10,000 by payment link (counted as their deposit)");
    expect(eventText(events[5])).toBe("Payment link cancelled: ₦16,000 to Dammy");
  });

  it("an appointment's money", () => {
    const a = { id: "a", starts_at: "", name: "Lolade", service: "", status: "arrived", source: "owner", price_kobo: 400_000, deposit_kobo: 800_000, deposit_method: "pay_link", paid_in_full: false, sale_total_kobo: 800_000, sale_paid_kobo: 0 };
    expect(appointmentLine(a)).toBe("₦16,000 · ₦8,000 paid · ₦8,000 left");
    expect(appointmentLine({ ...a, sale_total_kobo: null, price_kobo: 1_600_000 })).toBe("₦16,000 · ₦8,000 paid · ₦8,000 left");
  });
});
