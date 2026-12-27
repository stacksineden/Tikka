import { describe, expect, it } from "vitest";
import { CARD_NAME_DEFAULT, cardNameIdeas, cardNameOf, cardNameProblem, cleanCardName } from "./drop";

// The Print (docs/REWARD_CARD.md): a one reward drop's card has a name; tiered drops keep their tier.
// Mirrors drops.card_name's check and private.card_name() (supabase/tests/162_card_name.sql).
const one = (cardName?: string) => ({ rewards: [{ tier: "thank_you" }], cardName });

describe("card name", () => {
  it("tidies spaces and keeps 20 characters", () => {
    expect(cleanCardName("  Bridal    VIP ")).toBe("Bridal VIP");
    expect(cleanCardName("   ")).toBe("");
    expect(cleanCardName("x".repeat(30))?.length).toBe(20);
  });

  it("refuses tier names, chance words and one letter", () => {
    expect(cardNameProblem("Legendary")).toBeTruthy();
    expect(cardNameProblem("RARE club")).toBeTruthy();
    expect(cardNameProblem("Lucky you")).toBeTruthy();
    expect(cardNameProblem("Winner")).toBeTruthy();
    expect(cardNameProblem("x")).toBeTruthy();
    expect(cardNameProblem("Bridal VIP")).toBeNull();
    expect(cardNameProblem("")).toBeNull();
    expect(cardNameProblem(undefined)).toBeNull();
  });

  it("names only one reward offers, Welcome by default", () => {
    expect(cardNameOf(one())).toBe(CARD_NAME_DEFAULT);
    expect(cardNameOf(one("Bridal VIP"))).toBe("Bridal VIP");
    expect(cardNameOf(one("Jackpot"))).toBe(CARD_NAME_DEFAULT);
    expect(cardNameOf({ rewards: [{ tier: "rare" }, { tier: "thank_you" }], cardName: "Bridal VIP" })).toBeUndefined();
    expect(cardNameOf({ rewards: [] })).toBeUndefined();
  });

  it("suggests names for the trade first", () => {
    expect(cardNameIdeas("Makeup")[0]).toBe("Bridal VIP");
    expect(cardNameIdeas("Photography")[0]).toBe("Studio VIP");
    expect(cardNameIdeas("Barber")[0]).toBe("Founding client");
    for (const idea of [...cardNameIdeas("Makeup"), ...cardNameIdeas("Photography")]) expect(cardNameProblem(idea)).toBeNull();
  });
});
