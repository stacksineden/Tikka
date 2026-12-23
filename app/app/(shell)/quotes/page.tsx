import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { QuoteList } from "@/components/quotes/QuoteList";
import { LoadingGrid } from "@/components/ui/Loading";
import { getCircle } from "@/lib/circle-data";
import { getBusiness } from "@/lib/data";
import { getQuotes } from "@/lib/quotes-data";
import { getQuoteRequests } from "@/lib/quote-requests-data";
import { getOwnerUser } from "@/lib/session";

// Quotes (lib/quotes.ts): jobs the owner prices after talking, like a wedding. Owners only (rule 4).

export const metadata: Metadata = { title: "Quotes" };

async function Quotes({ searchParams }: { searchParams: Promise<{ saved?: string }> }) {
  await connection();
  const user = await getOwnerUser();
  if (!user) redirect("/app/redeem");
  const b = await getBusiness(user);
  if (!b) redirect("/app");
  const [quotes, requests, circle, { saved }] = await Promise.all([getQuotes(user, b), getQuoteRequests(user, b), getCircle(user, b), searchParams]);
  return (
    <div className="mx-auto grid max-w-2xl gap-5 px-4 pb-10 pt-4 sm:px-6 lg:pt-8">
      <QuoteList quotes={quotes} requests={requests} circle={circle.length} businessName={b.name} fresh={typeof saved === "string" ? saved : undefined} />
    </div>
  );
}

export default function QuotesPage({ searchParams }: { searchParams: Promise<{ saved?: string }> }) {
  return (
    <Suspense fallback={<LoadingGrid className="mx-auto max-w-2xl px-4 pt-4" />}>
      <Quotes searchParams={searchParams} />
    </Suspense>
  );
}
