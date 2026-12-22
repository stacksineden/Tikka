import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { FollowUpScreen } from "@/components/follow-up/FollowUpScreen";
import { LoadingGrid } from "@/components/ui/Loading";
import { getBusiness, leadsNow } from "@/lib/data";
import { defaultBackOffer } from "@/lib/follow-up";
import { getFollowUp } from "@/lib/follow-up-data";
import { nextVisitGapDays } from "@/lib/next-visit";
import { getOwnerUser } from "@/lib/session";
import { PlusGate } from "@/components/plus/PlusGate";
import { plusUnlocked } from "@/lib/plus";

// Follow up (the second visit, phase 2): everyone worth a message today, one row per person, each
// sent from the owner's own WhatsApp. Owners only (rule 4). Today's card and the 6pm push open it.

export const metadata: Metadata = { title: "Follow up" };

async function FollowUp() {
  await connection();
  const user = await getOwnerUser();
  if (!user) redirect("/app/redeem");
  const b = await getBusiness(user);
  if (!b) redirect("/app");
  // The real clock for real businesses; the demo's frozen day for the demo's data.
  const page = await getFollowUp(user, b, await leadsNow(user));
  // Follow up in full is Tikka Plus (docs/PLUS_PHASES.md): without it, how many and what it does.
  if (!plusUnlocked(b)) {
    const n = page.items.length;
    return (
      <div className="mx-auto grid max-w-2xl gap-5 px-4 pb-10 pt-4 sm:px-6 lg:pt-8">
        <h1 className="text-title">Follow up</h1>
        <PlusGate
          title={n === 0 ? "Everyone worth a message, every day" : n === 1 ? "1 person is worth a message today" : `${n} people are worth a message today`}
          lines={[
            "Who's due back, who hasn't been in for a while, and who to ask for a review",
            "Each with the reason and a message written in your words",
            "Send them one tap at a time from your own WhatsApp",
          ]}
        />
        <p className="text-caption text-ink-muted">Today shows your 3 most pressing jobs for free.</p>
      </div>
    );
  }
  return (
    <div className="mx-auto grid max-w-2xl gap-5 px-4 pb-10 pt-4 sm:px-6 lg:pt-8">
      <FollowUpScreen
        items={page.items}
        cameBack={page.cameBack}
        backOffer={page.backOffer}
        defaultOffer={defaultBackOffer(b.category)}
        services={page.services.map((s) => ({ ...s, guess: nextVisitGapDays(s.name, b.category) }))}
        aftercare={page.aftercare}
      />
    </div>
  );
}

export default function FollowUpPage() {
  return (
    <Suspense fallback={<LoadingGrid className="mx-auto max-w-2xl px-4 pt-4" />}>
      <FollowUp />
    </Suspense>
  );
}
