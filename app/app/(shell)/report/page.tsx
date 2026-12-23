import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { MonthLine } from "@/components/report/MonthLine";
import { MonthReportView } from "@/components/report/MonthReportView";
import { LoadingGrid } from "@/components/ui/Loading";
import { assistantName } from "@/lib/assistant-name";
import { getBusiness } from "@/lib/data";
import { newExperience } from "@/lib/experience";
import { SPARK_ON } from "@/lib/features";
import { monthKeyOf } from "@/lib/month-report";
import { getMonthPeople, getMonthReport } from "@/lib/month-report-data";
import { plusUnlocked } from "@/lib/plus";
import { getOwnerUser } from "@/lib/session";

// Monthly report (23 Dec 2026, docs/PLUS_PHASES.md phase 2 step 5): the whole month with Tikka Plus;
// Free sees one real line, who came in and how many were new. Owners only.

export const metadata: Metadata = { title: "Monthly report" };

async function Report({ searchParams }: { searchParams: Promise<{ m?: string }> }) {
  await connection();
  const user = await getOwnerUser();
  if (!user) redirect("/app/redeem");
  const b = await getBusiness(user);
  if (!b) redirect("/app");
  const { m } = await searchParams;
  const now = new Date();

  if (!plusUnlocked(b)) {
    const { key, people } = await getMonthPeople(user, m, now);
    return <MonthLine month={key} people={people} running={key === monthKeyOf(now)} />;
  }

  const { report, first, last } = await getMonthReport(user, b, m, now);
  return <MonthReportView r={report} first={first} last={last} spark={SPARK_ON && newExperience(b) ? assistantName(b) : null} />;
}

export default function ReportPage({ searchParams }: { searchParams: Promise<{ m?: string }> }) {
  return (
    <div className="mx-auto grid max-w-2xl gap-4 px-4 pb-10 pt-4 sm:px-6 lg:pt-8">
      <h1 className="text-heading">Monthly report</h1>
      <Suspense fallback={<LoadingGrid />}>
        <Report searchParams={searchParams} />
      </Suspense>
    </div>
  );
}
