import { describe, expect, it } from "vitest";
import { pageFuller } from "./page-fuller";

const photo = (id: string, collectionId?: string) => ({ id, url: "", thumbUrl: "", collectionId });

describe("pageFuller", () => {
  it("a new page has everything still to do, in owners' words for their trade", () => {
    const steps = pageFuller({ portfolio: [], reviewCount: 0, trades: ["makeup"] });
    expect(steps.every((s) => !s.done)).toBe(true);
    expect(steps.find((s) => s.id === "groups")?.why).toMatch(/^Like Bridal and Owambe\./);
  });
  it("counts groups only when a photo is in one", () => {
    const base = { reviewCount: 0, collections: [{ id: "c1", name: "Bridal", slug: "bridal" }] };
    expect(pageFuller({ ...base, portfolio: [photo("p1")] }).find((s) => s.id === "groups")?.done).toBe(false);
    expect(pageFuller({ ...base, portfolio: [photo("p1", "c1")] }).find((s) => s.id === "groups")?.done).toBe(true);
  });
  it("FAQs count only when they're on the page", () => {
    const faqs = [{ id: "f1", q: "Do you travel?", a: "Yes" }];
    expect(pageFuller({ portfolio: [], reviewCount: 1, page: { faqs } }).find((s) => s.id === "faqs")?.done).toBe(false);
    expect(pageFuller({ portfolio: [], reviewCount: 1, page: { faqs, showFaqs: true } }).find((s) => s.id === "faqs")?.done).toBe(true);
  });
});
