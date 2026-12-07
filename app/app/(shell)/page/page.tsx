import type { Metadata } from "next";
import { ExternalLink } from "lucide-react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { PageEditor } from "@/components/page/PageEditor";
import { getBookingSetup } from "@/lib/bookings-data";
import { getBusiness, getPortfolioPlan } from "@/lib/data";
import { pageChecklist } from "@/lib/page";
import { getOwnerUser } from "@/lib/session";
import { LoadingGrid } from "@/components/ui/Loading";
import { SharePage } from "@/components/page/SharePage";
import { PageVisits } from "@/components/page/PageVisits";
import { IdCheckedNote } from "@/components/payments/IdCheckedNote";
import { getPageVisitStats } from "@/lib/page-visits-data";

export const metadata: Metadata = { title: "Your page" };

async function Editor() {
  const user = await getOwnerUser();
  if (!user) redirect("/app/redeem");
  const b = await getBusiness(user);
  if (!b) redirect("/app/setup");
  const [plan, setup, visits] = await Promise.all([getPortfolioPlan(user), getBookingSetup(user), getPageVisitStats(user)]);
  const steps = pageChecklist(b);
  const done = steps.filter((x) => x.done).length;
  return (
    <>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-heading">Your page</h1>
          <p className="text-body mt-1 text-ink-muted">
            Your free website at <span className="font-semibold text-ink">usetikka.com/{b.slug}</span>. Put it in your Instagram and WhatsApp bio.
          </p>
        </div>
        <Link href={`/${b.slug}`} target="_blank" className="btn">
          <ExternalLink />
          View page
        </Link>
      </div>
      {b.idChecked && <IdCheckedNote slug={b.slug} link={false} />}
      {visits && <PageVisits stats={visits} slug={b.slug} />}
      {done < steps.length && (
        <div className="rounded-card border border-line bg-surface-raised p-4">
          <p className="text-label">
            Finish your page · {done} of {steps.length}
          </p>
          <ul className="text-caption mt-1 flex flex-wrap gap-x-4 gap-y-1 text-ink-muted">
            {steps.map((x) => (
              <li key={x.id} className={x.done ? "text-success line-through" : ""}>
                {x.label}
              </li>
            ))}
          </ul>
        </div>
      )}
      <SharePage slug={b.slug} name={b.name} />
      <PageEditor key={b.slug} business={b} plan={plan} bookingsOn={!!setup?.enabled} />
    </>
  );
}

export default function YourPage() {
  return (
    <div className="mx-auto grid max-w-3xl grid-cols-[minmax(0,1fr)] gap-4 px-4 pb-10 pt-6 sm:px-6 lg:px-8 lg:pt-8">
      <Suspense fallback={<LoadingGrid />}>
        <Editor />
      </Suspense>
    </div>
  );
}
