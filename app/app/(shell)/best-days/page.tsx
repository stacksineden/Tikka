import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { BestDaysView } from "@/components/best-days/BestDaysView";
import { PlusGate } from "@/components/plus/PlusGate";
import { LoadingGrid } from "@/components/ui/Loading";
import { assistantName } from "@/lib/assistant-name";
import { bestDays } from "@/lib/best-days";
import { getClients } from "@/lib/clients-data";
import { getBusiness } from "@/lib/data";
import { plusUnlocked } from "@/lib/plus";
import { getOwnerUser } from "@/lib/session";
import { newExperience } from "@/lib/experience";
import { SPARK_ON } from "@/lib/features";

// Best days (23 Dec 2026, docs/PLUS_PHASES.md phase 4): which days and services bring in the most, and
// one thing to do about the quiet day. Tikka Plus, owners only; no customer's name leaves the server.

export const metadata: Metadata = { title: "Best days" };

async function Screen() {
  await connection();
  const user = await getOwnerUser();
  if (!user) redirect("/app/redeem");
  const b = await getBusiness(user);
  if (!b) redirect("/app");
  if (!plusUnlocked(b))
    return (
      <PlusGate
        title="Know your best days"
        lines={["The days that bring in the most, and the quiet ones to fill", "The services that pay best for an hour of your time", "Worked out from the visits you already mark on Today"]}
      />
    );
  return <BestDaysView x={bestDays(await getClients(user), b.hours, new Date())} spark={SPARK_ON && newExperience(b) ? assistantName(b) : null} />;
}

export default function BestDaysPage() {
  return (
    <div className="mx-auto grid max-w-2xl gap-4 px-4 pb-10 pt-4 sm:px-6 lg:pt-8">
      <h1 className="text-heading">Best days</h1>
      <Suspense fallback={<LoadingGrid />}>
        <Screen />
      </Suspense>
    </div>
  );
}
