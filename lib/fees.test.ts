import { describe, expect, it } from "vitest";
import { customerFeeKobo, CUSTOMER_FEE_LINE, feeSplit, TIKKA_FEE_LINE, tikkaFeeKobo } from "./fees";

describe("customerFeeKobo", () => {
  it("is 5% to the naira", () => {
    expect(customerFeeKobo(2_000_000)).toBe(100_000); // ₦20,000 → ₦1,000
    expect(customerFeeKobo(500_000)).toBe(25_000); // ₦5,000 → ₦250
    expect(customerFeeKobo(501_000)).toBe(25_100); // ₦5,010 → ₦250.50 → ₦251, as the database rounds
  });

  it("is never less than ₦150", () => {
    expect(customerFeeKobo(10_000)).toBe(15_000); // ₦100 → ₦150
    expect(customerFeeKobo(100_000)).toBe(15_000); // ₦1,000 → ₦150
    expect(customerFeeKobo(250_000)).toBe(15_000); // ₦2,500 → ₦150 (5% is ₦125)
    expect(customerFeeKobo(301_000)).toBe(15_100); // ₦3,010 → ₦150.50 → ₦151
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
    expect(CUSTOMER_FEE_LINE).toBe("5%, at least ₦150, never more than ₦3,000");
  });
});

describe("tikkaFeeKobo (December 2026)", () => {
  it("is 3% to the naira", () => {
    expect(tikkaFeeKobo(1_000_000)).toBe(30_000); // ₦10,000 → ₦300
    expect(tikkaFeeKobo(5_000_000)).toBe(150_000); // ₦50,000 → ₦1,500
    expect(tikkaFeeKobo(1_001_700)).toBe(30_100); // ₦10,017 → ₦300.51 → ₦301, as the database rounds
  });

  it("is never less than ₦200 nor more than ₦2,500", () => {
    expect(tikkaFeeKobo(200_000)).toBe(20_000); // ₦2,000 → ₦200
    expect(tikkaFeeKobo(500_000)).toBe(20_000); // ₦5,000 → ₦200
    expect(tikkaFeeKobo(10_000_000)).toBe(250_000); // ₦100,000 → ₦2,500
    expect(tikkaFeeKobo(50_000_000)).toBe(250_000);
  });

  it("is nothing on nothing", () => {
    expect(tikkaFeeKobo(0)).toBe(0);
    expect(tikkaFeeKobo(-1)).toBe(0);
  });

  it("splits by who pays", () => {
    expect(feeSplit(1_000_000, "customer")).toEqual({ feeKobo: 30_000, customerPaysKobo: 1_030_000, ownerGetsKobo: 1_000_000 });
    expect(feeSplit(1_000_000, "business")).toEqual({ feeKobo: 30_000, customerPaysKobo: 1_000_000, ownerGetsKobo: 970_000 });
  });

  it("reads in plain words", () => {
    expect(TIKKA_FEE_LINE).toBe("3%, at least ₦200, never more than ₦2,500");
  });
});
