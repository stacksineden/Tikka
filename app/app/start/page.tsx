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
  if (b && !b.trades?.length) redirect("/app");
  // Came through someone's /join link: show who, so they can see it's right (or change it).
  const code = real ? (await cookies()).get(REF_COOKIE)?.value : undefined;
  const who = code ? await dbReferralWho(code).catch(() => null) : null;
  // Paid by transfer, the bank account comes into setup (docs/DIRECT_TRANSFERS.md §12).
  // The demo can try it either way: "Start a new business (demo, paid by bank transfer)" adds ?transfers=1.
  const transfers = real ? await dbDirectTransfersOn() : (await searchParams).transfers === "1";
  return <StartFlow real={real} transfers={transfers} ownerName={user.name} referredBy={who && code ? { code, name: who.name } : undefined} />;
}

export default function StartPage(props: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  return (
    <Suspense fallback={<LoadingGrid className="mx-auto min-h-dvh max-w-xl px-4 py-6" />}>
      <Start searchParams={props.searchParams} />
    </Suspense>
  );
}
