import { describe, expect, it } from "vitest";
import {
  shortValidityHint,
  publishWindowProblem,
  applyMix,
  blankDraft,
  copyDraft,
  dropItems,
  isoToWat,
  mixCounts,
  newReward,
  rewardLabel,
  setTierCount,
  setTotal,
  sizeAdvice,
  summary,
  tierCount,
  validateStep1,
  validateStep2,
  validateStep3,
  watToIso,
  withThankYouFilled,
  withDuration,
  withGoal,
  type DropDraft,
  dropBreak,
  fixedOnceLive,
  withinLimits,
  bandFor,
  suggestDropSize,
} from "./drop";
import { suggestedSize } from "./dropcheck";
import { shareCounts, sharesFor } from "./templates";

const NOW = new Date("2026-10-20T10:00:00+01:00");

function draft(p: Partial<DropDraft> = {}): DropDraft {
  return { ...blankDraft(NOW), name: "December Glow", ...p };
}

describe("mixes", () => {
  it("matches the PRD's Balanced example", () => {
    expect(mixCounts(600, [2, 10, 88])).toEqual([12, 60, 528]);
  });

  it("keeps at least one legendary and one rare when it can", () => {
    expect(mixCounts(20, [1, 4, 95])).toEqual([1, 1, 18]);
    expect(mixCounts(2, [1, 4, 95])).toEqual([0, 0, 2]);
  });

  it("re-applies the mix when the total changes, and refills thank-you on custom", () => {
    const d = setTotal(draft(), 1000);
    expect([tierCount(d, "legendary"), tierCount(d, "rare"), tierCount(d, "thank_you")]).toEqual([20, 100, 880]);
    const custom = setTierCount({ ...d, mix: "custom" }, "legendary", 7);
    const bigger = setTotal(withThankYouFilled(custom), 1200);
    expect(tierCount(bigger, "legendary")).toBe(7);
    expect(tierCount(bigger, "thank_you")).toBe(1200 - 7 - 100);
  });

  it("splits a tier across its rewards", () => {
    let d = draft({ total: 600 });
    d = { ...d, rewards: [...d.rewards, newReward("rare", { type: "action", action: "Follow us", what: "Free brow tint" })] };
    d = withThankYouFilled(setTierCount(d, "rare", 50));
    const rares = d.rewards.filter((r) => r.tier === "rare").map((r) => r.count);
    expect(rares.reduce((a, b) => a + b, 0)).toBe(50);
    expect(tierCount(d, "thank_you")).toBe(600 - tierCount(d, "legendary") - 50);
  });
});

describe("labels and summary", () => {
  it("reads rewards the way the card shows them", () => {
    expect(rewardLabel({ type: "percent_off", value: 20, what: "any service" })).toBe("20% off any service");
    expect(rewardLabel({ type: "naira_off", value: 5000, what: "" })).toBe("₦5,000 off any service");
    expect(rewardLabel({ type: "free_item", value: null, what: "Signature facial" })).toBe("Free signature facial");
    expect(rewardLabel({ type: "free_item", value: null, what: "Free drink" })).toBe("Free drink");
    expect(rewardLabel({ type: "perk", value: null, what: "Priority booking" })).toBe("Priority booking");
  });

  it("writes the PRD's live summary", () => {
    let d = draft({ total: 600, mix: "custom" });
    d = withThankYouFilled(setTierCount(setTierCount(d, "legendary", 10), "rare", 50));
    expect(summary(d)).toBe("600 Tikkas · 10 legendary (1.7%) · 50 rare (8.3%) · 540 thank-you (90%)");
  });

  it("lists what's inside, legendary first, skipping empty rewards", () => {
    const d = applyMix(draft({ total: 600 }), "balanced");
    expect(dropItems(d).map((i) => i.tier)).toEqual(["legendary", "rare", "thank_you"]);
  });
});

