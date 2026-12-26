import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { BookingsBoard } from "@/components/bookings/BookingsBoard";
import { bookingBill } from "@/lib/bill";
import type { Booking } from "@/lib/bookings";
import { Rows } from "./Rows";

/** Development only: a visit covered by a free reward on Calendar (?book=1: booking someone in) and Today, made up. */
async function Page({ searchParams }: { searchParams: Promise<{ book?: string }> }) {
  await connection();
  const { book } = await searchParams;
  const at = new Date(new Date().getTime() + 26 * 3_600_000).toISOString();
  const one = (id: string, firstName: string, more: Partial<Booking>): Booking => ({ id, service: "Soft glam", minutes: 45, startsAt: at, endsAt: new Date(new Date(at).getTime() + 45 * 60_000).toISOString(), firstName, phone: "+2348030000001", source: "owner", status: "booked", code: `BK-${id}`, viewToken: "x", moved: false, createdAt: at, futureOffers: false, claimId: "c", priceKind: "fixed", priceKobo: 2_600_000, ...more }) as Booking;
  const list = [one("AAA", "Joy", { priceKobo: 0, paidInFull: true, tikkaOffKobo: 2_600_000 }), one("BBB", "Ada", {}), one("CCC", "Tola", { priceKobo: 2_100_000, tikkaOffKobo: 500_000 })];
  const day = { open: true, from: "09:00", to: "18:00" };
  return (
    <div className="mx-auto grid max-w-lg gap-6 p-4">
      <BookingsBoard
        bookings={list}
        blocks={[]}
        services={[{ id: "s1", name: "Soft glam", minutes: 45, item: { id: "s1", name: "Soft glam", price: 26000, priceKind: "fixed" } as never }]}
        base={{ capacity: 1, noticeMinutes: 0, aheadDays: 30, hours: { weekdays: day, saturday: day, sunday: day } }}
        businessName="Glow Studio"
        bills={Object.fromEntries(list.map((b) => [b.id, bookingBill(b)]))}
        prefill={book ? { name: "Joy", phone: "0803 000 0001", tikka: { claimId: "c", reward: "Free Christmas glam, photos + content video", useBy: "Use by 30 Dec" } } : undefined}
        openAdd={!!book}
      />
      <Rows />
    </div>
  );
}
export default function Dev(props: { searchParams: Promise<{ book?: string }> }) {
  if (process.env.NODE_ENV === "production") notFound();
  return (
    <Suspense>
      <Page {...props} />
    </Suspense>
  );
}
