import { LIMITED_OFFERS } from "@/lib/features";
import type { Metadata } from "next";
import { SPARK_TEASERS } from "@/lib/features";
import { claimMode } from "@/lib/claim-mode";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { SimpleBuilder } from "@/components/drops/SimpleBuilder";
import { getBusiness, getDrop, getDrops, getDropTemplates, getDropTiers, getVouchers, plusQuoteContext } from "@/lib/data";
import { blankDraft, copyDraft, showsCardNudge, sizeAdvice, withinLimits } from "@/lib/drop";
import { getSessionUser } from "@/lib/session";
import { sparkState } from "@/lib/studio-db";
import { templateCategory } from "@/lib/templates";
import { getLoyalty, loyaltyLive } from "@/lib/loyalty-data";
import { LoadingGrid } from "@/components/ui/Loading";

export const metadata: Metadata = { title: "Create a limited offer" };

async function Builder({ searchParams }: { searchParams: PageProps<"/app/drops/new">["searchParams"] }) {
  if (!LIMITED_OFFERS) redirect("/app");
  const user = await getSessionUser();
  if (!user) redirect("/sign-in?next=/app/drops/new");
  if (user.role !== "owner") redirect("/app/redeem");
  const business = await getBusiness(user);
  if (!business) redirect("/app/start");

  const sp = await searchParams;
  const draftId = typeof sp.draft === "string" ? sp.draft : undefined;
  const fromId = typeof sp.from === "string" ? sp.from : undefined;
  await connection(); // dates and drafts are per request
  const now = new Date();
  const [tiers, vouchers, templates, drops, spark, plus] = await Promise.all([
    getDropTiers(),
    getVouchers(user),
    getDropTemplates(templateCategory(business.category)),
    getDrops(user, now),
    sparkState(business.id),
    plusQuoteContext(business),
  ]);
  // One offer, not two: with the loyalty card on, a new drop's next-visit reward starts off.
  const loyalty = await getLoyalty(user).catch(() => null);
  const loyaltyOn = loyaltyLive(business, loyalty?.program ?? null).live;

  let initial = blankDraft(now, templateCategory(business.category));
  if (loyaltyOn) initial = { ...initial, bounceBack: { ...initial.bounceBack, on: false } };
  let screen: "goal" | "offer" | "review" = "goal";
  let editing = false;
  if (draftId) {
    const found = await getDrop(user, draftId, now);
    if (!found) redirect("/app/drops");
    if (found.drop.status !== "draft") redirect(`/app/drops/${draftId}`);
    initial = withinLimits(found.draft, now);
    editing = true;
    // Back from Card look ("Make your card yours"): straight to the check, where they left it.
    screen = sp.step === "review" ? "review" : "offer";
  } else if (fromId) {
    // "Run it again": the same offer, fresh dates, straight to the check (PRD B5).
    const found = await getDrop(user, fromId, now);
    if (found) {
      initial = copyDraft(found.draft, now, fromId);
      screen = "review";
    }
  }

  // A size suggested from the most recent drop that has finished (or nearly sold out).
  const past = drops.find((d) => d.status === "ended" || d.status === "sold_out" || (d.status === "live" && d.claimed / d.total > 0.9));
  const pastSuggest = sizeAdvice(past ? { name: past.name, total: past.total, claimed: past.claimed } : undefined);

  // For the "leave a two-week break" suggestion: when the latest drop ends (or ended). One that ran out is over now.
  const lastEndsAt =
    drops
      .filter((d) => d.status !== "draft" && d.id !== draftId)
      .map((d) => (d.status === "sold_out" && Date.parse(d.endsAt) > now.getTime() ? now.toISOString() : d.endsAt))
      .sort((a, b) => Date.parse(a) - Date.parse(b))
      .at(-1) ?? null;

  return (
    <SimpleBuilder
      key={fromId ?? draftId ?? "new"}
      initial={initial}
      initialScreen={screen}
      business={business}
      templates={templates}
      tiers={tiers}
      vouchers={vouchers}
      plus={plus}
      pastSuggest={pastSuggest}
      lastEndsAt={lastEndsAt}
      editing={editing}
      spark={!SPARK_TEASERS || spark.dismissed.includes("spark_builder") ? null : { onList: spark.onList }}
      pageClaims={claimMode() === "page"}
      cardNudge={showsCardNudge(drops, business.background)}
      loyaltyOn={loyaltyOn}
    />
  );
}

export default function NewDropPage(props: PageProps<"/app/drops/new">) {
  return (
    <Suspense fallback={<LoadingGrid className="mx-auto min-h-dvh max-w-xl px-4 py-6" />}>
      <Builder searchParams={props.searchParams} />
    </Suspense>
  );
}
