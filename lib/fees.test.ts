import { describe, expect, it } from "vitest";
import { customerFeeKobo, CUSTOMER_FEE_LINE } from "./fees";

describe("customerFeeKobo", () => {
  it("is 5% to the naira", () => {
    expect(customerFeeKobo(2_000_000)).toBe(100_000); // ₦20,000 → ₦1,000
    expect(customerFeeKobo(500_000)).toBe(25_000); // ₦5,000 → ₦250
    expect(customerFeeKobo(501_000)).toBe(25_100); // ₦5,010 → ₦250.50 → ₦251, as the database rounds
    expect(customerFeeKobo(10_000)).toBe(500); // ₦100 → ₦5
  });

  it("never goes above ₦3,000", () => {
    expect(customerFeeKobo(6_000_000)).toBe(300_000); // ₦60,000 → exactly ₦3,000
    expect(customerFeeKobo(30_000_000)).toBe(300_000); // ₦300,000 → still ₦3,000
  });

  it("is nothing on nothing", () => {
    expect(customerFeeKobo(0)).toBe(0);
    expect(customerFeeKobo(-500)).toBe(0);
  });

  it("reads in plain words", () => {
    expect(CUSTOMER_FEE_LINE).toBe("5%, never more than ₦3,000");
  });
});