describe("validation", () => {
  it("step 1: name, size and dates", () => {
    expect(validateStep1(draft(), NOW)).toEqual({});
    const e = validateStep1(draft({ name: "", total: 5, startMode: "later", startsAt: "2026-10-19T09:00" }), NOW);
    expect(Object.keys(e).sort()).toEqual(["name", "startsAt", "total"]);
    expect(validateStep1(draft({ endsAt: "2026-10-20T10:30" }), NOW).endsAt).toBeDefined();
    expect(validateStep1(draft({ endsAt: "2026-11-25T10:00" }), NOW).endsAt).toMatch(/up to 7 days/);
    expect(validateStep1(draft({ endsAt: "2026-10-27T21:00" }), NOW).endsAt).toBeUndefined();
    expect(validateStep1(draft({ total: 1001 }), NOW).total).toBe("A drop can have up to 50 Tikkas. Fewer places get people moving.");
  });

  it("step 2: every reward that's given out needs its details", () => {
    const d = applyMix(draft({ total: 600 }), "balanced");
    const e = validateStep2(d);
    // the blank legendary free item has no name yet
    expect(Object.keys(e)).toEqual([`reward-${d.rewards[0].id}`]);
    const fixed = { ...d, rewards: d.rewards.map((r, i) => (i === 0 ? { ...r, what: "Signature facial" } : r)) };
    expect(validateStep2(fixed)).toEqual({});
  });

  it("step 2: legendary and rare can't outnumber the drop", () => {
    const d = setTierCount(draft({ total: 100, mix: "custom" }), "rare", 150);
    expect(validateStep2(d).counts).toMatch(/more than the 100/);
  });

  it("step 3: rules", () => {
    expect(validateStep3(draft({ eligibility: "once_per_period", periodDays: 0 })).periodDays).toBeDefined();
    expect(validateStep3(draft({ marketplaceCap: 9999 })).marketplaceCap).toBeDefined();
    expect(validateStep3(draft())).toEqual({});
  });
});

describe("dates, copies and size advice", () => {
  it("round-trips WAT wall-clock times", () => {
    expect(watToIso("2026-12-31T21:00")).toBe("2026-12-31T21:00:00+01:00");
    expect(isoToWat("2026-12-31T21:00:00+01:00")).toBe("2026-12-31T21:00");
  });

  it("runs a drop again with fresh dates and the same rewards", () => {
    const from = applyMix(draft({ name: "September Reset" }), "generous");
    const copy = copyDraft(from, NOW, "drop_sep");
    expect(copy.name).toBe("September Reset (again)");
    expect(copy.copiedFrom).toBe("drop_sep");
    expect(copy.rewards.map((r) => r.count)).toEqual(from.rewards.map((r) => r.count));
    expect(copy.rewards[0].id).not.toBe(from.rewards[0].id);
  });

  it("suggests a size on offer from the last drop", () => {
    expect(sizeAdvice({ name: "October Glow", total: 20, claimed: 20 })).toEqual({ suggest: 30, text: "October Glow ran out (20 of 20 claimed). Try 30." });
    expect(sizeAdvice({ name: "October Glow", total: 20, claimed: 19 })?.text).toBe("October Glow nearly ran out (19 of 20 claimed). Try 20.");
    expect(sizeAdvice({ name: "Big one", total: 400, claimed: 400 })?.suggest).toBe(50);
    expect(sizeAdvice({ name: "Quiet one", total: 30, claimed: 8 })?.suggest).toBe(10);
    expect(sizeAdvice({ name: "Quiet one", total: 400, claimed: 120 })?.suggest).toBe(30);
    expect(sizeAdvice(undefined)).toBeNull();
  });
});

