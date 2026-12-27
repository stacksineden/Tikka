import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { PriceOffersScreen } from "@/components/price-offers/PriceOffersScreen";
import { LoadingGrid } from "@/components/ui/Loading";
import { todayKey } from "@/lib/bookings";
import { getBusiness } from "@/lib/data";
import { bookableOnline } from "@/lib/page";
import { offerPrices, takesBudget } from "@/lib/price-offers";
import { getPriceOffers } from "@/lib/price-offers-data";
import { getOwnerUser } from "@/lib/session";

// Price offers (lib/price-offers.ts): clients' budgets waiting for a yes or no. Owners only: it holds
// clients' numbers (rule 4) and their last prices.

export const metadata: Metadata = { title: "Price offers" };

async function Offers() {
  await connection();
  const user = await getOwnerUser();
  if (!user) redirect("/app/redeem");
  const b = await getBusiness(user);
  if (!b) redirect("/app");
  const book = await getPriceOffers(user, b);
  return (
    <div className="mx-auto grid max-w-2xl gap-5 px-4 pb-10 pt-4 sm:px-6 lg:pt-8">
      <PriceOffersScreen
        business={b.name}
        slug={b.slug}
        book={book}
        today={todayKey(new Date())}
        services={b.services.filter((s) => takesBudget(s) && bookableOnline(s)).map((s) => ({ name: s.name, prices: offerPrices(s) }))}
      />
    </div>
  );
}

export default function PriceOffersPage() {
  return (
    <Suspense fallback={<LoadingGrid className="mx-auto max-w-2xl px-4 pt-4" />}>
      <Offers />
    </Suspense>
  );
}
