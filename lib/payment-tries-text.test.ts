import { describe, expect, it } from "vitest";
import { tryHistory, tryStatus } from "./payment-tries-text";

describe("tryStatus", () => {
  it("names what happened", () => {
    expect(tryStatus({ outcome: "paid", attempts: 1, message: "Approved", channel: "bank_transfer" })).toMatchObject({ label: "Paid", tone: "good", line: "Paid by transfer." });
    expect(tryStatus({ outcome: "start_failed", attempts: null, message: "Invalid key", channel: null }).line).toBe("Paystack refused to open the payment page: “Invalid key”");
    expect(tryStatus({ outcome: "failed", attempts: 2, message: "Declined", channel: "card" }).line).toBe("The payment failed by card: “Declined”");
    expect(tryStatus({ outcome: "started", attempts: null, message: null, channel: null }).tone).toBe("wait");
  });

  it("explains a page opened and not paid, like a transfer of the wrong amount", () => {
    expect(tryStatus({ outcome: "abandoned", attempts: 0, message: null, channel: null }).line).toMatch(/different amount is sent back/);
    expect(tryStatus({ outcome: "abandoned", attempts: 2, message: "Insufficient funds", channel: "card" }).line).toBe("They tried 2 times by card and didn't finish: “Insufficient funds”");
  });
});

describe("tryHistory", () => {
  it("turns Paystack's log into short lines", () => {
    expect(tryHistory([{ type: "open", message: "Opened payment page", time: 3 }, { type: "action", message: "Set payment method to: bank_transfer", time: 75 }, {}])).toEqual([
      "0:03 Opened payment page",
      "1:15 Set payment method to: bank_transfer",
    ]);
  });
});
