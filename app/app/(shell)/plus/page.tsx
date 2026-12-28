import type { Metadata } from "next";
import { Check, CircleCheck, Layers } from "lucide-react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { AskDomain, BuyPlus, InviteLink } from "@/components/plus/PlusActions";
import { dbMyReferral } from "@/lib/pilot-db";
import { MonthCard as SparkMonthCard } from "@/components/spark/SparkPanel";
import { LIMITED_OFFERS, SPARK_PREVIEW } from "@/lib/features";

/**
 * "Get Plus free: invite a business": off 4 Dec 2026, back on 11 Dec 2026 next to the partner programme.
 * The card points to /app/invite (the link, how it works, who joined).
 */
const INVITES_ON = true;
import { siteUrl } from "@/lib/supabase/env";
import { LoadingGrid } from "@/components/ui/Loading";
import { getBusiness, isDbId } from "@/lib/data";
import { shortDate } from "@/lib/format";
import { PLUS_FEATURES, PLUS_GUARANTEE, PLUS_GUARANTEE_SHORT, PLUS_PROMISE, plusDaysLeft } from "@/lib/plus";
import { dbPlusState } from "@/lib/plus-db";
import { priceLabel } from "@/lib/pricing";
import { lastDayLabel } from "@/lib/promo";
import { getOwnerUser } from "@/lib/session";
import { getLoyalty, loyaltyLive } from "@/lib/loyalty-data";
import { getPlusValue } from "@/lib/plus-value-data";
import { ComparePlans } from "@/components/plus/ComparePlans";
import { PlusValueCard } from "@/components/plus/PlusValue";
import { TrackOnce } from "@/components/analytics/TrackOnce";
import { EVENTS } from "@/lib/analytics";

// Tikka Plus (supabase/migrations/20261224140000_tikka_plus.sql): what it adds, the price from the
// database, paying for a month (card or transfer, nothing charged again automatically), this
// month's drop, what happens if they stop, and asking for their own web address. Owners only.

export const metadata: Metadata = { title: "Tikka Plus" };


/** Tikka's WhatsApp for Plus members' help (NEXT_PUBLIC_TIKKA_WHATSAPP), or none. */
function founderWhatsApp(): string | null {
  const n = (process.env.NEXT_PUBLIC_TIKKA_WHATSAPP ?? "").replace(/\D/g, "");
  return n ? `https://wa.me/${n}?text=${encodeURIComponent("Hi Samuel, I'd like help with Tikka Plus.")}` : null;
}