describe("few places, a short time (24 Dec 2026)", () => {
  it("starts at 20 Tikkas, 3 days to claim and 14 to use it, and passes its own checks", () => {
    const d = draft();
    expect([d.total, d.durationDays, d.validityDays]).toEqual([20, 3, 14]);
    expect(validateStep1(d, NOW)).toEqual({});
  });

  it("takes 7 days and 50 Tikkas, and nothing over", () => {
    const early = new Date("2026-10-20T00:05:00+01:00");
    expect(validateStep1(withDuration(draft({ total: 50 }), 7, early), early)).toEqual({});
    expect(validateStep1(draft({ total: 51 }), NOW).total).toMatch(/up to 50/);
    expect(validateStep1(draft({ endsAt: "2026-10-29T21:00" }), NOW).endsAt).toMatch(/up to 7 days/);
  });

  it("brings an older draft or a copy of a bigger drop within the limits, and leaves one that fits", () => {
    const old = { ...draft({ marketplaceCap: 100 }), total: 200, durationDays: 14 as unknown as DropDraft["durationDays"], endsAt: "2026-11-03T21:00" };
    const d = withinLimits(old, NOW);
    expect([d.total, d.durationDays, d.endsAt, d.marketplaceCap]).toEqual([20, 7, "2026-10-27T21:00", null]);
    expect(d.rewards.reduce((n, r) => n + r.count, 0)).toBe(20);
    expect(copyDraft(old, NOW, "x").total).toBe(20);
    const fits = draft({ total: 12 });
    expect(withinLimits(fits, NOW)).toBe(fits);
  });

  it("suggests two weeks between drops, only when they're closer", () => {
    const now = { startMode: "now" as const, startsAt: "" };
    expect(dropBreak("2026-10-15T21:00:00+01:00", now, NOW)?.startsAt).toBe("2026-10-29T09:00");
    expect(dropBreak("2026-10-15T21:00:00+01:00", { startMode: "later", startsAt: "2026-10-29T09:00" }, NOW)).toBeNull();
    expect(dropBreak("2026-10-01T21:00:00+01:00", now, NOW)).toBeNull();
    expect(dropBreak(null, now, NOW)).toBeNull();
  });

  it("keeps the end date and size of drops published from 25 Dec 2026", () => {
    expect(fixedOnceLive({ publishedAt: "2026-12-26T10:00:00+01:00" })).toBe(true);
    expect(fixedOnceLive({ publishedAt: "2026-12-20T10:00:00+01:00" })).toBe(false);
    expect(fixedOnceLive({})).toBe(false);
  });
});

describe("one live drop, one scheduled next", () => {
  const now = new Date("2026-10-21T12:00:00+01:00");
  const live = { id: "a", status: "live" as const, startsAt: "2026-10-14T09:00:00+01:00", endsAt: "2026-10-31T21:00:00+01:00" };
  const next = { id: "b", status: "scheduled" as const, startsAt: "2026-11-07T09:00:00+01:00", endsAt: "2026-11-30T21:00:00+01:00" };

  it("allows a first drop now, or a next drop after the live one ends", () => {
    expect(publishWindowProblem([], { startsAt: now.toISOString() }, now)).toBeNull();
    expect(publishWindowProblem([live], { startsAt: "2026-11-01T09:00:00+01:00" }, now)).toBeNull();
    expect(publishWindowProblem([{ ...live, status: "ended" }], { startsAt: now.toISOString() }, now)).toBeNull();
  });

  it("refuses a second live drop, a second scheduled one, or one that overlaps the live drop", () => {
    expect(publishWindowProblem([live], { startsAt: now.toISOString() }, now)).toMatch(/already have a live drop/);
    expect(publishWindowProblem([live, next], { startsAt: "2026-12-01T09:00:00+01:00" }, now)).toMatch(/live drop and one scheduled/);
    expect(publishWindowProblem([live, next], { startsAt: now.toISOString() }, now)).toMatch(/live drop and one scheduled/);
    expect(publishWindowProblem([next], { startsAt: "2026-12-01T09:00:00+01:00" }, now)).toMatch(/already have a drop scheduled/);
    expect(publishWindowProblem([live], { startsAt: "2026-10-25T09:00:00+01:00" }, now)).toMatch(/Start this one on or after/);
  });

  it("ignores the drop being republished", () => {
    expect(publishWindowProblem([next], { id: "b", startsAt: next.startsAt }, now)).toBeNull();
  });
});

