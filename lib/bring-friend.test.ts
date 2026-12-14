import { describe, expect, it } from "vitest";
import { friendDefaults, friendLive, friendUrl, linkMessage, shareText, welcomeFor, welcomeWords, rewardWords } from "./bring-friend";

const GAMBLING = /\b(win|winner|luck|lucky|jackpot|odds|bet|stake|lottery|raffle)\b/i;
const noUrls = (s: string) => s.replace(/https?:\/\/\S+/g, "");

describe("Bring a friend", () => {
  it("fills in rewards per trade, never a percentage", () => {
    for (const c of ["Beauty", "Photography", "Spa", "Fitness", "Fashion", "Food"]) {
      const d = friendDefaults(c);
      expect(d.welcome.kind).not.toBe("percent");
      expect(d.thanks.kind).not.toBe("percent");
    }
    expect(friendDefaults("Photography").welcome).toEqual({ kind: "own", text: "2 extra edited photos" });
  });

  it("is live only when on, with a welcome, and Tikka Plus", () => {
    const p = { on: true, welcome: { kind: "amount", kobo: 200_000 } as const, thanks: { kind: "amount", kobo: 300_000 } as const, startedAt: "2026-12-01T00:00:00Z" };
    expect(friendLive(p, true)).toBe(true);
    expect(friendLive(p, false)).toBe(false);
    expect(friendLive({ ...p, on: false }, true)).toBe(false);
    expect(friendLive({ ...p, welcome: null }, true)).toBe(false);
    expect(friendLive(null, true)).toBe(false);
  });

  it("words the rewards for a sentence", () => {
    expect(welcomeWords({ kind: "amount", kobo: 200_000 })).toBe("₦2,000 off your first visit");
    expect(welcomeWords({ kind: "percent", percent: 10 })).toBe("10% off your first visit");
    expect(welcomeWords({ kind: "own", text: "Free head massage" })).toBe("a free head massage on your first visit");
    expect(rewardWords({ kind: "own", text: "Free alteration" })).toBe("a free alteration");
  });

  it("gives the friend their welcome once, for 90 days", () => {
    const welcome = { kind: "amount", kobo: 200_000 } as const;
    const referrals = [{ id: "r1", referrer: "+2348000000001", friend: "+2348000000002", friendName: "Bisi", at: "2026-12-01T10:00:00Z" }];
    const now = new Date("2026-12-10T10:00:00Z");
    expect(welcomeFor({ phone: "+2348000000002", welcome, uses: [], referrals, now })).toHaveLength(1);
    expect(welcomeFor({ phone: "+2348000000001", welcome, uses: [], referrals, now })).toHaveLength(0);
    expect(welcomeFor({ phone: "+2348000000002", welcome, uses: [{ slot: "welcome", referralId: "r1", phone: "+2348000000002", at: "2026-12-05T10:00:00Z" } as never], referrals, now })).toHaveLength(0);
    expect(welcomeFor({ phone: "+2348000000002", welcome, uses: [], referrals, now: new Date("2027-03-02T10:00:00Z") })).toHaveLength(0);
  });

  it("writes business-first messages with the customer's own link", () => {
    const url = friendUrl("https://usetikka.com", "glow", "abcDEF123456");
    expect(url).toBe("https://usetikka.com/glow?ref=abcDEF123456");
    const m = linkMessage({ name: "Ada Obi", business: "Glow Studio", welcome: { kind: "amount", kobo: 200_000 }, thanks: { kind: "own", text: "Free lash fill" }, url });
    expect(m).toContain("Hi Ada,");
    expect(m).toContain("They get ₦2,000 off their first visit");
    expect(m).toContain("a free lash fill");
    expect(m).toContain(url);
    const s = shareText({ business: "Glow Studio", welcome: { kind: "amount", kobo: 200_000 }, url });
    for (const t of [m, s]) {
      expect(noUrls(t)).not.toMatch(/tikka|referral|drop|gift/i);
      expect(t).not.toMatch(GAMBLING);
    }
  });
});
