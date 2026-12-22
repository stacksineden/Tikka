import type { PostBusiness, ReadyPost } from "./post-art";
import type { PageStyle } from "./types";

// DEV ONLY: two made-up businesses for /dev/ready-posts. The photos are stand-ins from the business
// card samples (never a real business's work); a real post uses the business's own photos.

export const SAMPLE_KINDS = ["service", "free", "review", "before_after"] as const;
export type SampleKind = (typeof SAMPLE_KINDS)[number];
export const KIND_NAMES: Record<SampleKind, string> = { service: "A service and its price", free: "Free this week", review: "A review", before_after: "Before and after" };

export const SAMPLE_BUSINESSES: Record<"makeup" | "photo", { business: Omit<PostBusiness, "style">; styles: PageStyle[]; posts: Record<SampleKind, ReadyPost> }> = {
  makeup: {
    business: { name: "Glam by Tolu", slug: "glambytolu", brandColor: "#8E2C48", onBrandColor: "#FFFFFF", where: "Lekki, Lagos" },
    styles: ["beauty", "luxe", "soft", "photography", "portfolio", "film"],
    posts: {
      service: { kind: "service", service: "Soft glam", price: "₦35,000", detail: "2 hours · Lekki, Lagos", photo: "/dev/contact-cards/imole-headshot.webp" },
      free: {
        kind: "free",
        days: [
          { day: "Thu", times: ["10:00am", "2:00pm"] },
          { day: "Fri", times: ["11:30am"] },
          { day: "Sat", times: ["7:00am", "1:00pm"] },
        ],
        photo: "/dev/contact-cards/glow-salon.webp",
      },
      review: { kind: "review", text: "My makeup lasted from the church to the after-party. Not one touch-up.", who: "Ada", service: "Bridal makeup", photo: "/dev/contact-cards/imole-headshot.webp" },
      before_after: { kind: "before_after", service: "Soft glam", price: "₦35,000", before: "/dev/contact-cards/imole-headshot.webp", after: "/dev/contact-cards/imole-headshot.webp" },
    },
  },
  photo: {
    business: { name: "Imole Studio", slug: "imolestudio", brandColor: "#1F6F5C", onBrandColor: "#FFFFFF", where: "Bodija, Ibadan" },
    styles: ["photography", "portfolio", "film", "beauty", "luxe", "soft"],
    posts: {
      service: { kind: "service", service: "Graduation shoot", price: "₦60,000", detail: "1 hour · 15 edited photos", photo: "/dev/contact-cards/imole-graduation.webp" },
      free: {
        kind: "free",
        days: [
          { day: "Sat", times: ["9:00am", "12:00pm"] },
          { day: "Sun", times: ["3:00pm"] },
          { day: "Tue", times: ["10:00am"] },
        ],
        photo: "/dev/contact-cards/imole-nurse.webp",
      },
      review: { kind: "review", text: "Everyone kept asking who my photographer was.", who: "Kemi", service: "Graduation shoot", photo: "/dev/contact-cards/imole-graduation.webp" },
      before_after: { kind: "before_after", service: "Studio portrait", price: "₦45,000", before: "/dev/contact-cards/imole-nurse.webp", after: "/dev/contact-cards/imole-nurse.webp" },
    },
  },
};
