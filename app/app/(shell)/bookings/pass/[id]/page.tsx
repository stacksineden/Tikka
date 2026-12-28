import { YOUR_CIRCLE } from "@/lib/features";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { PassScreen } from "@/components/circle/PassScreen";
import { StayFresh } from "@/components/payments/StayFresh";
import { PlusGate } from "@/components/plus/PlusGate";
import { LoadingGrid } from "@/components/ui/Loading";
import { getBookings } from "@/lib/bookings-data";
import { getCircle } from "@/lib/circle-data";
import { getBusiness } from "@/lib/data";
import { getPasses } from "@/lib/pass-job-data";
import { plusUnlocked } from "@/lib/plus";
import { getOwnerUser } from "@/lib/session";
import { siteUrl } from "@/lib/supabase/env";

// Passing one booking to someone in the circle (lib/pass-job.ts), and what's owed after. Owners only.

export const metadata: Metadata = { title: "Pass this job" };
const DAY = 86_400_000;

async function Pass({ params }: { params: Promise<{ id: string }> }) {
  await connection();
  const user = await getOwnerUser();
  if (!user) redirect("/app/redeem");
  const biz = await getBusiness(user);
  if (!biz) redirect("/app");
  const { id } = await params;
  const now = new Date();
  const [passes, people, list] = await Promise.all([
    getPasses(user, biz),
    getCircle(user, biz),
    getBookings(user, new Date(now.getTime() - 400 * DAY), new Date(now.getTime() + 400 * DAY)),
  ]);
  const b = list.find((x) => x.id === id);
  if (!b) notFound();
  const pass = passes.find((p) => p.bookingId === id) ?? null;
  // Hidden (lib/features.ts), except for a job already being passed.
  if (!YOUR_CIRCLE && !pass) redirect("/app/bookings");
  const open = b.status === "booked" && Date.parse(b.startsAt) > now.getTime();
  const wrap = "mx-auto grid max-w-2xl gap-5 px-4 pb-10 pt-4 sm:px-6 lg:pt-8";
  if (!open && pass?.state !== "moved") {
    return (
      <div className={wrap}>
        <h1 className="text-heading">This booking can&apos;t be passed</h1>
        <p className="text-body text-ink-muted">Only a booking that&apos;s still to come can go to someone else.</p>
        <Link href="/app/bookings" className="btn btn-secondary justify-self-start">
          Back to Calendar
        </Link>
      </div>
    );
  }
  if (!pass && !plusUnlocked(biz)) {
    return (
      <div className={wrap}>
        <Link href="/app/bookings" className="text-label -mb-3 inline-flex min-h-11 items-center text-ink-muted">
          ← Calendar
        </Link>
        <PlusGate title="Can't do a job? Pass it to someone you trust" lines={["Pick someone from your circle and what you keep", "Your client sees their work and agrees first", "Same time, same price for your client"]} />
      </div>
    );
  }
  const paid = b.depositPaidKobo ?? 0;
  return (
    <div className={wrap}>
      <StayFresh waiting={!!pass && ["asked", "accepted", "customer"].includes(pass.state)} />
      <PassScreen
        b={{ id: b.id, firstName: b.firstName, service: b.service, startsAt: b.startsAt, totalKobo: (b.priceKobo ?? 0) + (b.depositCounts === false ? paid : 0), paidKobo: paid }}
        pass={pass}
        people={people}
        businessName={biz.name}
        site={siteUrl()}
        now={now.toISOString()}
      />
    </div>
  );
}

export default function PassPage({ params }: { params: Promise<{ id: string }> }) {
  return (
    <Suspense fallback={<LoadingGrid className="mx-auto max-w-2xl px-4 pt-4" />}>
      <Pass params={params} />
    </Suspense>
  );
}
