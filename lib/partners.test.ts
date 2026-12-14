import { describe, expect, it } from "vitest";
import { businessEarned, normalizePartnerCode, partnerLink, partnerMessage, partnerShareText, partnerTotals, suggestPartnerCode } from "./partners";

describe("partners", () => {
  it("works out what's owed, never below ₦0", () => {
    expect(partnerTotals({ bonusKobo: 0, shareKobo: 300_000, paidOutKobo: 150_000 })).toEqual({ earnedKobo: 300_000, paidKobo: 150_000, owedKobo: 150_000 });
    expect(partnerTotals({ bonusKobo: 0, shareKobo: 0, paidOutKobo: 50_000 }).owedKobo).toBe(0);
  });

  it("checks codes", () => {
    expect(normalizePartnerCode(" ADA ")).toBe("ada");
    expect(normalizePartnerCode("ada2026")).toBe("ada2026");
    expect(normalizePartnerCode("ab")).toBeNull();
    expect(normalizePartnerCode("ada okoro")).toBeNull();
    expect(normalizePartnerCode("a".repeat(21))).toBeNull();
  });

  it("suggests a code from the name", () => {
    expect(suggestPartnerCode("Ada Okoro")).toBe("ada");
    expect(suggestPartnerCode("Jo Bello")).toBe("jobello");
    expect(suggestPartnerCode("Chí-Chí")).toBe("chichi");
  });

  it("works out what one business earned: 30% of Tikka Plus only, nothing for a deposit", () => {
    expect(businessEarned({ plusKobo: 1_000_000 })).toBe(300_000);
    expect(businessEarned({ plusKobo: 0 })).toBe(0);
  });

  it("makes the link and the message", () => {
    expect(partnerLink("ada")).toBe("https://usetikka.com/join/ada");
    const m = partnerMessage("Ada Okoro", "ada", "abc123");
    expect(m).toContain("Hi Ada,");
    expect(m).toContain("https://usetikka.com/join/ada");
    expect(m).toContain('"ada"');
    expect(m).toContain("https://usetikka.com/p/abc123");
    expect(m).not.toMatch(/₦|%/);
    expect(partnerShareText("ada")).not.toMatch(/Tikka/);
  });
});
