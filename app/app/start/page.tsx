import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { StartFlow } from "@/components/start/StartFlow";
import { getBusiness, isDbId } from "@/lib/data";
import { demoAllowed, getSessionUser } from "@/lib/session";
import { LoadingGrid } from "@/components/ui/Loading";
import { cookies } from "next/headers";
import { REF_COOKIE } from "@/lib/pilot-db";
import { dbReferralWho } from "@/lib/partners-db";
import { dbDirectTransfersOn } from "@/lib/payouts-db";
import { getBookingSetup } from "@/lib/bookings-data";
import { setupFinished } from "@/lib/setup-state";
import { START_HOURS } from "@/lib/presets";

export const metadata: Metadata = { title: "Set up your business" };

// The new setup (docs/OWNER_JOURNEYS.md journey 1), for every new business (docs/DB_MOVE.md step 1).
// Real accounts save to Supabase; the demo saves to the demo store. A business set up the old way
// already has its page, so it goes to the dashboard (its "finish setting up" is step 8).
async function Start({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const user = await getSessionUser();
  if (!user) redirect("/sign-in?next=/app/start");
  if (user.role !== "owner") redirect("/app/redeem");
  const real = isDbId(user.id);
  if (!real && !demoAllowed) redirect("/sign-in");
  const b = await getBusiness(user);
  // Set up the old way, or setup already finished: the dashboard. A business still in setup (they left
  // after the services screen) picks up where it stopped, filled in from what's saved (14 Dec 2026).
  // `?live=1`: setup was just finished on this phone. Saving the last step refreshes this page, and
  // without it the redirect below would skip "Your page is live!" (and the ID card on it) (20 Dec 2026).
  const live = (await searchParams).live === "1";
  const finished = b ? !b.trades?.length || (await setupFinished(b)) : false;
  if (b && finished && !(live && b.trades?.length)) redirect("/app");
  const booking = b ? await getBookingSetup(user).catch(() => null) : null;
  // Came through someone's /join link: show who, so they can see it's right (or change it).
  const code = real ? (await cookies()).get(REF_COOKIE)?.value : undefined;
  const who = code ? await dbReferralWho(code).catch(() => null) : null;
  // Paid by transfer, the bank account comes into setup (docs/DIRECT_TRANSFERS.md §12).
  // The demo always goes the transfer way (startNewDemoBusiness() adds ?transfers=1), as production does.
  const transfers = real ? await dbDirectTransfersOn() : (await searchParams).transfers === "1";
  return (
    <StartFlow
      real={real}
      transfers={transfers}
      ownerName={user.name}
      draftKey={`tikka.setup.${user.id}`}
      referredBy={who && code ? { code, name: who.name } : undefined}
      live={finished && live}
      resume={
        b
          ? {
              slug: b.slug,
              trades: b.trades ?? [],
              name: b.name,
              brandColor: b.brandColor,
              logoUrl: b.logoUrl,
              tagline: b.tagline ?? "",
              state: b.state,
              city: b.city,
              area: b.area ?? "",
              workPlace: b.workPlace ?? "shop",
              services: b.services,
              photos: b.portfolio,
              collections: (b.collections ?? []).map((c) => ({ id: c.id, name: c.name })),
              hours: b.hours ?? START_HOURS,
              capacity: booking?.capacity ?? 1,
            }
          : undefined
      }
    />
  );
}

export default function StartPage(props: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  return (
    <Suspense fallback={<LoadingGrid className="mx-auto min-h-dvh max-w-xl px-4 py-6" />}>
      <Start searchParams={props.searchParams} />
    </Suspense>
  );
}
