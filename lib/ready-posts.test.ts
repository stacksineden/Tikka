import { describe, expect, it } from "vitest";
import { freeWeek } from "./spark";
import { coverPhoto, postReviews, postServices, quoteText, reviewerName, serviceDetail, servicePhoto, workPhotos } from "./ready-posts";
import type { Business, Review, ServiceItem } from "./types";

const svc = (name: string, more: Partial<ServiceItem> = {}): ServiceItem => ({ id: name, name, price: 25000, priceKind: "fixed", minutes: 120, ...more }) as ServiceItem;
const photo = (id: string, more: object = {}) => ({ id, url: `/w/${id}.webp`, thumbUrl: `/w/${id}-s.webp`, ...more });
const biz = (more: Partial<Business> = {}) =>
  ({ portfolio: [photo("a"), photo("v", { kind: "video" }), photo("b", { collectionId: "c1" })], collections: [{ id: "c1", name: "Bridal", slug: "bridal", serviceName: "Bridal makeup" }], services: [svc("Soft glam"), svc("Bridal makeup"), svc("Wedding", { quote: true } as Partial<ServiceItem>)], page: {}, area: "Lekki", city: "Lagos", ...more }) as unknown as Business;
const review = (id: string, rating: number, text: string, more: Partial<Review> = {}): Review => ({ id, name: "Ada Obi", rating, text, dropName: "Soft glam", at: `2026-12-${id.padStart(2, "0")}T10:00:00+01:00`, ...more });

describe("ready posts", () => {
  it("use their own work photos, never videos", () => {
    expect(workPhotos(biz()).map((p) => p.id)).toEqual(["a", "b"]);
  });

  it("pick a service's own photo, then its group's cover, then their cover", () => {
    const b = biz({ services: [svc("Soft glam", { imageUrl: "/own.webp" }), svc("Bridal makeup")] });
    expect(servicePhoto(b, b.services[0])).toBe("/own.webp");
    expect(servicePhoto(b, b.services[1])).toBe("/w/b.webp");
    expect(servicePhoto(biz({ services: [svc("Gele")] }), svc("Gele"))).toBe("/w/a.webp");
    expect(coverPhoto(biz({ page: { heroImageUrl: "/hero.webp" } } as Partial<Business>))).toBe("/hero.webp");
    expect(coverPhoto(biz({ portfolio: [] }))).toBeUndefined();
  });

  it("show only services booked online, with how long and where", () => {
    expect(postServices(biz()).map((s) => s.name)).toEqual(["Soft glam", "Bridal makeup"]);
    expect(serviceDetail({ minutes: 90 }, { area: "Lekki", city: "Lagos", serveMode: "in_store" })).toBe("1½ hours · Lekki, Lagos");
  });

  it("post the best reviews: 4 or 5 stars with words, never hidden or reported", () => {
    const list = postReviews([
      review("1", 5, "Lovely"),
      review("2", 3, "It was fine, nothing special about it"),
      review("3", 5, "She understood exactly what I wanted and it lasted all night"),
      review("4", 4, "Great work, will come again for sure"),
      review("5", 5, "Amazing work, the best in Lekki honestly", { status: "reported" }),
    ]);
    expect(list.map((r) => r.id)).toEqual(["3", "4"]);
    expect(reviewerName({ name: "Ada Obi" })).toBe("Ada");
    expect(quoteText(`“${"word ".repeat(40)}”`)).toMatch(/…$/);
    expect(quoteText(`“${"word ".repeat(40)}”`).length).toBeLessThanOrEqual(141);
  });

  it("free times this week: up to 3 days, with real times around bookings", () => {
    const hours = { weekdays: { open: true, from: "09:00", to: "18:00" }, saturday: { open: true, from: "10:00", to: "16:00" }, sunday: { open: false, from: "", to: "" } };
    const days = freeWeek({ hours: hours as never, bookings: [], now: "2026-12-22T08:00:00+01:00" });
    expect(days.length).toBe(3);
    expect(days[0].day).toBe("Today");
    expect(days[1].day).toBe("Tomorrow");
    expect(days[0].times[0]).toBe("9am");
  });
});
