import { PREPAID_VISITS } from "@/lib/features";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { PackagesScreen } from "@/components/packages/PackagesScreen";
import { PlusGate } from "@/components/plus/PlusGate";
import { LoadingGrid } from "@/components/ui/Loading";
import { todayKey } from "@/lib/bookings";
import { namesByPhone, nameFor } from "@/lib/clients";
import { getClients } from "@/lib/clients-data";
import { getBusiness, isDbId } from "@/lib/data";
import { packageChoices } from "@/lib/packages";
import { getPackages } from "@/lib/packages-data";
import { dbPayoutState } from "@/lib/payouts-db";
import { plusUnlocked } from "@/lib/plus";
import { getOwnerUser } from "@/lib/session";
import { siteUrl } from "@/lib/supabase/env";

// Prepaid packages (lib/packages.ts, docs/PACKAGES.md): what the owner sells, who has one and what's
// left on it. Owners only (rule 4). Making and selling is Tikka Plus; what's sold keeps working.

export const metadata: Metadata = { title: "Prepaid visits" };

async function Packages() {
  await connection();
  const user = await getOwnerUser();
  if (!user) redirect("/app/redeem");
  const b = await getBusiness(user);
  if (!b) redirect("/app");
  const plus = plusUnlocked(b);
  const [book, clients, pay] = await Promise.all([getPackages(user, b), getClients(user), isDbId(b.id) ? dbPayoutState(b.id).catch(() => null) : null]);
  // Hidden (lib/features.ts), except for an owner who has already sold some.
  if (!PREPAID_VISITS && !book.sold.length) redirect("/app");
  const names = namesByPhone(clients);
  // An approved ID first (sell_package() checks it again); the demo has none.
  const needsId = !!pay && pay.kyc?.status !== "approved";
  return (
    <div className="mx-auto grid max-w-2xl gap-5 px-4 pb-10 pt-4 sm:px-6 lg:pt-8">
      {!plus && !book.sold.length && !book.offers.length ? (
        <>
          <h1 className="text-heading">Prepaid visits</h1>
          <PlusGate
            title="Get paid once for many visits"
            lines={["Sell 5 visits at one price, paid before they come", "They keep coming back to you, because they've paid", "Tikka counts every visit, so nobody loses track"]}
          />
        </>
      ) : (
        <PackagesScreen
          offers={book.offers}
          sold={book.sold.map((s) => ({ ...s, name: nameFor(names, s.phone, s.name) }))}
          choices={packageChoices(b.services)}
          customers={clients.filter((c) => c.phone).sort((x, y) => (y.lastVisit ?? "").localeCompare(x.lastVisit ?? "")).map((c) => ({ name: c.name, phone: c.phone! }))}
          businessName={b.name}
          site={siteUrl()}
          today={todayKey(new Date())}
          plus={plus}
          needsId={needsId}
        />
      )}
    </div>
  );
}

export default function PackagesPage() {
  return (
    <Suspense fallback={<LoadingGrid className="mx-auto max-w-2xl px-4 pt-4" />}>
      <Packages />
    </Suspense>
  );
}
