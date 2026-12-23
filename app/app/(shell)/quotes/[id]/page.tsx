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
import { getOwnerUser } from "@/lib/session";

export const metadata: Metadata = { title: "Change the quote" };

async function Form({ params }: { params: Promise<{ id?: string }> }) {
  await connection();
  const user = await getOwnerUser();
  if (!user) redirect("/app/redeem");
  const b = await getBusiness(user);
  if (!b) redirect("/app");
  const { id } = await params;
  const quote = id ? await getQuote(user, b, id) : null;
  if (id && (!quote || quote.status === "booked" || quote.status === "paying")) notFound();
  return (
    <div className="mx-auto grid max-w-2xl gap-5 px-4 pb-10 pt-4 sm:px-6 lg:pt-8">
      <QuoteForm quote={quote ?? undefined} quick={quickLines(b.services)} minDay={watParts(new Date()).day} people={await getCircle(user, b)} plus={plusUnlocked(b)} />
    </div>
  );
}

export default function QuoteFormPage({ params }: { params: Promise<{ id?: string }> }) {
  return (
    <Suspense fallback={<LoadingGrid className="mx-auto max-w-2xl px-4 pt-4" />}>
      <Form params={params} />
    </Suspense>
  );
}
