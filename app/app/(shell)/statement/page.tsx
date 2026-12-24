import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { PlusGate } from "@/components/plus/PlusGate";
import { StatementView } from "@/components/statement/StatementView";
import { LoadingGrid } from "@/components/ui/Loading";
import { getBusiness } from "@/lib/data";
import { plusUnlocked } from "@/lib/plus";
import { getOwnerUser } from "@/lib/session";
import { getStatement } from "@/lib/statement-data";

// Business statement (23 Dec 2026, docs/PLUS_PHASES.md phase 4): what the business earned, day by day,
// for an accountant, a bank or a lender. Tikka Plus, owners only.

export const metadata: Metadata = { title: "Business statement" };

async function Screen({ searchParams }: { searchParams: Promise<{ m?: string }> }) {
  await connection();
  const user = await getOwnerUser();
  if (!user) redirect("/app/redeem");
  const b = await getBusiness(user);
  if (!b) redirect("/app");
  if (!plusUnlocked(b))
    return (
      <PlusGate
        title="Show your accountant or bank what your business earns"
        lines={["Up to 12 months: what came in, what you spent and what you kept, every payment day by day", "Made from what you already mark on Today and Money, so there's nothing new to fill in", "A PDF you can print or send on WhatsApp"]}
      />
    );
  const { m } = await searchParams;
  return <StatementView {...await getStatement(user, m, new Date())} business={b.name} />;
}

export default function StatementPage({ searchParams }: { searchParams: Promise<{ m?: string }> }) {
  return (
    <div className="mx-auto grid max-w-2xl gap-4 px-4 pb-10 pt-4 sm:px-6 lg:pt-8">
      <div className="grid gap-1">
        <h1 className="text-heading">Business statement</h1>
        <p className="text-body text-ink-muted">Every payment day by day, for your accountant, a bank or a lender.</p>
      </div>
      <Suspense fallback={<LoadingGrid />}>
        <Screen searchParams={searchParams} />
      </Suspense>
    </div>
  );
}
