"use client";

import { ClientGallery } from "@/components/gallery/ClientGallery";
import { GalleryHome } from "@/components/gallery/GalleryHome";
import type { GalleryFolder } from "@/lib/client-files-data";
import { galleryClients } from "@/lib/gallery";

const business = { name: "Glow Studio", slug: "glow-studio", collections: [{ id: "c1", name: "Bridal" }, { id: "c2", name: "Owambe" }] };

export function DevGallery({ view, now, pics }: { view: string; now: string; pics: string[] }) {
  const pic = (id: string) => pics[Number(id.replace(/\D/g, "")) % pics.length];
  const at = (d: number) => new Date(Date.parse(now) + d * 86_400_000).toISOString();
  const file = (n: number, onLink = false) => ({ id: `f${n}`, name: `IMG_${2040 + n}.JPG`, kind: n % 5 === 4 ? ("video" as const) : ("photo" as const), mime: "image/jpeg", bytes: n % 5 === 4 ? 410e6 : 12e6, preview: n !== 7, done: true, fingerprint: `${n}`, onLink });
  const f = (id: string, name: string, x: Partial<GalleryFolder>): GalleryFolder => ({ id, bookingId: id, name, phone: `+23480${id}`, service: "Bridal makeup", startsAt: at(-3), online: true, kept: true, count: 14, bytes: 2.1e9, cover: `f${id}`, ...x });
  const folders = [
    f("1", "Bisi", {}),
    f("2", "Tolu", { sentAt: at(-5), endsAt: at(9), count: 32, bytes: 4.6e9 }),
    f("3", "Amaka", { sentAt: at(-4), endsAt: at(10), downloadedAt: at(-3), count: 8, bytes: 640e6 }),
    f("4", "Oluwafunmilayo Adebayo-Johnson", { sentAt: at(-40), endsAt: at(-26), count: 21, bytes: 3.3e9 }),
    f("5", "Zainab", { count: 1, bytes: 8e6, cover: undefined }),
    f("6", "Ngozi", { sentAt: at(-20), endsAt: at(-6), count: 11, bytes: 1.7e9 }),
  ];
  const ended = view.startsWith("ended");
  if (view === "client" || view === "ended-client" || view === "sent-client")
    return (
      <>
        <h1 className="text-heading">Bisi</h1>
        <ClientGallery name="Bisi" folders={[f("1", "Bisi", { ...(view === "sent-client" ? { sentAt: at(-2), endsAt: at(12) } : {}), files: Array.from({ length: 14 }, (_, n) => file(n, view === "sent-client" && n < 12)) }), f("9", "Bisi", { service: "Soft glam", files: [file(2), file(3)], count: 3 })]} when={{ 1: "Sat 26 Dec", 9: "Fri 6 Nov" }} now={now} ended={ended} business={business} thumb={pic} />
      </>
    );
  return (
    <>
      <h1 className="text-heading">Gallery</h1>
      <GalleryHome clients={view === "empty" ? [] : galleryClients(view === "two" ? folders.slice(1, 3) : folders, {}, new Date(now))} used={view === "empty" ? 0 : view === "full" ? 46e9 : 12.4e9} limit={50e9} ends={ended ? { on: "Wednesday 27 January", days: view === "ended-soon" ? 1 : 15 } : undefined} bookings={folders.map((x) => ({ id: x.id, name: x.name, what: x.service, phone: x.phone, online: true, when: "Sat 26 Dec" }))} business={business} thumb={pic} />
    </>
  );
}
