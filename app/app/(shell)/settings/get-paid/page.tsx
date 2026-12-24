import type { Metadata } from "next";
import { ChevronRight, Clock, ShieldCheck, TriangleAlert, Wallet } from "lucide-react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { GetPaidForm } from "@/components/payments/GetPaidForm";
import { CacLater } from "@/components/payments/CacLater";
import { KycForm } from "@/components/payments/KycForm";
import { SettingsPage } from "@/components/settings/SettingsPage";
import { getBusiness, isDbId } from "@/lib/data";
import { naira } from "@/lib/format";
import { paystackConfigured, paystackMode } from "@/lib/paystack";
import { bankOpen, dbFeeCapState, dbPayoutState } from "@/lib/payouts-db";
import { graceDay } from "@/lib/kyc";
import { getBookingSetup } from "@/lib/bookings-data";
import { depositText } from "@/lib/lead-alert";
import { getOwnerUser } from "@/lib/session";
import { LoadingGrid } from "@/components/ui/Loading";
import { CUSTOMER_FEE_LINE, FEE_CAP_NAIRA } from "@/lib/fees";
import { dbCustomerFeeState, dbGetFeePayer } from "@/lib/customer-fee-db";
import { FeeChoice } from "@/components/payments/FeeChoice";
import { IdCheckedNote } from "@/components/payments/IdCheckedNote";
import { TakeCards } from "@/components/payments/TakeCards";

export const metadata: Metadata = { title: "Get paid" };

// Settings → Get paid (REVENUE_PLAN 5.3): the owner's ID, then the bank account customers' payments
// go to. Owners only. Tikka's team reviews the ID and switches payments on
// (supabase/migrations/20261129100000_id_verification.sql).

const CLOSED: Record<string, string> = {
  demo: "The demo business can't take payments.",
  suspended: "Your business is suspended, so it can't take payments.",
  not_found: "Set up your business first.",
};

