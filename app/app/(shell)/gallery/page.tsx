import type { Metadata } from "next";
import { Images } from "lucide-react";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { type AddTo, GalleryHome } from "@/components/gallery/GalleryHome";
import { PlusGate } from "@/components/plus/PlusGate";
import { LoadingGrid } from "@/components/ui/Loading";
import { getBookings } from "@/lib/bookings-data";
import { getGallery } from "@/lib/client-files-data";
import { nameFor, namesByPhone } from "@/lib/clients";
import { getClients } from "@/lib/clients-data";
import { getBusiness } from "@/lib/data";
import { shortDate } from "@/lib/format";
import { daysToDeletion, deletedOn, galleryClients } from "@/lib/gallery";
import { plusUnlocked } from "@/lib/plus";
import { getOwnerUser } from "@/lib/session";

// The gallery (docs/FILE_DELIVERY.md): every client's photos and videos, kept while the plan lasts.
// Owners only. After the plan ends they can look, save and delete until the day the files go.

export const metadata: Metadata = { title: "Gallery" };

const DAY = 86_400_000;

async function Gallery() {
  await connection();
  const user = await getOwnerUser();
  if (!user) redirect("/app/redeem");
  const b = await getBusiness(user);
  if (!b) redirect("/app");
  const now = new Date();
  const plus = plusUnlocked(b, now);
  const g = await getGallery(user, b);
  if (!g) return <p className="text-body rounded-card border border-line bg-surface-raised p-4">We couldn&apos;t open your gallery. Check your network and open this page again.</p>;
  if (!plus && g.folders.length === 0)
    return <PlusGate title="Keep every client's photos and videos in one place" lines={["Full quality, off your phone", "Send them to your client with one link", "Put your best ones on your page in one tap"]} />;
  const [clients, bookings] = await Promise.all([getClients(user), plus ? getBookings(user, new Date(now.getTime() - 400 * DAY), new Date(now.getTime() + 60 * DAY)) : []]);
  const names = namesByPhone(clients);
  // The visits closest to today first: finished work is what they're adding.
  const near = (iso: string) => Math.abs(new Date(iso).getTime() - now.getTime());
  const to: AddTo[] = bookings
    .filter((k) => k.status === "booked" || k.status === "arrived")
    .sort((x, y) => near(x.startsAt) - near(y.startsAt))
    .slice(0, 300)
    .map((k) => ({ id: k.id, name: nameFor(names, k.phone, k.firstName), what: k.service, phone: k.phone, online: k.source !== "owner", when: shortDate(k.startsAt) }));
  return (
    <GalleryHome
      clients={galleryClients(g.folders, names, now)}
      used={g.used}
      limit={g.limit}
      ends={plus || !g.endsOn ? undefined : { on: deletedOn(g.endsOn), days: daysToDeletion(g.endsOn, now) }}
      bookings={to}
      business={{ name: b.name, slug: b.slug, collections: (b.collections ?? []).map(({ id, name, serviceName }) => ({ id, name, serviceName })) }}
    />
  );
}

export default function GalleryPage() {
  return (
    <div className="mx-auto grid max-w-4xl grid-cols-1 gap-5 px-4 pt-4 pb-10 sm:px-6 lg:pt-8">
      <h1 className="text-heading inline-flex items-center gap-2">
        <Images size={26} aria-hidden="true" /> Gallery
      </h1>
      <Suspense fallback={<LoadingGrid />}>
        <Gallery />
      </Suspense>
    </div>
  );
}
