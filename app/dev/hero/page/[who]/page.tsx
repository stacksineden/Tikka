import { existsSync } from "node:fs";
import { join } from "node:path";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { BookingFlow } from "@/components/business/BookingFlow";
import { bizSerif } from "@/components/business/fonts";
import { PhotoPage } from "@/components/business/photo/PhotoPage";
import { SoftPage } from "@/components/business/styles/SoftPage";
import { getBusinessBySlug } from "@/lib/data";
import { visibleSections } from "@/lib/page";
import { sheetTheme } from "@/lib/sheet-theme";
import type { Business, ServiceItem } from "@/lib/types";

// DEV ONLY: the homepage hero's two made-up studios, on the real page styles with the real booking
// sheet, to take the hero's screens from. Glow Studio does makeup here. Their photos are pictures the
// founder generates for them (public/dev/hero/src/<who>.webp), never a real client's.

const s = (id: string, name: string, price: number, minutes: number, duration: string, description: string, imageUrl?: string): ServiceItem => ({ id, name, price, priceKind: "fixed", minutes, duration, description, imageUrl });

const WHO = {
  glow: {
    slug: "glowstudio",
    look: "soft",
    line: "Bridal and creative makeup in Lekki.",
    services: [
      s("g1", "Creative glam", 35000, 90, "1 hr 30 min", "Editorial makeup with gold leaf and lashes.", "/dev/hero/src/glow-service.webp"),
      s("g2", "Birthday glam", 40000, 90, "1 hr 30 min", "Full glam for your shoot or party, lashes included."),
      s("g3", "Bridal trial", 60000, 120, "2 hrs", "We try your wedding look together and take photos."),
    ],
  },
  imole: {
    slug: "imole-studio",
    look: "photography",
    line: null,
    services: [
      s("i1", "Birthday portraits", 60000, 60, "1 hr", "1 outfit, 10 edited photos"),
      s("i2", "Couples & pre-wedding", 120000, 120, "2 hrs", "2 looks, 20 edited photos"),
      s("i3", "Family portraits", 90000, 60, "1 hr", "Up to 6 people, 15 edited photos"),
      s("i4", "Headshots", 35000, 30, "30 min", "3 edited photos, same-week delivery"),
    ],
  },
} as const;

export default function Page({ params }: { params: Promise<{ who: string }> }) {
  if (process.env.NODE_ENV === "production") notFound();
  return (
    <Suspense>
      <Studio params={params} />
    </Suspense>
  );
}

async function Studio({ params }: { params: Promise<{ who: string }> }) {
  await connection();
  const { who } = await params;
  const w = WHO[who as keyof typeof WHO];
  const found = w && (await getBusinessBySlug(w.slug));
  if (!found) notFound();
  const photo = existsSync(join(process.cwd(), "public/dev/hero/src", `${who}.webp`)) ? `/dev/hero/src/${who}.webp` : undefined;
  const services = [...w.services];
  const b: Business = { ...found.business, services, logoUrl: undefined, page: { ...found.business.page, heroImageUrl: photo, ...(w.line ? { subline: w.line } : {}) } };
  const props = {
    b,
    live: undefined,
    next: undefined,
    reviews: [],
    sections: new Set(visibleSections(b, { reviews: 0 })),
    book: "#book",
    bookProps: { href: "#book", target: "_blank", rel: "noopener noreferrer", "data-book": "" },
    sheet: true,
    serviceLinks: services.map(() => "#book"),
    deposits: Object.fromEntries(services.map((x) => [x.id!, x.price! * 30])),
  };
  return (
    <div className={bizSerif.variable}>
      {w.look === "soft" ? <SoftPage {...props} /> : <PhotoPage {...props} />}
      <BookingFlow
        // Glow Studio's free times for both: the demo photographer hasn't set bookings up.
        business={{ slug: "glowstudio", name: b.name, workPlace: "shop", travelFee: 0, reach: "", city: b.city, state: b.state, address: b.address || `${b.area}, ${b.city}`, rules: [], deposit: { mode: "percent", percent: 30, counts: true } }}
        services={services}
        theme={sheetTheme(w.look, undefined, b.brandColor, b.onBrandColor)}
      />
    </div>
  );
}
