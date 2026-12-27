import type { Metadata } from "next";
import { CheckPaymentsCard } from "@/components/transfers/CheckPaymentsCard";
import { dbPartPaidTransfers,dbUnsentTransfers,dbWaitingTransfers } from "@/lib/transfers-db";
import { CHECK_PAYMENTS_URL,probablyPaid } from "@/lib/transfers";
import { ChevronRight,Landmark } from "lucide-react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { MoneyScreen } from "@/components/money/MoneyScreen";
import { isPeriod } from "@/lib/money-report";
import { getBusiness,isDbId } from "@/lib/data";
import { dbTransfersPublic } from "@/lib/payouts-db";
import { getOwnerUser } from "@/lib/session";
import { LoadingGrid } from "@/components/ui/Loading";

export const metadata: Metadata = { title: "Money" };

// Money (REVENUE_PLAN 5.3): pay links and what came in. Owners only. Paystack pays the business the
// next working day; Tikka never holds the money.

async function Money({ searchParams }: { searchParams: Promise<{ p?: string }> }) {
  const user = await getOwnerUser();
  if (!user) redirect("/app/redeem");
  const b = await getBusiness(user);
  if (!b) redirect("/app/start");
  await connection();
  // Transfers customers say they sent, waiting for Got it (docs/DIRECT_TRANSFERS.md).
  const [transfers, transfersOn, unsent, parts] = isDbId(b.id)
    ? await Promise.all([
        dbWaitingTransfers(b.id).catch(() => []),
        dbTransfersPublic().catch(() => false),
        dbUnsentTransfers(b.id).catch(() => []),
        dbPartPaidTransfers(b.id).catch(() => []),
      ])
    : [[], false, [], []];
  const maybe = probablyPaid(unsent);
  // Waiting transfers get the big card; otherwise, with transfers on, a quiet way in to Check payments.
  const check = transfers.length > 0 || maybe.length > 0 || parts.length > 0 ? (
    <div>
      <CheckPaymentsCard rows={transfers} maybe={maybe} parts={parts} />
    </div>
  ) : (
    transfersOn && (
      <div>
        <Link href={CHECK_PAYMENTS_URL} className="flex min-h-11 items-center gap-3 rounded-card border border-line bg-surface-raised px-4 py-3">
          <Landmark size={20} className="shrink-0 text-ink-muted" aria-hidden="true" />
          <span className="min-w-0 flex-1">
            <b className="block">Check payments</b>
            <span className="text-caption block text-ink-muted">Bank transfers waiting for your answer, and payment links not marked as sent.</span>
          </span>
          <ChevronRight size={20} className="shrink-0 text-ink-muted" aria-hidden="true" />
        </Link>
      </div>
    )
  );
  const { p } = await searchParams;
  return <MoneyScreen user={user} period={isPeriod(p) ? p : "week"} top={check} />;
}

export default function Page({ searchParams }: { searchParams: Promise<{ p?: string }> }) {
  return (
    <div className="mx-auto grid max-w-6xl grid-cols-1 gap-4 px-4 pb-10 pt-6 sm:px-6 lg:px-8 lg:pt-8">
      <Suspense fallback={<LoadingGrid />}>
        <Money searchParams={searchParams} />
      </Suspense>
    </div>
  );
}
