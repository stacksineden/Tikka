import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { RedeemScreen } from "@/components/redeem/RedeemScreen";
import { BookingsBoard } from "@/components/bookings/BookingsBoard";
import { todayKey,watInstant } from "@/lib/bookings";
import { getBookings,getBookingSetup,getMyBookingPerson,getMyTimeOff } from "@/lib/bookings-data";
import { getLooks } from "@/lib/looks-data";
import { StaffDay } from "@/components/bookings/StaffDay";
import { StayFresh } from "@/components/payments/StayFresh";
import { StaffAlertsCard } from "@/components/alerts/LeadAlerts";
import { TimeOffCard } from "@/components/bookings/TimeOffCard";
import { getBusiness,isDbId,memberBusinessId } from "@/lib/data";
import { pushConfigured } from "@/lib/push";
import { getSessionUser } from "@/lib/session";
import { LoadingGrid } from "@/components/ui/Loading";

export const metadata: Metadata = { title: "Redeem" };

async function Redeem({ searchParams }: { searchParams: Promise<{ c?: string }> }) {
  const user = await getSessionUser();
  if (!user) redirect("/sign-in?next=/app/redeem");
  const ownerId = await memberBusinessId(user);
  const b = ownerId ? await getBusiness({ id: ownerId }) : null;
  if (!b) {
    if (user.role === "owner") redirect("/app/start");
    return (
      <div className="mx-auto max-w-md px-4 py-10">
        <h1 className="text-heading">Redeem</h1>
        <p className="text-body-lg mt-3 text-ink-muted">You&apos;re not on a team any more. Ask the business owner to invite you again.</p>
      </div>
    );
  }
  // Staff the owner has named open on their own day; a scanned Tikka (?c=) still puts its code first.
  const me = user.role === "staff" ? await getMyBookingPerson(user) : null;
  if (me) {
    const counter = <RedeemScreen businessName={b.name} prefix={b.codePrefix} isOwner={false} />;
    const scanned = !!(await searchParams).c;
    return (
      <>
        {scanned && counter}
        <Suspense fallback={<LoadingGrid tiles={0} className="mx-auto max-w-md px-4 pt-4" />}>
          <MyDay user={user} name={me} businessName={b.name} businessId={b.id} />
        </Suspense>
        {!scanned && counter}
      </>
    );
  }
  return (
    <>
      <RedeemScreen businessName={b.name} prefix={b.codePrefix} isOwner={user.role === "owner"} />
      {/* Staff can't open Today or Calendar, so they mark who came in here. The owner
          does that on Today, so they don't get the list twice. */}
      {user.role !== "owner" && (
        <Suspense>
          <TodayAtCounter user={user} businessName={b.name} businessId={b.id} />
        </Suspense>
      )}
    </>
  );
}

/** Staff on the owner's list: their own bookings today and the next 7 days, alerts on this phone, and their days off (docs/STAFF_CALENDARS.md). */
async function MyDay({ user, name, businessName, businessId }: { businessId: string; user: NonNullable<Awaited<ReturnType<typeof getSessionUser>>>; name: string; businessName: string }) {
  await connection();
  const day = todayKey(new Date());
  const [looks, setup, off, list] = await Promise.all([getLooks(businessId), getBookingSetup(user), getMyTimeOff(user), getBookings(user, new Date(watInstant(day, 0)), new Date(watInstant(day, 8 * 24 * 60)))]);
  const all = list.filter((x) => x.status !== "cancelled").map((x) => ({ ...x, phone: undefined }));
  const today = all.filter((x) => todayKey(new Date(x.startsAt)) === day);
  return (
    <div className="mx-auto grid max-w-md gap-4 px-4 pt-5 pb-6">
      <StayFresh waiting={false} slow={60_000} />
      <h1 className="text-heading">Hi {name}</h1>
      {isDbId(user.id) && pushConfigured() && <StaffAlertsCard vapidKey={process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY!} />}
      {setup?.setUp && <StaffDay bookings={all.filter((x) => x.mine || today.includes(x))} todayIds={today.map((x) => x.id)} base={{ capacity: setup.capacity, noticeMinutes: setup.noticeMinutes, aheadDays: setup.aheadDays }} businessName={businessName} looks={looks} />}
      <TimeOffCard off={off} />
    </div>
  );
}

/** Today's bookings at the counter (docs/BOOKINGS.md journey 10): Arrived and No-show, never numbers. */
async function TodayAtCounter({ user, businessName, businessId }: { businessId: string; user: NonNullable<Awaited<ReturnType<typeof getSessionUser>>>; businessName: string }) {
  const setup = await getBookingSetup(user);
  if (!setup?.setUp) return null;
  await connection();
  const day = todayKey(new Date());
  const list = await getBookings(user, new Date(watInstant(day, 0)), new Date(watInstant(day, 24 * 60)));
  if (!list.some((x) => x.status !== "cancelled")) return null;
  return (
    <div className="mx-auto grid max-w-md gap-2 px-4 pb-10">
      {user.role === "staff" && <p className="text-caption text-ink-muted">Today&apos;s bookings: tap Arrived when someone comes in, or No-show if they don&apos;t.</p>}
      <BookingsBoard
        bookings={list.filter((x) => x.status !== "cancelled").map((x) => ({ ...x, phone: undefined }))}
        blocks={[]}
        services={[]}
        base={{ capacity: setup.capacity, noticeMinutes: setup.noticeMinutes, aheadDays: setup.aheadDays }}
        businessName={businessName}
        looks={await getLooks(businessId)}
        staff
        todayOnly
      />
    </div>
  );
}

export default function Page({ searchParams }: { searchParams: Promise<{ c?: string }> }) {
  return (
    <Suspense fallback={<LoadingGrid tiles={0} className="mx-auto max-w-md" />}>
      <Redeem searchParams={searchParams} />
    </Suspense>
  );
}
