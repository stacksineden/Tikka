import { describe, expect, it } from "vitest";
import { dearestEvent, depositOn, presetRules, presetServices, priceScale, reachLabel, roundNaira, setupTrades, tradeLine, TRADES, tradeCategory, travelFeeFor } from "./presets";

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
    expect(setupTrades().map((t) => t.id)).toEqual(["makeup", "lashes", "gele", "hair", "nails", "barber", "spa"]);
  });

  it("offers beauty only to new businesses, and photographers keep what they have", () => {
    expect(setupTrades(["photo"]).map((t) => t.id)).toContain("photo");
    expect(setupTrades(["photo"]).map((t) => t.id)).not.toContain("video");
    expect(TRADES.some((t) => t.id === "photo")).toBe(true);
  });

  it("knows the lash and nail work owners sell every day", () => {
    const names = presetServices(["lashes", "nails"], "Oyo").services.map((s) => s.item.name);
    expect(names).toEqual(expect.arrayContaining(["Cluster lashes", "Lash refill", "Gel X extensions", "BIAB (builder gel)"]));
  });

  it("gives every trade examples, at least three services and unique service names", () => {
    for (const t of TRADES) {
      expect(t.examples.length).toBeGreaterThan(0);
      const names = presetServices([t.id], "Lagos").services.map((s) => s.item.name);
      expect(names.length).toBeGreaterThanOrEqual(3);
      expect(new Set(names).size).toBe(names.length);
    }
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

describe("the wedding deposit (19 Dec 2026)", () => {
  it("the booking rule says what holds the date", () => {
    expect(presetRules("shop", true).at(-1)).toBe("Wedding and event days need a 50% deposit to hold the date.");
    expect(presetRules("shop", true, 70).at(-1)).toBe("Wedding and event days need a 70% deposit to hold the date.");
    expect(presetRules("shop", true, 100).at(-1)).toBe("Wedding and event days are paid in full to hold the date.");
  });
  it("shows it on the dearest priced wedding, never a quote", () => {
    const services = [
      { name: "Soft glam", price: 25000 },
      { name: "Traditional wedding", eventDay: true, quote: true, price: null },
      { name: "Bridal makeup", eventDay: true, price: 150000 },
      { name: "Bridal and gele", eventDay: true, price: 100000, options: [{ price: 100000 }, { price: 220000 }] },
    ];
    expect(dearestEvent(services)).toEqual({ name: "Bridal and gele", price: 220000 });
    expect(dearestEvent([{ name: "Soft glam", price: 25000 }])).toBeNull();
  });
});
