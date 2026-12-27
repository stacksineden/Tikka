import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { TodayPage } from "@/components/today/TodayPage";
import { LoadingGrid } from "@/components/ui/Loading";
import { getBusiness } from "@/lib/data";
import { getSessionUser } from "@/lib/session";
import { setupFinished } from "@/lib/setup-state";

export const metadata: Metadata = { title: "Today" };

// The dashboard opens on Today, for every business. (The old drops-first Home, its welcome tour and card
// setup were taken out on 27 Dec 2026: only the retired demo still used them.)
async function Home() {
  const user = await getSessionUser();
  if (!user) redirect("/sign-in");
  if (user.role !== "owner") redirect("/app/redeem");
  const business = await getBusiness(user);
  // No business yet, or left setup after the services screen: setup, where they stopped.
  if (!business || !(await setupFinished(business))) redirect("/app/start");
  return <TodayPage user={user} business={business} />;
}

export default function DashboardHome() {
  return (
    <Suspense fallback={<LoadingGrid className="mx-auto max-w-6xl px-4 py-6 sm:px-6 lg:px-8 lg:py-8" />}>
      <Home />
    </Suspense>
  );
}
