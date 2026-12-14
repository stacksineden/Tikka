import { describe, expect, it } from "vitest";
import { takeDeposits, takeDepositsText } from "./take-deposits";

describe("takeDeposits", () => {
  it("asks for the ID when they skipped it, with the deposit they picked", () => {
    expect(takeDeposits({ kyc: null, hasBank: false, deposit: "30%" })).toEqual({ kind: "id", deposit: "30%" });
    expect(takeDepositsText({ kind: "id", deposit: "30%" }).body).toContain("Your 30% deposit starts once we check it");
    expect(takeDepositsText({ kind: "id", deposit: null }).href).toBe("/app/settings/get-paid");
  });

  it("says the ID is being checked, with nothing to tap", () => {
    const c = takeDeposits({ kyc: { status: "submitted" }, hasBank: true, deposit: null })!;
    expect(c.kind).toBe("checking");
    expect(takeDepositsText(c).href).toBeNull();
  });

  it("passes on Tikka's reason when the ID is asked for again", () => {
    const c = takeDeposits({ kyc: { status: "again", note: "The photo is blurry." }, hasBank: false, deposit: "30%" })!;
    expect(takeDepositsText(c).body).toBe("The photo is blurry. Send it again to take deposits.");
  });

  it("asks for the bank once the ID is approved", () => {
    expect(takeDeposits({ kyc: { status: "approved" }, hasBank: false, deposit: "₦5,000" })).toEqual({ kind: "bank", deposit: "₦5,000" });
  });

  it("offers to turn deposits on when approved with a bank and no deposit", () => {
    const c = takeDeposits({ kyc: { status: "approved" }, hasBank: true, deposit: null })!;
    expect(c.kind).toBe("turn_on");
    expect(takeDepositsText(c).href).toBe("/app/bookings?edit=1");
  });

  it("goes away once deposits work", () => {
    expect(takeDeposits({ kyc: { status: "approved" }, hasBank: true, deposit: "30%" })).toBeNull();
  });
});
