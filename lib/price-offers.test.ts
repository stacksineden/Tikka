import { describe, expect, it } from "vitest";
import { priceBooking } from "./booking-price";
import { atOfferPrice, lastPriceOf, lastPriceProblem, offerAlertText, offerPrices, offerReply, offerSections, untilFrom, verdict, type PriceOffer } from "./price-offers";
import type { ServiceItem } from "./types";

const glam: ServiceItem = { id: "g", name: "Soft glam", price: 25000, priceKind: "fixed", minutes: 60, extras: [{ name: "Lashes", price: 3000 }] };
const braids: ServiceItem = { id: "b", name: "Braids", price: 20000, priceKind: "fixed", options: [{ label: "Short", price: 20000, minutes: 60 }, { label: "Long", price: 30000, minutes: 90 }] };
const offer: PriceOffer = { id: "1", token: "t", service: "Soft glam", listKobo: 2500000, askedKobo: 1800000, auto: false, status: "waiting", name: "Bisi Ade", phone: "+2348030000000", createdAt: "2026-12-27T10:00:00Z" };

describe("price offers", () => {
  it("answers for the owner only from the last price up", () => {
    expect(verdict(2200000, 2500000, 2000000)).toBe("yes");
    expect(verdict(2000000, 2500000, 2000000)).toBe("yes");
    expect(verdict(1800000, 2500000, 2000000)).toBe("ask");
    expect(verdict(2400000, 2500000, undefined)).toBe("ask");
    expect(verdict(2500000, 2500000, 2000000)).toBe("enough");
    expect(verdict(100, 2500000, undefined)).toBe("low");
  });
  it("is for exact prices only", () => {
    expect(offerPrices(glam)).toEqual([{ option: undefined, naira: 25000 }].map(({ naira }) => ({ naira })));
    expect(offerPrices(braids).map((p) => p.option)).toEqual(["Short", "Long"]);
    expect(offerPrices({ ...glam, quote: true })).toEqual([]);
    expect(offerPrices({ ...glam, unit: "hour" })).toEqual([]);
  });
  it("makes the deposit and the rest follow the agreed price, extras on top", () => {
    const rule = { mode: "percent" as const, percent: 30, counts: true };
    const at = (naira: number, extras: number[] = []) => priceBooking(atOfferPrice(glam, { naira }), { extras }, 0, rule);
    expect(at(22000)).toMatchObject({ totalNaira: 22000, depositNaira: 7000, restNaira: 15000 });
    expect(at(18000)).toMatchObject({ totalNaira: 18000, depositNaira: 5500, restNaira: 12500 });
    expect(at(22000, [0])).toMatchObject({ totalNaira: 25000, depositNaira: 7500 });
    expect(priceBooking(atOfferPrice(braids, { naira: 25000, option: 1 }), { option: 1 }, 0, rule).totalNaira).toBe(25000);
  });
  it("finds a last price whatever the capitals, and checks it", () => {
    expect(lastPriceOf([{ service: "soft glam", kobo: 1 }, { service: "braids", option: "long", kobo: 2 }], "Braids", "Long")).toBe(2);
    expect(lastPriceOf([{ service: "braids", option: "long", kobo: 2 }], "Braids", "Short")).toBeUndefined();
    expect(lastPriceProblem(26000, 25000)).toContain("more than the price");
    expect(lastPriceProblem(20000, 25000)).toBeNull();
  });
  it("writes the owner's reply without showing the last price", () => {
    const v = { business: "Glow Studio", until: "2026-12-29", link: "L", page: "P" };
    expect(offerReply(offer, { ...v, kobo: 1800000 })).toContain("Yes, I can do ₦18,000 for your Soft glam");
    expect(offerReply(offer, { ...v, kobo: 2000000 })).toContain("The best I can do for your Soft glam is ₦20,000");
    expect(offerReply(offer, { ...v, kobo: null })).toContain("it's ₦25,000");
    expect(offerAlertText({ firstName: "Bisi", service: "Soft glam", askedKobo: 1800000, listKobo: 2500000 }).body).toBe("Soft glam is ₦25,000. Tap to answer.");
  });
  it("sorts the owner's page", () => {
    const s = offerSections([offer, { ...offer, id: "2", status: "agreed", until: "2026-12-26" }, { ...offer, id: "3", status: "agreed", until: "2026-12-29" }, { ...offer, id: "4", status: "agreed", bookingId: "k" }], "2026-12-27");
    expect([s.waiting, s.agreed, s.booked].map((x) => x.map((o) => o.id))).toEqual([["1"], ["3"], ["4"]]);
    expect(untilFrom(new Date("2026-12-27T23:30:00Z"))).toBe("2026-12-30");
  });
});
