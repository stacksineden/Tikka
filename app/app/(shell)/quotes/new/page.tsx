import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { QuoteForm } from "@/components/quotes/QuoteForm";
import { quickLines } from "@/components/quotes/quick-lines";
import { LoadingGrid } from "@/components/ui/Loading";
import { watParts } from "@/lib/bookings";
import { getCircle } from "@/lib/circle-data";
import { getBusiness } from "@/lib/data";
import { plusUnlocked } from "@/lib/plus";
import { getQuote } from "@/lib/quotes-data";
import { requestLines } from "@/lib/quote-requests";
import { getQuoteRequest } from "@/lib/quote-requests-data";
import { getOwnerUser } from "@/lib/session";

export const metadata: Metadata = { title: "Send a quote" };

async function Form({ params, searchParams }: { params: Promise<{ id?: string }>; searchParams: Promise<{ from?: string; team?: string }> }) {
  await connection();
  const user = await getOwnerUser();
  if (!user) redirect("/app/redeem");
  const b = await getBusiness(user);
  if (!b) redirect("/app");
  const [{ id }, { from, team }] = await Promise.all([params, searchParams]);
  const quote = id ? await getQuote(user, b, id) : null;
  if (id && (!quote || quote.status === "booked" || quote.status === "paying")) notFound();
  // Answering a bride's request (Get a quote): start from what she asked, her service's lines first.
  const request = !id && typeof from === "string" ? await getQuoteRequest(user, b, from) : null;
  const service = request ? b.services.find((s) => s.name === request.service) : undefined;
  const people = await getCircle(user, b);
  const quick = quickLines(b.services);
  const mine = service ? quick.filter((l) => l.label.startsWith(service.name)) : [];
  return (
    <div className="mx-auto grid max-w-2xl gap-5 px-4 pb-10 pt-4 sm:px-6 lg:pt-8">
      <QuoteForm
        quote={quote ?? undefined}
        quick={[...mine, ...quick.filter((l) => !mine.includes(l))]}
        minDay={watParts(new Date()).day}
        request={request ?? undefined}
        people={people}
        plus={plusUnlocked(b)}
        withTeam={team === "1"}
        startLines={request ? requestLines(service, request.people) : []}
      />
    </div>
  );
}

export default function QuoteFormPage({ params, searchParams }: { params: Promise<{ id?: string }>; searchParams: Promise<{ from?: string; team?: string }> }) {
  return (
    <Suspense fallback={<LoadingGrid className="mx-auto max-w-2xl px-4 pt-4" />}>
      <Form params={params} searchParams={searchParams} />
    </Suspense>
  );
}
