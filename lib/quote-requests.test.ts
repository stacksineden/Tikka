import { describe, expect, it } from "vitest";
import { requestAlertText, requestLine, requestLines, requestPrefill, requestProblem, requestReplyMessage, watToday } from "./quote-requests";
import { bookableOnline, needsPrice } from "./page";

// Saturday 19 Dec 2026, 10:00 WAT.
const now = new Date("2026-12-19T09:00:00Z");
const ok = { service: "Bridal makeup", firstName: "Ada", phone: "0803 123 4567" };

describe("requestProblem", () => {
  it("checks the name, number, day and people", () => {
    expect(requestProblem(ok, now)).toBeNull();
    expect(requestProblem({ ...ok, firstName: "A" }, now)).toBe("bad_name");
    expect(requestProblem({ ...ok, phone: "0803" }, now)).toBe("bad_phone");
    expect(requestProblem({ ...ok, day: "2026-12-18" }, now)).toBe("bad_day");
    expect(requestProblem({ ...ok, day: watToday(now) }, now)).toBeNull();
    expect(requestProblem({ ...ok, day: "2029-01-01" }, now)).toBe("bad_day");
    expect(requestProblem({ ...ok, people: 0 }, now)).toBe("bad_people");
    expect(requestProblem({ ...ok, people: 4 }, now)).toBeNull();
  });
});

describe("words", () => {
  it("says the day, place and people", () => {
    expect(requestLine({ day: "2027-02-14", place: "Ikoyi", people: 4 })).toBe("Sun 14 Feb · Ikoyi · 4 people");
    expect(requestLine({})).toBe("Day not sure yet");
  });
  it("tells the owner without the number", () => {
    expect(requestAlertText({ businessName: "Glow", firstName: "Ada", service: "Bridal makeup", day: "2027-02-14" })).toEqual({ title: "Ada wants a quote", body: "Bridal makeup, Sun 14 Feb. Send a price from Quotes." });
  });
  it("lets the owner ask first", () => {
    expect(requestReplyMessage("Glow Studio", { firstName: "Ada", service: "Bridal makeup", day: "2027-02-14" })).toContain("Thanks for asking about Bridal makeup on Sun 14 Feb");
  });
});

describe("the quote form from a request", () => {
  it("fills in who, what, the day and where", () => {
    const p = requestPrefill({ id: "r", service: "Bridal makeup", firstName: "Ada", phone: "+2348031234567", day: "2027-02-14", place: "Ikoyi", people: 4, createdAt: "" });
    expect(p).toMatchObject({ firstName: "Ada", phone: "+2348031234567", title: "Bridal makeup for 4 people", date: "2027-02-14", place: "Ikoyi" });
  });
  it("starts the lines from the service's prices", () => {
    const bridal = { name: "Bridal makeup", price: 150000, priceKind: "fixed" as const, perPerson: true, options: [{ label: "Bride", price: 150000, minutes: 180 }, { label: "Each bridesmaid", price: 25000, minutes: 60 }] };
    expect(requestLines(bridal, 4)).toEqual([
      { label: "Bridal makeup: Bride", kobo: 15000000 },
      { label: "Each bridesmaid × 3", kobo: 7500000 },
    ]);
    expect(requestLines(bridal, 1)).toHaveLength(1);
    expect(requestLines({ name: "Gele", price: 25000, priceKind: "fixed" })).toEqual([{ label: "Gele", kobo: 2500000 }]);
    expect(requestLines({ name: "Gele", price: null, priceKind: "ask" })).toEqual([]);
  });
});

describe("quote services on the page", () => {
  it("need no price and aren't booked online", () => {
    const s = { id: "s1", name: "Bridal", price: null, priceKind: "ask" as const, quote: true };
    expect(needsPrice(s)).toBe(false);
    expect(bookableOnline(s)).toBe(false);
    expect(bookableOnline({ ...s, quote: undefined, price: 1000, priceKind: "fixed" })).toBe(true);
  });
});