async function GetPaid() {
  const user = await getOwnerUser();
  if (!user) redirect("/app/redeem");
  const b = await getBusiness(user);
  if (!b) redirect("/app/setup");
  const [state, setup, feeCap, customerFee, feeChoice] = await Promise.all([
    isDbId(b.id) ? dbPayoutState(b.id) : null,
    getBookingSetup(user).catch(() => null),
    isDbId(b.id) ? dbFeeCapState(b.id, paystackMode()).catch(() => null) : null,
    dbCustomerFeeState(),
    isDbId(b.id) ? dbGetFeePayer(b.id).catch(() => null) : null,
  ]);
  const problem = !state ? "demo" : !paystackConfigured() ? "not_enabled" : state.problem;
  // An account added with the other kind of Paystack key (test while trying it out, or live) can't
  // take payments here: ask for it again rather than show it as working.
  // Paid by transfer (docs/DIRECT_TRANSFERS.md), the account is the number, whatever Paystack key it
  // was made with.
  const transfer = state?.transfer ?? null;
  const transferOn = !!transfer?.on && transfer.method !== "card";
  const payout = state?.payout && (state.payout.mode === paystackMode() || (transferOn && transfer?.hasNumber)) ? state.payout : null;
  const otherMode = !!state?.payout && !payout;

  const kyc = state?.kyc ?? null;
  const closed = problem && CLOSED[problem];
  const canBank = paystackConfigured() && bankOpen(state);
  const live = !problem;
  // The deposit picked in setup (or Booking settings): it starts by itself once the ID is approved and
  // the bank account is in.
  const dep = setup?.deposit && setup.deposit.mode !== "off" ? setup.deposit : null;
  const depWords = dep ? depositText({ mode: dep.mode, percent: dep.percent, fixedKobo: dep.fixedKobo }) : "";
  const depLine = !state
    ? null
    : !dep
      ? "No deposit yet. Pick one in Booking settings and it starts once we've approved your ID."
      : live && payout && transferOn && !transfer?.checked
        ? `Your deposit: ${depWords}, starts once we've checked your bank account.`
        : live && payout
        ? `Your deposit: ${depWords}. Customers pay it when they book.`
        : kyc?.status === "approved" || live
          ? `Your deposit: ${depWords}, starts once your bank account is in.`
          : `Your deposit: ${depWords}, starts when we approve your ID.`;

  return (
    <div className="grid gap-4">
      <p className="text-body text-ink-muted">
        {transferOn
          ? "Customers pay deposits and payment links by bank transfer, straight into your account. Tikka never touches the money and takes nothing from transfers."
          : "When customers pay you through Tikka (deposits when they book, and payment links), the money goes straight to your bank account the next working day. Tikka never holds it."}
      </p>
      {depLine && !closed && (
        <Link href="/app/bookings?edit=1" className="flex min-h-14 items-center gap-3 rounded-card border border-line bg-surface-raised px-4 py-3">
          <Wallet size={20} className="shrink-0 text-ink-muted" aria-hidden="true" />
          <span className="text-body min-w-0 flex-1">{depLine}</span>
          <ChevronRight size={18} className="shrink-0 text-ink-muted" aria-hidden="true" />
        </Link>
      )}
      {closed ? (
        <section className="rounded-card border border-dashed border-line-strong bg-surface-raised p-4 sm:p-5">
          <p className="text-body">{closed}</p>
        </section>
      ) : (
        <>
          {/* 1. The ID check */}
          {kyc?.status === "submitted" ? (
            <section className="rounded-card border border-line bg-surface-raised p-4 sm:p-5">
              <p className="text-title flex items-center gap-2 text-[17px]">
                <Clock size={20} className="text-ink-muted" aria-hidden="true" />
                We&apos;re checking your details
              </p>
              <p className="text-body mt-1 text-ink-muted">
                We check it the same day. We&apos;ll tell you on WhatsApp.{" "}
                {state?.graceUntil ? "Payments stay on meanwhile." : payout ? "" : "Add your bank account below meanwhile."}
              </p>
            </section>
          ) : kyc?.status === "approved" || b.idChecked ? (
            <IdCheckedNote slug={b.slug} />
          ) : (
            <>
              {kyc?.status === "again" && (
                <p role="status" className="text-body rounded-md bg-gold-soft px-4 py-3">
                  <b>One thing to fix:</b> {kyc.note}
                </p>
              )}
              {!kyc && state?.graceUntil && (
                <p className="text-body rounded-md bg-gold-soft px-4 py-3">
                  <b>Verify your business to keep taking payments.</b> Add your ID by {graceDay(state.graceUntil)}. It takes about 3 minutes.
                </p>
              )}
              {!kyc && problem === "needs_id" && (
                <p role="alert" className="text-body flex items-start gap-2 rounded-md bg-danger-soft px-4 py-3 text-danger">
                  <TriangleAlert size={18} className="mt-0.5 shrink-0" aria-hidden="true" />
                  <span>
                    <b>Payments are paused.</b> Add your ID to switch deposits and payment links back on. Drops, bookings and redeeming still work, and customers can book and pay at your shop.
                  </span>
                </p>
              )}
              {!kyc && !state?.graceUntil && problem !== "needs_id" && (
                <p className="text-body text-ink-muted">Before payments go on, we check every business so customers can trust who they pay. First, your ID. It takes about 3 minutes.</p>
              )}
              <KycForm again={kyc?.status === "again"} />
            </>
          )}

          {/* Registered businesses add their CAC papers any time (setup sends the ID on its own). */}
          {(kyc?.status === "submitted" || kyc?.status === "approved") && kyc.registered === "no" && <CacLater />}

          {/* 2. The bank account */}
          {canBank ? (
            <>
              {otherMode && (
                <p className="text-body rounded-md bg-gold-soft px-4 py-3">
                  Your bank account was added while Tikka was being tested, so it can&apos;t take real payments. Add it again below: it only takes a minute.
                </p>
              )}
              <GetPaidForm current={payout} transferOn={transferOn} checking={transferOn && !!transfer?.hasNumber && !transfer.checked} />
            </>
          ) : kyc && !paystackConfigured() ? (
            <section className="rounded-card border border-dashed border-line-strong bg-surface-raised p-4 sm:p-5">
              <p className="text-body">We&apos;re getting payments ready. Message Tikka on WhatsApp and we&apos;ll help you add your bank account.</p>
            </section>
          ) : null}

          {transferOn && payout && kyc?.status === "approved" && paystackConfigured() && <TakeCards cards={transfer?.method !== "transfer"} />}

          {live && transferOn && transfer?.method === "transfer" ? (
            <section className="rounded-card border border-line bg-surface-raised p-4 sm:p-5">
              <h2 className="text-title text-[17px] leading-6">What it costs</h2>
              <p className="mt-2 text-[22px] leading-tight font-extrabold tracking-[-0.01em]">0% on bank transfers. Every naira is yours.</p>
              <ul className="text-body mt-2 grid gap-1.5">
                <li>The money goes straight from your customer&apos;s bank to yours. Tikka never holds it.</li>
                <li>When a customer says they&apos;ve sent it, check your bank app, then tap that it came in.</li>
                <li>One payment can be up to {naira(state!.maxKobo / 100)}. Need more? Message Tikka.</li>
              </ul>
            </section>
          ) : live && (
            <section className="rounded-card border border-line bg-surface-raised p-4 sm:p-5">
              <h2 className="text-title text-[17px] leading-6">What it costs</h2>
              {transferOn && <p className="text-body mt-2 font-semibold">Bank transfers: 0%. For cards:</p>}
              {customerFee.choiceOn && feeChoice ? (
                <div className="mt-2 grid gap-3">
                  <FeeChoice feePayer={feeChoice.feePayer} chosen={feeChoice.chosen} />
                  <ul className="text-body grid gap-1.5">
                    <li>Nothing to set up, nothing monthly.</li>
                    <li>One payment can be up to {naira(state!.maxKobo / 100)}. Need more? Message Tikka.</li>
                  </ul>
                </div>
              ) : customerFee.on ? (
                <>
                  <p className="mt-2 text-[22px] leading-tight font-extrabold tracking-[-0.01em]">You keep 100% of every payment.</p>
                  <ul className="text-body mt-2 grid gap-1.5">
                    <li>Nothing to set up, nothing monthly.</li>
                    <li>Your customer pays a service fee on top when they pay online: {CUSTOMER_FEE_LINE}. They see it before they pay.</li>
                    <li>Paystack&apos;s fee comes out of Tikka&apos;s fee, not your money.</li>
                    <li>Example: a ₦20,000 deposit. Your customer pays ₦21,000 and you get ₦20,000.</li>
                    <li>One payment can be up to {naira(state!.maxKobo / 100)}. Need more? Message Tikka.</li>
                  </ul>
                </>
              ) : (
              <ul className="text-body mt-2 grid gap-1.5">
                <li>Nothing to set up, nothing monthly.</li>
                <li>On each payment: Paystack&apos;s fee (1.5% + ₦100, no more than ₦2,000) and 1% to Tikka.</li>
                <li>
                  Tikka&apos;s 1% stops at {naira(FEE_CAP_NAIRA)} a month. After that, Tikka takes nothing until the 1st.
                  {feeCap && (
                    <span className="block text-ink-muted">
                      {feeCap.takenKobo >= feeCap.capKobo
                        ? "You've reached it this month: Tikka takes nothing more until the 1st."
                        : `This month so far: ${naira(feeCap.takenKobo / 100)} of ${naira(feeCap.capKobo / 100)}.`}
                    </span>
                  )}
                </li>
                <li>Example: a ₦5,000 payment pays you ₦4,775.</li>
                <li>One payment can be up to {naira(state!.maxKobo / 100)}. Need more? Message Tikka.</li>
              </ul>
              )}
            </section>
          )}
        </>
      )}
      <p className="text-caption flex items-start gap-2 text-ink-muted">
        <ShieldCheck size={16} className="mt-0.5 shrink-0" aria-hidden="true" />
        <span>
          {transferOn
            ? "Tikka keeps your bank, account number and the account name to show customers who pay you, and your ID only for checking your business. Card payments are processed by Paystack."
            : "Payments are processed by Paystack. Tikka keeps your bank, the last 4 digits and the account name, and your ID only for checking your business."}{" "}
          Taking
          payments means you follow our{" "}
          <Link href="/acceptable-use" className="underline">
            acceptable use policy
          </Link>
          .
        </span>
      </p>
    </div>
  );
}

export default function Page() {
  return (
    <SettingsPage title="Get paid">
      <Suspense fallback={<LoadingGrid />}>
        <GetPaid />
      </Suspense>
    </SettingsPage>
  );
}
