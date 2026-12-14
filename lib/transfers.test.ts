import { describe, expect, it } from "vitest";
import { guideProblems, withTransfers, type HelpGuide } from "./help-shared";
import { accountDigits, amountFromBox, payWords, probablyPaid, sentAgo, transferAlertText, transferNudgeText } from "./transfers";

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

describe("payWords", () => {
  it("keeps Paystack's words while the switch is off", () => {
    const w = payWords(false);
    expect(w.arrives).toBe("In your bank the next working day");
    expect(w.faqHow).toContain("next working day");
  });
  it("says transfers are free and cards are a choice once it's on", () => {
    const w = payWords(true);
    expect(w.arrives).not.toContain("next working day");
    expect(w.depositLead).toBe("0% fees. Every naira goes straight to your account.");
    expect(w.heroChip).toBe("0% fees on bank transfers");
    expect(w.faqFee).toContain("Tikka takes 0% on bank transfers");
    expect(w.pricingLine).toContain("3%, at least ₦200, never more than ₦2,500");
  });
  it("has no gambling words and writes naira as ₦", () => {
    for (const on of [true, false])
      for (const t of Object.values(payWords(on))) {
        expect(t).not.toMatch(/\b(win|winner|luck|lucky|jackpot|odds|bet|stake|lottery|raffle)\b/i);
        expect(t).not.toMatch(/\bNGN\b|\bN\d/);
      }
  });
});

describe("withTransfers", () => {
  const guide: HelpGuide = {
    slug: "get-paid",
    title: "Get paid",
    summary: "Paystack",
    section: "money",
    order: 1,
    minutes: 3,
    steps: [
      { title: "A", body: "a" },
      { title: "B", body: "b" },
    ],
    tips: ["old"],
    published: true,
    transfers: { summary: "Transfers", tips: ["new"] },
  };
  it("uses the guide's own words while off", () => {
    expect(withTransfers(guide, false).summary).toBe("Paystack");
  });
  it("swaps in the transfer words while on, keeping the rest", () => {
    const g = withTransfers(guide, true);
    expect(g.summary).toBe("Transfers");
    expect(g.tips).toEqual(["new"]);
    expect(g.steps).toBe(guide.steps);
  });
  it("checks the transfer words like the guide", () => {
    const bad = { ...guide, transfers: { tips: ["Get lucky"] } } as unknown as Record<string, unknown>;
    expect(guideProblems(bad).some((p) => p.startsWith("transfers:"))).toBe(true);
    expect(guideProblems(guide as unknown as Record<string, unknown>)).toEqual([]);
  });

  it("asks the owner to check when a customer copied the number but never said they sent it", () => {
    const t = transferNudgeText({ firstName: "Bisi", kobo: 2_000_000 });
    expect(t.title).toBe("Did ₦20,000 come in from Bisi?");
    expect(t.body).toContain("copied your account number");
    expect(t.body).toContain("They paid me");
    expect(t.body).not.toMatch(/screenshot|234|080/);
  });

  it("counts a copy as probably paid only after 10 minutes, and not after Not received", () => {
    const now = new Date("2026-12-15T18:00:00Z");
    const at = (m: number) => new Date(now.getTime() - m * 60_000).toISOString();
    const rows = [
      { id: "a", copiedAt: at(12), notReceived: false },
      { id: "b", copiedAt: at(5), notReceived: false },
      { id: "c", copiedAt: null, notReceived: false },
      { id: "d", copiedAt: at(30), notReceived: true },
    ];
    expect(probablyPaid(rows, now).map((r) => r.id)).toEqual(["a"]);
  });
});
