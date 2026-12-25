import { describe, expect, it } from "vitest";
import { buildClients, formatPhone, matchesSearch } from "./clients";
import { waLink as leadLink } from "./leads";
import { waLink } from "./ledger";
import { foreignPhone, normalizeNgPhone, phoneKey, typedPhone } from "./phone";

describe("customers' numbers", () => {
  it("keeps Nigerian numbers as they were", () => {
    for (const n of ["0803 123 4567", "8031234567", "2348031234567", "+234 803 123 4567", "00234 803 123 4567", "+234 (0)803 123 4567"]) {
      expect(typedPhone(n)).toBe("+2348031234567");
      expect(phoneKey(n)).toBe("+2348031234567");
    }
  });

  it("takes another country's number with its + (or 00)", () => {
    for (const n of ["+44 7700 900123", "0044 7700 900123", "+44 (0)7700 900123", "+447700900123"]) {
      expect(typedPhone(n)).toBe("+447700900123");
      expect(phoneKey(n)).toBe("+447700900123");
    }
    expect(phoneKey("+1 (212) 555-0123")).toBe("+12125550123");
  });

  it("never turns a 10-digit foreign number into a Nigerian one", () => {
    expect(phoneKey("+65 8123 4567")).toBe("+6581234567");
    expect(normalizeNgPhone("+65 8123 4567")).toBeNull();
    // 10 digits that look like a Nigerian mobile once the + is gone (Denmark).
    expect(typedPhone("+45 8012 3456")).toBe("+4580123456");
    expect(normalizeNgPhone("+7 012 345 678")).toBeNull();
  });

  it("refuses what isn't a number, or has no country code", () => {
    for (const n of ["", "12345", "447700900123", "07700900123456", "+0123456789", "+234 12", "call me"]) expect(typedPhone(n)).toBeNull();
    expect(foreignPhone("+2348031234567")).toBeNull();
  });

  it("messages, shows and finds them by their own number", () => {
    expect(waLink("+447700900123", "Hi")).toBe("https://wa.me/447700900123?text=Hi");
    expect(leadLink("+447700900123", "Hi")).toBe("https://wa.me/447700900123?text=Hi");
    expect(formatPhone("+447700900123")).toBe("+447700900123");
    const c = { name: "Zed", phone: "+447700900123" };
    for (const q of ["+44 7700", "07700 900", "900123"]) expect(matchesSearch(c, q)).toBe(true);
  });

  it("is one customer, by number, with the visit counted", () => {
    const now = new Date("2026-12-25T12:00:00Z");
    const [c, ...rest] = buildClients({ bookings: [], sales: [], claims: [], notes: { "+447700900123": { name: "Zed", addedAt: "2026-12-24T09:00:00Z" } }, past: [{ id: "p", phone: "+447700900123", day: "2026-12-23", title: "Soft glam", paidKobo: 2_000_000, createdAt: "2026-12-24T09:00:00Z" }], now });
    expect(rest).toEqual([]);
    expect(c).toMatchObject({ key: "+447700900123", phone: "+447700900123", name: "Zed", visits: 1, spentKobo: 2_000_000 });
  });
});