describe("the size suggestion from the audience", () => {
  it("suggests half, rounded to the nearest 10, at least 20 and at most 1,000", () => {
    expect(suggestDropSize(80)).toBe(40);
    expect(suggestDropSize(65)).toBe(30);
    expect(suggestDropSize(500)).toBe(250);
    expect(suggestDropSize(30)).toBe(20);
    expect(suggestDropSize(5000)).toBe(1000);
  });

  it("suggests nothing when the box is blank", () => {
    expect(suggestDropSize(null)).toBeNull();
    expect(suggestDropSize(undefined)).toBeNull();
    expect(suggestDropSize(0)).toBeNull();
  });

  it("files the number into the old audience band for the database", () => {
    expect(bandFor(80)).toBe("under_300");
    expect(bandFor(300)).toBe("300_1000");
    expect(bandFor(4000)).toBe("1000_5000");
    expect(bandFor(9000)).toBe("over_5000");
    expect(bandFor(null)).toBeNull();
  });

  it("drives the drop check's suggested size, and the old chips still work", () => {
    expect(suggestedSize({ audienceBand: null, audienceViews: 80 })).toBe(40);
    expect(suggestedSize({ audienceBand: "under_300", audienceViews: null })).toBe(100);
    expect(suggestedSize({ audienceBand: null, audienceViews: null })).toBeNull();
  });
});

describe("the reward mix by drop size", () => {
  const counts = (total: number) => {
    const d = setTotal(applyMix(blankDraft(new Date("2026-11-17T10:00:00+01:00")), "balanced"), total);
    return [tierCount(d, "legendary"), tierCount(d, "rare"), tierCount(d, "thank_you")];
  };

  it("gives small drops more Rare and Legendary", () => {
    expect(counts(10)).toEqual([1, 2, 7]);
    expect(counts(20)).toEqual([1, 3, 16]);
    expect(counts(40)).toEqual([2, 6, 32]);
    expect(counts(100)).toEqual([4, 16, 80]);
  });

  it("steps down for 101 to 300, and stays as before over 300", () => {
    expect(counts(101)).toEqual([3, 12, 86]);
    expect(counts(300)).toEqual([9, 36, 255]);
    expect(counts(301)).toEqual([6, 30, 265]);
    expect(counts(1000)).toEqual([20, 100, 880]);
  });

  it("always adds up, with at least one Legendary and one Rare", () => {
    for (const n of [10, 11, 37, 99, 150, 299, 512, 999]) {
      const [l, r, t] = counts(n);
      expect(l + r + t).toBe(n);
      expect(l).toBeGreaterThanOrEqual(1);
      expect(r).toBeGreaterThanOrEqual(1);
    }
  });

  it("matches the ready-made offers' shares", () => {
    expect(sharesFor(40)).toEqual([4, 16, 80]);
    expect(sharesFor(200)).toEqual([3, 12, 85]);
    expect(sharesFor(600)).toEqual([2, 10, 88]);
    expect(shareCounts(40)).toEqual([2, 6, 32]);
  });

  it("leaves the owner's own counts alone", () => {
    const own = setTierCount({ ...setTotal(applyMix(blankDraft(new Date("2026-11-17T10:00:00+01:00")), "balanced"), 40), mix: "custom" }, "legendary", 5);
    expect(tierCount(own, "legendary")).toBe(5);
    expect(tierCount(setTotal(own, 60), "legendary")).toBe(5);
  });
});

describe("shortValidityHint", () => {
  it("nudges 7 days towards 14 where people book ahead", () => {
    expect(shortValidityHint("Beauty", 7)).toMatch(/14 days/);
    expect(shortValidityHint("Wellness", 7)).not.toBeNull();
    expect(shortValidityHint("Beauty", 14)).toBeNull();
    expect(shortValidityHint("Food & drinks", 7)).toBeNull();
  });
});

describe("the share kept for new customers follows the goal", () => {
  it("keeps 70% for new customers and none for the other goals", () => {
    expect(draft().newReservedPct).toBe(70);
    expect(withGoal(draft(), "bring_back").newReservedPct).toBe(0);
    expect(withGoal(draft(), "quiet_days").newReservedPct).toBe(0);
    expect(withGoal(withGoal(draft(), "bring_back"), "new_customers").newReservedPct).toBe(70);
  });

  it("keeps the owner's own share when the same goal is picked again", () => {
    const own = { ...withGoal(draft(), "bring_back"), newReservedPct: 20 };
    expect(withGoal(own, "bring_back").newReservedPct).toBe(20);
  });

  it("lets anyone claim once on the other goals", () => {
    expect(withGoal(draft(), "bring_back").eligibility).toBe("once_per_drop");
    expect(withGoal(draft(), "new_customers").eligibility).toBe("new_only");
  });
});
