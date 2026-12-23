import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { MonthLine } from "@/components/report/MonthLine";
import { MonthReportView } from "@/components/report/MonthReportView";
import { sampleReport } from "@/lib/month-report-sample";

// DEV ONLY: the monthly report with a made-up December (?spending=no hides spending, ?free=1 what Free sees). The PDF: /dev/report/pdf.

export default function Page({ searchParams }: { searchParams: Promise<{ spending?: string; free?: string }> }) {
  if (process.env.NODE_ENV === "production") notFound();
  return (
    <div className="mx-auto grid max-w-2xl gap-4 px-4 pb-10 pt-4 sm:px-6">
      <h1 className="text-heading">Monthly report</h1>
      <Suspense>
        <Sample searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function Sample({ searchParams }: { searchParams: Promise<{ spending?: string; free?: string }> }) {
  await connection();
  const { spending, free } = await searchParams;
  if (free) return <MonthLine month="2026-12" people={sampleReport({ spending: true }).people} running={false} />;
  return <MonthReportView r={sampleReport({ spending: spending !== "no" })} first="2026-11" last="2027-01" spark="Ada" />;
}
