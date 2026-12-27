import { describe, expect, it } from "vitest";
import { gapWords, nextVisitDay, nextVisitGapDays } from "./next-visit";
import { DEFAULT_BOUNCE_BACK, blankDraft, defaultBounceBack, NEXT_VISIT_DEFAULTS } from "./drop";
import { buildClients } from "./clients";

describe("when to suggest their next visit", () => {
  it("goes by what the service sounds like", () => {
    expect(nextVisitGapDays("Lash refill", "Beauty")).toBe(18);
    expect(nextVisitGapDays("Gel nails", "Beauty")).toBe(21);
    expect(nextVisitGapDays("Knotless braids", "Beauty")).toBe(42);
    expect(nextVisitGapDays("Soft glam", "Beauty")).toBe(28);
    expect(nextVisitGapDays("Haircut and line-up", "Barber")).toBe(14);
    expect(nextVisitGapDays("Studio portrait session", "Photography")).toBe(90);
  });
  it("never suggests one for bridal or events", () => {
    expect(nextVisitGapDays("Bridal makeup", "Beauty")).toBe(0);
    expect(nextVisitDay(new Date(), "Owambe guest glam", "Beauty")).toBeNull();
  });
  it("falls back on the trade", () => {
    expect(nextVisitGapDays(undefined, "Photography")).toBe(90);
    expect(nextVisitGapDays("Something new", "Beauty")).toBe(28);
  });
  it("gives the day in WAT", () => {
    expect(nextVisitDay(new Date("2026-12-13T23:30:00Z"), "Soft glam", "Beauty")).toBe("2027-01-11");
  });
  it("says the gap in words", () => {
    expect(gapWords(28)).toBe("in 4 weeks");
    expect(gapWords(90)).toBe("in 3 months");
    expect(gapWords(10)).toBe("in 10 days");
  });
});

describe("the next-visit reward a new offer starts with", () => {
  it("is a free extra, never a percentage", () => {
    expect(DEFAULT_BOUNCE_BACK.type).not.toBe("percent_off");
    for (const text of Object.values(NEXT_VISIT_DEFAULTS)) expect(text).not.toMatch(/%/);
  });
  it("fits the trade", () => {
    expect(defaultBounceBack("photography").what).toMatch(/shoot/);
    expect(blankDraft(new Date("2026-12-13T10:00:00Z"), "spa_wellness").bounceBack).toMatchObject({ on: true, validityDays: 30 });
  });
});

describe("a Tikka paid by payment link", () => {
  it("is one paid visit, with the link's amount", () => {
    const [c] = buildClients({
      bookings: [],
      sales: [{ id: "pl:1", at: "2026-12-12T09:00:00Z", name: "Ada", phone: "+2348031110031", item: "Soft glam", totalKobo: 2_100_000, payments: [{ at: "2026-12-12T09:00:00Z", kobo: 2_100_000, method: "pay_link" }], claimId: "c1" }],
      claims: [{ id: "c1", name: "Ada", phone: "+2348031110031", reward: "₦5,000 off any makeup", claimedAt: "2026-12-01T10:00:00Z", redeemedAt: "2026-12-13T11:00:00Z" }],
      notes: {},
      now: new Date("2026-12-13T15:00:00Z"),
    });
    expect(c.visits).toBe(1);
    expect(c.spentKobo).toBe(2_100_000);
    expect(c.history).toHaveLength(1);
    expect(c.history[0]).toMatchObject({ kind: "sale", paidKobo: 2_100_000, tikka: { used: true } });
  });
});
