import { describe, expect, it } from "vitest";
import { depositOn, presetRules, presetServices, priceScale, reachLabel, roundNaira, setupTrades, tradeLine, TRADES, tradeCategory, travelFeeFor } from "./presets";

describe("presets", () => {
  it("scales prices by place and rounds to ₦500", () => {
    expect(priceScale("Lagos")).toBe(1);
    expect(priceScale("Oyo")).toBe(0.75);
    expect(roundNaira(26250)).toBe(26500);
    expect(roundNaira(100)).toBe(500);
    const lagos = presetServices(["hair"], "Lagos").services[0].item;
    const ibadan = presetServices(["hair"], "Oyo").services[0].item;
    expect(lagos.options?.[2].price).toBe(35000);
    expect(ibadan.options?.[2].price).toBe(26500);
    expect(ibadan.price).toBe(19000);
    expect(ibadan.priceKind).toBe("fixed");
  });

  it("groups each service under its trade", () => {
    const groups = new Set(presetServices(["makeup", "photo"], "Lagos").services.map((s) => s.item.group));
    expect(groups).toEqual(new Set(["Makeup", "Photography"]));
  });

  it("ticks the first three services of each trade and no extras", () => {
    const { services, extras } = presetServices(["hair", "makeup"], "Lagos");
    expect(services.filter((s) => s.on && s.trade === "hair")).toHaveLength(3);
    expect(services.filter((s) => s.on && s.trade === "makeup")).toHaveLength(3);
    expect(extras.every((x) => !x.on)).toBe(true);
    expect(services.find((s) => s.item.name === "Bridal makeup")?.item.eventDay).toBe(true);
  });

  it("works out deposits: rounded up, at least ₦1,000, never above the price", () => {
    expect(depositOn(26500, { mode: "percent", percent: 30 })).toBe(8000);
    expect(depositOn(3000, { mode: "percent", percent: 30 })).toBe(1000);
    expect(depositOn(800, { mode: "percent", percent: 30 })).toBe(800);
    expect(depositOn(20000, { mode: "fixed", amount: 5000 })).toBe(5000);
    expect(depositOn(0, { mode: "fixed", amount: 5000 })).toBe(0);
  });

  it("fills in rules for home service and event days", () => {
    expect(presetRules("shop", false)).toHaveLength(3);
    expect(presetRules("both", true)).toHaveLength(5);
  });

  it("picks the category and travel fee", () => {
    expect(tradeCategory(["photo", "video"])).toBe("Photography");
    expect(tradeCategory(["photo", "makeup"])).toBe("Beauty");
    expect(tradeCategory(["fashion"])).toBe("Fashion");
    expect(tradeCategory(["fashion", "makeup"])).toBe("Beauty");
    expect(travelFeeFor("Lagos")).toBe(5000);
    expect(travelFeeFor("Oyo")).toBe(3000);
  });

  it("leaves Fashion out of setup unless the business already has it", () => {
    expect(setupTrades().map((t) => t.id)).not.toContain("fashion");
    expect(setupTrades(["makeup"]).map((t) => t.id)).not.toContain("fashion");
    expect(setupTrades(["fashion"]).map((t) => t.id)).toContain("fashion");
    expect(setupTrades()).toHaveLength(TRADES.length - 1);
  });

  it("gives every trade examples, at least three services and unique service names", () => {
    for (const t of TRADES.filter((x) => x.id !== "other")) {
      expect(t.examples.length).toBeGreaterThan(0);
      const names = presetServices([t.id], "Lagos").services.map((s) => s.item.name);
      expect(names.length).toBeGreaterThanOrEqual(3);
      expect(new Set(names).size).toBe(names.length);
    }
  });

  it("gives Something else no ready-made services, no category and no trade line", () => {
    expect(presetServices(["other"], "Lagos").services).toEqual([]);
    expect(tradeCategory(["other"])).toBe("Beauty");
    expect(tradeCategory(["photo", "other"])).toBe("Photography");
    expect(tradeLine(["other"], "Beauty")).toBe("Beauty");
    expect(tradeLine(["other", "nails"], "Beauty")).toBe("Nails");
    expect(setupTrades().map((t) => t.id)).toContain("other");
  });

  it("puts the trades Tikka is for first: makeup, lashes, gele", () => {
    expect(setupTrades().slice(0, 3).map((t) => t.id)).toEqual(["makeup", "lashes", "gele"]);
  });

  it("treats content studios like photographers", () => {
    expect(tradeCategory(["content"])).toBe("Photography");
    expect(tradeCategory(["content", "photo", "video"])).toBe("Photography");
    const { services } = presetServices(["content"], "Lagos");
    expect(services.filter((s) => s.on).map((s) => s.item.name)).toEqual(["Content day", "Product shoot", "Reels package"]);
  });

  it("shows the owner's main trades first, and how far they travel", () => {
    expect(tradeLine(["makeup", "hair", "photo"], "Beauty")).toBe("Makeup, hair");
    expect(tradeLine(["nails"], "Beauty")).toBe("Nails");
    expect(tradeLine([], "Beauty")).toBe("Beauty");
    expect(reachLabel("nigeria", { area: "Bodija", city: "Ibadan", state: "Oyo" })).toBe("Anywhere in Nigeria");
    expect(reachLabel("state", { area: "Bodija", city: "Ibadan", state: "Oyo" })).toBe("Anywhere in Oyo");
  });
});
