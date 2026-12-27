import { describe, expect, it } from "vitest";
import { blankDraft, flowFor, isOneReward, suggestOneReward, toOneReward, validateStep2, withThankYouFilled } from "./drop";
import { cardLine, halfStepsDown, type LoyaltyState } from "./loyalty";
import { cameBackAgain } from "./report";

describe("One reward", () => {
  it("keeps the thank-you reward and gives it to everyone", () => {
    const d = blankDraft(new Date("2026-12-14T10:00:00Z"));
    expect(isOneReward(d)).toBe(false);
    const one = toOneReward({ ...d, total: 40 });
    expect(isOneReward(one)).toBe(true);
    expect(one.rewards).toHaveLength(1);
    expect(withThankYouFilled(one).rewards[0].count).toBe(40);
  });

  it("skips the Legendary and Rare screens", () => {
    expect(flowFor(true, true)).toEqual(["goal", "offer", "thank_you", "when", "review"]);
    expect(flowFor(true)).toContain("legendary");
  });

  it("says what everyone gets when the reward is empty", () => {
    const one = toOneReward({ ...blankDraft(new Date()), total: 20 });
    const r = { ...one.rewards[0], type: "perk" as const, what: "" };
    const e = validateStep2({ ...one, rewards: [r] });
    expect(Object.values(e)).toContain("Say what everyone gets.");
  });

  it("is suggested from a middle price of ₦100,000", () => {
    expect(suggestOneReward([{ price: 150_000 }, { price: 250_000 }, { price: 30_000 }])).toBe(true);
    expect(suggestOneReward([{ price: 15_000 }, { price: 25_000 }, { price: 300_000 }])).toBe(false);
    expect(suggestOneReward([{ price: 200_000, priceKind: "ask" }])).toBe(false);
    expect(suggestOneReward([])).toBe(false);
  });
});

describe("Loyalty guardrails", () => {
  const service = (priceKobo: number) => ({ kind: "service" as const, serviceId: "s", name: "Glam", priceKobo });
  it("warns when the halfway reward is worth as much as the full card", () => {
    expect(halfStepsDown({ kind: "amount", kobo: 500_000 }, { kind: "amount", kobo: 300_000 })).toBe(true);
    expect(halfStepsDown({ kind: "amount", kobo: 200_000 }, service(1_900_000))).toBe(false);
    expect(halfStepsDown({ kind: "percent", percent: 50 }, { kind: "percent", percent: 20 })).toBe(true);
    expect(halfStepsDown({ kind: "percent", percent: 20 }, { kind: "amount", kobo: 300_000 }, 2_000_000)).toBe(true);
    expect(halfStepsDown({ kind: "own", text: "Free gele" }, { kind: "amount", kobo: 100 })).toBe(false);
    expect(halfStepsDown(null, service(100))).toBe(false);
  });

  it("words the card by progress", () => {
    const program = { half: null, full: { kind: "own" as const, text: "Free soft glam" } };
    const s = (onCard: number) => ({ onCard, size: 6, halfAt: null, halfUsed: false }) as LoyaltyState;
    expect(cardLine(s(1), program)).toBe("1 stamp done already. 5 more visits to a free soft glam");
    expect(cardLine(s(3), program)).toBe("3 more visits to a free soft glam");
    expect(cardLine(s(4), program)).toBe("Only 2 more visits to a free soft glam");
    expect(cardLine(s(5), program)).toBe("Just 1 more visit to a free soft glam!");
  });
});

describe("Came back again", () => {
  it("counts people who came in on a later day after using the offer's Tikka", () => {
    const leads = [
      { phone: "a", dropId: "d1", redeemedAt: "2026-11-20T10:00:00Z" },
      { phone: "b", dropId: "d1", redeemedAt: "2026-11-21T10:00:00Z" },
      { phone: "c", dropId: "d1" },
      { phone: "d", dropId: "d2", redeemedAt: "2026-11-20T10:00:00Z" },
    ];
    const clients = [
      { phone: "a", history: [{ at: "2026-11-20T10:00:00Z", status: "used" }, { at: "2026-12-10T09:00:00Z", status: "came" }] },
      { phone: "b", history: [{ at: "2026-11-21T10:00:00Z", status: "used" }, { at: "2026-11-21T15:00:00Z", status: "paid" }, { at: "2026-12-20T09:00:00Z", status: "booked" }] },
      { phone: "d", history: [{ at: "2026-12-01T10:00:00Z", status: "came" }] },
    ];
    expect(cameBackAgain(leads, clients, "d1")).toEqual({ came: 1, of: 2 });
  });
});
