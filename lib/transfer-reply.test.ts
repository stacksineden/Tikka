import { describe, expect, it } from "vitest";
import { transferReply } from "./transfer-reply";

describe("transferReply", () => {
  it("greets by first name and ends with the link", () => {
    const m = transferReply("Ada", "https://usetikka.com/pay/abc");
    expect(m.startsWith("Hi Ada, for your security and mine")).toBe(true);
    expect(m.endsWith("Here's the link again: https://usetikka.com/pay/abc")).toBe(true);
  });

  it("works without a name", () => {
    expect(transferReply("", "u").startsWith("Hi, for your security")).toBe(true);
  });

  it("never explains Tikka or the fee, and uses no gambling words", () => {
    const m = transferReply("Ada", "u");
    expect(m).not.toMatch(/tikka|fee|win|luck/i);
  });
});