async function Plus({ searchParams }: { searchParams: PageProps<"/app/plus">["searchParams"] }) {
  await connection();
  const user = await getOwnerUser();
  if (!user) redirect("/app/redeem");
  const sp = await searchParams;
  const demo = !isDbId(user.id);
  const [state, invite] = demo ? [null, null] : await Promise.all([dbPlusState(), INVITES_ON ? dbMyReferral() : null]);
  const price = state?.priceKobo ? priceLabel(state.priceKobo) : null;
  // The Christmas sale: their first month at the sale price, once (the server prices it).
  const sale = state?.sale && state.priceKobo && state.sale.priceKobo < state.priceKobo ? { ...state.sale, price: priceLabel(state.sale.priceKobo) } : null;
  const quarter = state?.quarter ? { ...state.quarter, label: priceLabel(state.quarter.priceKobo) } : null;
  const on = !!state?.until;
  const left = plusDaysLeft(state?.until);
  const help = founderWhatsApp();
  // What Tikka Plus brought in this month (lib/plus-value.ts): while Plus is on, and as a preview in the demo.
  const showValue = on || demo;
  const [business, loyalty] = showValue || sp.paid === "1" ? await Promise.all([getBusiness(user), getLoyalty(user).catch(() => null)]) : [null, null];
  const value = showValue && business ? await getPlusValue(user, business, { loyalty }).catch(() => null) : null;
  const next = business
    ? { drop: LIMITED_OFFERS && !!state?.dropLeft, loyalty: !loyaltyLive(business, loyalty?.program ?? null).live, friend: false }
    : undefined;

  return (
    <div className="mx-auto grid max-w-xl grid-cols-1 gap-5 px-4 pb-10 pt-4 sm:px-6 lg:pt-8">
      <div>
        <h1 className="text-heading">Tikka Plus</h1>
        <p className="text-body mt-1 text-ink-muted">{PLUS_PROMISE}</p>
      </div>

      {value && <PlusValueCard value={value} priceKobo={state?.priceKobo} preview={demo} next={next} />}
      {/* Spark, the PREVIEW (lib/features.ts): what it did this month, with example numbers. */}
      {SPARK_PREVIEW && <SparkMonthCard />}

      {LIMITED_OFFERS && typeof sp.drop === "string" && /^[0-9a-f-]{36}$/.test(sp.drop) && (
        <p role="status" className="text-body grid gap-2 rounded-md bg-gold-soft px-4 py-3">
          <span>
            <b>Your offer is saved.</b> Limited offers run with Tikka Plus: as many as you like, one at a time.{" "}
            {on ? "Publish it now:" : "Get Tikka Plus below, then publish it."}
          </span>
          {on && (
            <Link href={`/app/drops/new?draft=${sp.drop}&step=review`} className="btn btn-secondary min-h-11 justify-self-start text-label">
              Publish your offer
            </Link>
          )}
        </p>
      )}

      {sp.paid === "1" && on && <TrackOnce event={EVENTS.plusBought} props={{ step: "paid" }} />}
      {sp.paid === "1" && on && (
        <p role="status" className="text-body flex items-center gap-2 rounded-md bg-success-soft px-4 py-3 text-success">
          <CircleCheck size={20} aria-hidden="true" /> Plus is on until {shortDate(state!.until!)}.
        </p>
      )}

      {sale && !demo && (
        <section className="grid gap-1.5 rounded-card bg-night p-5 text-on-night" data-theme="light">
          <p className="text-label text-gold">{sale.label} · until {lastDayLabel(sale.endsAt)}</p>
          <p className="text-[20px] leading-snug font-bold">
            A month of Tikka Plus for <span className="font-mono">{sale.price}</span>
            {price && <span className="text-on-night-muted font-normal"> (usually {price})</span>}
          </p>
          <p className="text-body text-on-night-muted">Once per business. December is your busiest month: an offer, your loyalty card, Bring them back and the top of search, for half the price.</p>
        </section>
      )}

      <section className={`grid gap-4 rounded-card border-2 p-5 ${on ? "border-success bg-surface-raised" : "border-brand bg-brand-soft"}`}>
        <div className="flex items-baseline justify-between gap-3">
          <b className="text-title">{on ? "You have Plus" : "Tikka Plus"}</b>
          {price && !quarter && (
            <span className="text-body">
              {sale && <s className="mr-1.5 text-ink-muted">{price}</s>}
              <b className="font-mono text-[20px]">{sale ? sale.price : price}</b> <span className="text-ink-muted">a month</span>
            </span>
          )}
        </div>
        {on && (
          <p className="text-body -mt-2 text-ink-muted">
            Until {shortDate(state!.until!)} · {left} {left === 1 ? "day" : "days"} left
          </p>
        )}
        {!on && <p className="text-body font-semibold">{PLUS_GUARANTEE_SHORT}</p>}
        <p className="text-body font-semibold">Everything in Free, plus:</p>
        <ul className="-mt-2 grid gap-2.5">
          {PLUS_FEATURES.map((f) => (
            <li key={f} className="text-body flex items-start gap-2.5">
              <Check size={20} className="mt-0.5 shrink-0 text-success" aria-hidden="true" />
              {f}
            </li>
          ))}
        </ul>
        {demo ? (
          <p className="text-caption text-ink-muted">Tikka Plus isn&apos;t in the demo.</p>
        ) : price ? (
          <>
            {quarter && (
              <BuyPlus plan="quarter" label={`${on ? "Add 3 months" : "3 months"} · ${quarter.label} · with your own web address`} />
            )}
            <BuyPlus
              plan="monthly"
              secondary={!!quarter && !sale}
              label={sale ? `${on ? "Add a month" : "1 month"} · ${sale.price} (Christmas price)` : `${on ? "Add a month" : "1 month"} · ${price}`}
            />
            <p className="text-caption -mt-2 text-ink-muted">
              Pay by card or bank transfer.{on ? " It adds on from when your Plus ends." : ""}{LIMITED_OFFERS ? " Run as many offers as you like while Plus lasts." : ""} Nothing is charged again unless you pay again.
            </p>
          </>
        ) : (
          <p className="text-caption text-ink-muted">Tikka Plus isn&apos;t on sale right now.</p>
        )}
      </section>

      <ComparePlans />

      {LIMITED_OFFERS && on && (
        <Link href="/app/drops/new" className="flex items-center gap-3 rounded-card border border-line bg-surface-raised px-4 py-3.5">
          <Layers size={20} className="shrink-0 text-brand" aria-hidden="true" />
          <span className="min-w-0 flex-1">
            <b className="block">Run a limited offer</b>
            <span className="text-caption text-ink-muted">As many as you like while Tikka Plus lasts, one at a time. Make one now →</span>
          </span>
        </Link>
      )}

      {invite && (
        <section className="grid gap-3 rounded-card border border-line bg-surface-raised p-5">
          <div>
            <h2 className="text-title">Get Tikka Plus free: invite a business</h2>
            <p className="text-body mt-1 text-ink-muted">
              Share your link with another business owner. When they sign up and start getting bookings on Tikka, you get a free month of Tikka Plus. No limit.
            </p>
          </div>
          <InviteLink url={`${siteUrl()}/join/${invite.code}`} joined={invite.joined} rewarded={invite.rewarded} />
          <Link href="/app/invite" className="text-label justify-self-start text-brand underline">
            How it works and who joined
          </Link>
        </section>
      )}

      {/* What a drop did for a real makeup artist, and the promise (docs/PLAN_DEC_2026.md, Step 8); under the plan since 21 Dec 2026. */}
      <section className="grid gap-3 rounded-card bg-night p-5 text-on-night" data-theme="light">
        {LIMITED_OFFERS && (
          <>
            <p className="text-label text-gold">One makeup artist&apos;s offer</p>
            <p className="text-[20px] leading-snug font-bold">21 people claimed, 10 new clients came in, and they spent over ₦230,000. The gifts cost about ₦45,000.</p>
          </>
        )}
        <p className="text-body text-on-night-muted">{PLUS_GUARANTEE}</p>
      </section>

      {help && (
        <a href={help} target="_blank" rel="noopener noreferrer" className="flex min-h-14 items-center gap-3 rounded-card border border-line bg-surface-raised px-4 py-3">
          <span className="text-body min-w-0 flex-1">
            <b className="block">Help from Samuel on WhatsApp</b>
            <span className="text-caption text-ink-muted">Tikka&apos;s founder helps you set things up and get more bookings.</span>
          </span>
        </a>
      )}

      <section className="grid gap-2 rounded-card border border-line bg-surface-raised p-5">
        <h2 className="text-title">If you stop</h2>
        <p className="text-body text-ink-muted">
          Nothing on your page breaks. Your photos, collections, page style, bookings and clients all stay. {LIMITED_OFFERS && "New offers wait for Tikka Plus. "}The loyalty card stops adding
          stamps (rewards already waiting still work), Today shows your top 3 jobs, &ldquo;Made with Tikka&rdquo; comes back, and adding new photos needs Tikka Plus again.
        </p>
      </section>

      <section id="domain" className="grid scroll-mt-20 gap-3 rounded-card border border-line bg-surface-raised p-5">
        <div>
          <h2 className="text-title">Your own web address</h2>
          <p className="text-body mt-1 text-ink-muted">
            Comes with the 3-month plan. Want yourbusiness.com instead of usetikka.com/yourname? We&apos;ll set it up for you, with no &ldquo;Made with Tikka&rdquo;. Your
            usetikka.com link keeps working too.
          </p>
        </div>
        {demo ? <p className="text-caption text-ink-muted">Not in the demo.</p> : <AskDomain sent={state?.domain ? { domain: state.domain.domain } : undefined} />}
      </section>
    </div>
  );
}

export default function PlusPage(props: PageProps<"/app/plus">) {
  return (
    <Suspense fallback={<LoadingGrid tiles={0} className="mx-auto max-w-xl px-4 py-6" />}>
      <Plus searchParams={props.searchParams} />
    </Suspense>
  );
}
