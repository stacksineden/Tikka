import { describe, expect, it } from "vitest";
import { accountDigits, amountFromBox, sentAgo, transferAlertText } from "./transfers";

describe("transfers", () => {
  it("keeps account numbers as 10 plain digits", () => {
    expect(accountDigits("0123 456-789")).toBe("0123456789");
    expect(accountDigits("012345678912")).toBe("0123456789");
  });

  it("words the owner's alert plainly, without the phone number", () => {
    const t = transferAlertText({ businessName: "Glow Studio", firstName: "Ada", kobo: 1_000_000, what: "Full glam" });
    expect(t.title).toBe("₦10,000 from Ada? · Glow Studio");
    expect(t.body).toBe("Ada says they sent ₦10,000 for Full glam. Check your bank app, then tap Got it.");
    const r = transferAlertText({ businessName: "Glow Studio", firstName: "", kobo: 500_000, what: null, reminder: true });
    expect(r.title).toBe("Still to check: ₦5,000 from A customer");
    expect(r.body).toContain("Got it or Not received");
  });

  it("says how long ago they sent it", () => {
    const now = new Date("2026-12-14T12:00:00Z");
    expect(sentAgo("2026-12-14T11:59:30Z", now)).toBe("just now");
    expect(sentAgo("2026-12-14T11:48:00Z", now)).toBe("12 min ago");
    expect(sentAgo("2026-12-14T09:00:00Z", now)).toBe("3 hours ago");
    expect(sentAgo("2026-12-13T10:00:00Z", now)).toBe("yesterday");
  });

  it("reads what they really sent", () => {
    expect(amountFromBox("₦6,000", 1_000_000)).toBe(600_000);
    expect(amountFromBox("6000", 1_000_000)).toBe(600_000);
    expect(amountFromBox("abc", 1_000_000)).toBeNull();
    expect(amountFromBox("0", 1_000_000)).toBeNull();
  });
});
