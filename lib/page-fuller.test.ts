import { describe, expect, it } from "vitest";
import { pageFuller } from "./page-fuller";

const photo = (id: string, collectionId?: string) => ({ id, url: "", thumbUrl: "", collectionId });

describe("pageFuller", () => {
  it("a new page has everything still to do, in owners' words for their trade", () => {
    const steps = pageFuller({ portfolio: [], reviewCount: 0, trades: ["makeup"], services: [{ id: "s1", name: "Soft glam", price: 25000 }] });
    expect(steps.every((s) => !s.done)).toBe(true);
    expect(steps.find((s) => s.id === "groups")?.why).toMatch(/^Like Bridal and Owambe\./);
  });
  it("counts groups only when a photo is in one", () => {
    const base = { reviewCount: 0, collections: [{ id: "c1", name: "Bridal", slug: "bridal" }] };
    expect(pageFuller({ ...base, portfolio: [photo("p1")] }).find((s) => s.id === "groups")?.done).toBe(false);
    expect(pageFuller({ ...base, portfolio: [photo("p1", "c1")] }).find((s) => s.id === "groups")?.done).toBe(true);
  });
  it("how to get ready is a step until the owner saves a note", () => {
    const b = { portfolio: [], reviewCount: 0, services: [{ id: "s1", name: "Soft glam", price: 25000 }] };
    expect(pageFuller(b, false).find((s) => s.id === "before")?.done).toBe(false);
    expect(pageFuller(b, true).find((s) => s.id === "before")?.done).toBe(true);
    expect(pageFuller(b).some((s) => s.id === "before")).toBe(false);
  });
  it("FAQs count only when they're on the page", () => {
    const faqs = [{ id: "f1", q: "Do you travel?", a: "Yes" }];
    expect(pageFuller({ portfolio: [], reviewCount: 1, page: { faqs } }).find((s) => s.id === "faqs")?.done).toBe(false);
    expect(pageFuller({ portfolio: [], reviewCount: 1, page: { faqs, showFaqs: true } }).find((s) => s.id === "faqs")?.done).toBe(true);
  });
});

describe("service photos", () => {
  const svc = (id: string, name: string, imageUrl?: string) => ({ id, name, price: 1000, imageUrl });
  it("a service needs its own photo or a group of work tied to it", () => {
    const b = {
      reviewCount: 0,
      services: [svc("s1", "Bridal makeup"), svc("s2", "Soft glam", "https://x/y.webp"), svc("s3", "Gele")],
      collections: [{ id: "c1", name: "Bridal", slug: "bridal", serviceName: "Bridal makeup" }],
      portfolio: [photo("p1", "c1")],
    };
    const step = pageFuller(b).find((s) => s.id === "services")!;
    expect(step.done).toBe(false);
    expect(step.why).toBe("Gele has no photo yet. Pick one from your work.");
    expect(step.href).toBe("#page-services/svc-s3");
  });
  it("an empty tied group doesn't count", () => {
    const b = { reviewCount: 0, services: [svc("s1", "Bridal makeup")], collections: [{ id: "c1", name: "Bridal", slug: "bridal", serviceName: "Bridal makeup" }], portfolio: [photo("p1")] };
    expect(pageFuller(b).find((s) => s.id === "services")?.done).toBe(false);
  });
  it("done when every service has one", () => {
    const b = { reviewCount: 0, services: [svc("s1", "Soft glam", "https://x/y.webp")], portfolio: [] };
    expect(pageFuller(b).find((s) => s.id === "services")?.done).toBe(true);
  });
});
