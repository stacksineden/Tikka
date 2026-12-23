import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { StatementView } from "@/components/statement/StatementView";
import { sampleStatement } from "@/lib/statement-sample";

// DEV ONLY: the business statement with a made-up year (?m=3, ?spending=no, ?empty=1). The PDF: /dev/statement/pdf.

type Params = Promise<{ m?: string; spending?: string; empty?: string }>;

export default function Page({ searchParams }: { searchParams: Params }) {
  if (process.env.NODE_ENV === "production") notFound();
  return (
    <div className="mx-auto grid max-w-2xl gap-4 px-4 pb-10 pt-4 sm:px-6">
      <h1 className="text-heading">Business statement</h1>
      <Suspense>
        <Sample searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function Sample({ searchParams }: { searchParams: Params }) {
  await connection();
  const { m, spending, empty } = await searchParams;
  if (empty) return <StatementView s={null} choices={[]} length={0} business="Glow Studio" />;
  return <StatementView {...sampleStatement({ months: m, spending: spending !== "no" })} business="Glow Studio" base="/dev/statement" pdf="/dev/statement/pdf" />;
}
