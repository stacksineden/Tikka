import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { BizPricing } from "@/components/landing/ForBusinesses";
import { ComparePlans } from "@/components/plus/ComparePlans";
import { PlanCards } from "@/components/plus/PlanCards";
import { SPACE_BYTES, type Plan } from "@/lib/plus";
import type { PlusState } from "@/lib/plus-db";

// Free, Tikka Plus and Tikka Pro with made-up businesses (development only): ?plan=free|plus|pro|over.

const DAY = 86_400_000;
const inDays = (n: number) => new Date(Date.now() + n * DAY).toISOString();
const base = { priceKobo: 1_000_000, proKobo: 2_500_000, days: 30, quarter: { priceKobo: 6_500_000, days: 90, drops: 3 }, dropLeft: false, dropsLeft: 0 };
const state = (plan: Plan, more: Partial<PlusState>): PlusState => ({ ...base, plan, spaceUsed: 0, spaceLimit: SPACE_BYTES[plan], ...more });

async function Plans({ searchParams }: { searchParams: PageProps<"/dev/plans">["searchParams"] }) {
  await connection();
  const { plan } = await searchParams;
  const s =
    plan === "plus"
      ? state("plus", { until: inDays(20), spaceUsed: 12_400_000_000 })
      : plan === "pro"
        ? state("pro", { until: inDays(50), proUntil: inDays(30), spaceUsed: 84_000_000_000 })
        : plan === "over"
          ? state("plus", { until: inDays(9), spaceUsed: 61_000_000_000 })
          : state("free", { spaceUsed: 300_000_000 });
  return (
    <>
      <div className="mx-auto grid max-w-xl grid-cols-1 gap-5 px-4 py-6">
        <h1 className="text-heading">Your plan</h1>
        <PlanCards state={s} />
        <ComparePlans />
      </div>
      <BizPricing plusKobo={base.priceKobo} proKobo={base.proKobo} quarterKobo={base.quarter.priceKobo} transfers />
    </>
  );
}

export default function DevPlans(props: PageProps<"/dev/plans">) {
  if (process.env.NODE_ENV === "production") notFound();
  return (
    <Suspense>
      <Plans searchParams={props.searchParams} />
    </Suspense>
  );
}
