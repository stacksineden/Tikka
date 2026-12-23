import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { TeamScreen } from "@/components/circle/TeamScreen";
import { LoadingGrid } from "@/components/ui/Loading";
import { getCircle } from "@/lib/circle-data";
import { getBusiness } from "@/lib/data";
import { plusUnlocked } from "@/lib/plus";
import { getQuote } from "@/lib/quotes-data";
import { getOwnerUser } from "@/lib/session";
import { siteUrl } from "@/lib/supabase/env";

// The team on one job (lib/circle.ts). Owners only: it holds numbers and amounts.

export const metadata: Metadata = { title: "Your circle" };

async function Team({ params }: { params: Promise<{ id: string }> }) {
  await connection();
  const user = await getOwnerUser();
  if (!user) redirect("/app/redeem");
  const b = await getBusiness(user);
  if (!b) redirect("/app");
  const { id } = await params;
  const [q, people] = await Promise.all([getQuote(user, b, id), getCircle(user, b)]);
  if (!q) notFound();
  return (
    <div className="mx-auto grid max-w-2xl gap-5 px-4 pb-10 pt-4 sm:px-6 lg:pt-8">
      <TeamScreen q={q} people={people} businessName={b.name} site={siteUrl()} now={new Date().toISOString()} plus={plusUnlocked(b)} />
    </div>
  );
}

export default function TeamPage({ params }: { params: Promise<{ id: string }> }) {
  return (
    <Suspense fallback={<LoadingGrid className="mx-auto max-w-2xl px-4 pt-4" />}>
      <Team params={params} />
    </Suspense>
  );
}
