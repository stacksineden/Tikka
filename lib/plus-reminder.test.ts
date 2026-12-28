import { LIMITED_OFFERS } from "./features";
import { describe, expect, it } from "vitest";
import { plusReminderText } from "./plus-reminder";

describe("plusReminderText", () => {
  it("says when Plus ends and opens the Plus page", () => {
    expect(plusReminderText("three_days", 0)).toMatchObject({ title: "Your Tikka Plus ends in 3 days", url: "/app/plus" });
    expect(plusReminderText("last_day", 0).title).toBe("Your Tikka Plus ends today");
  });

  // Only while limited offers are shown (lib/features.ts); lib/hidden-features.test.ts checks both ways.
  it.runIf(LIMITED_OFFERS)("mentions offers not used yet", () => {
    expect(plusReminderText("three_days", 1).body).toContain("You still have a limited offer to use");
    expect(plusReminderText("last_day", 2).body).toContain("You still have 2 offers to use");
    expect(plusReminderText("last_day", 0).body).not.toContain("still have");
  });

  it("uses no gambling words", () => {
    const all = JSON.stringify([plusReminderText("three_days", 1), plusReminderText("last_day", 3)]);
    expect(all).not.toMatch(/\b(win|winner|luck|lucky|jackpot|odds|bet|stake|lottery|raffle)\b/i);
  });
});
