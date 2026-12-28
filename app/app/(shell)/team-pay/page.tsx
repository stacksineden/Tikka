import { TEAM_PAY } from "@/lib/features";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { PlusGate } from "@/components/plus/PlusGate";
import { TeamPayScreen } from "@/components/team-pay/TeamPayScreen";
import { LoadingGrid } from "@/components/ui/Loading";
import { getBusiness } from "@/lib/data";
import { plusUnlocked } from "@/lib/plus";
import { getOwnerUser } from "@/lib/session";
import { getTeamPay } from "@/lib/team-pay-data";

// Team pay (docs/TEAM_PAY.md): what each person has earned from finished jobs, and marking it paid. Owners only.

export const metadata: Metadata = { title: "Team pay" };

async function Screen() {
  await connection();
  const user = await getOwnerUser();
  if (!user) redirect("/app/redeem");
  const b = await getBusiness(user);
  if (!b) redirect("/app");
  const locked = !plusUnlocked(b);
  const { people, payouts } = await getTeamPay(user, b);
  // Hidden (lib/features.ts), except for an owner who has already paid someone with it.
  if (!TEAM_PAY && !payouts.length) redirect("/app");
  return (
    <>
      {locked && (
        <PlusGate
          title="Know what to pay each person"
          lines={["Tola did 14 jobs worth ₦180,000 and gets 40%: pay her ₦72,000", "Every job is there to check, so there's nothing to argue about", "What you pay goes on Money by itself"]}
        />
      )}
      {!locked && !people.length && !payouts.length ? (
        <section className="grid gap-3 rounded-card border border-line bg-surface-raised p-4">
          <p className="text-body">Add the people who do the work, then say who&apos;s doing each booking. Tikka adds up what each one has earned.</p>
          <Link href="/app/settings/team#work" className="btn min-h-12 w-full">
            Add your team
          </Link>
        </section>
      ) : (
        (!locked || payouts.length > 0) && <TeamPayScreen people={people} payouts={payouts} business={b.name} locked={locked} />
      )}
    </>
  );
}

export default function TeamPayPage() {
  return (
    <div className="mx-auto grid max-w-2xl gap-4 px-4 pb-10 pt-4 sm:px-6 lg:pt-8">
      <h1 className="text-heading">Team pay</h1>
      <Suspense fallback={<LoadingGrid />}>
        <Screen />
      </Suspense>
    </div>
  );
}
