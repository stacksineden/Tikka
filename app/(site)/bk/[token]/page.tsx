import "@/components/business/site.css";
import "@/components/bookings/pass.css";
import type { Metadata } from "next";
import { Check, Clock, MapPin, Ticket, UserRound, Wallet } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { bizSerif } from "@/components/business/fonts";
import { ActionIcon } from "@/components/tikka/ActionIcon";
import { whatsappLink } from "@/lib/booking";
import { after } from "next/server";
import { FinishPaying } from "@/components/payments/FinishPaying";
import { TransferPay } from "@/components/payments/TransferPay";
import { freeWithTikka } from "@/lib/bill";
import { bookedMessage, bookingLength, dateBlock, leftToPay } from "@/lib/bookings";
import { dbCompleteDeposit } from "@/lib/bookings-db";
import { dbCustomerFeeFor } from "@/lib/customer-fee-db";
import { naira } from "@/lib/format";
import { verifyPayment } from "@/lib/paystack";
import { sendBookingAlert } from "@/lib/push";
import { getBookingPass, getPassReview, passBooking } from "@/lib/bookings-data";
import { PayPart } from "@/components/bookings/PayPart";
import { PlanSteps } from "@/components/bookings/PlanSteps";
import { nextStep, planSteps, todayWat } from "@/lib/quote-parts";
import { getBookingPackage } from "@/lib/packages-data";
import { PassBirthday } from "@/components/birthdays/BirthdayForm";
import { giftWords } from "@/lib/birthdays";
import { PassBefore } from "@/components/bookings/PassBefore";
import { beforeLines } from "@/lib/before-visit";
import { passBefore } from "@/lib/before-visit-data";
import { PassOffers } from "@/components/bookings/PassOffers";
import { passOffersAsk } from "@/lib/booking-offers";
import { passBirthdayAsk } from "@/lib/birthdays-data";
import { PassReview } from "@/components/bookings/PassReview";
import { ComeBackCard } from "@/components/claim/ComeBack";
import { getComeBack } from "@/lib/come-back";
import { PassOfferCard } from "@/components/bookings/PassOfferCard";
import { getPassOffer } from "@/lib/pass-job-data";
import { PassChange } from "@/components/bookings/PassChange";
import { place } from "@/lib/format";
import { bookingNumber } from "@/lib/page";
import { LoadingGrid } from "@/components/ui/Loading";
import { trackDepositReceived } from "@/lib/analytics-server";

// The booking pass (docs/BOOKINGS.md journey 1): the customer's link after booking. The booking,
// its code and "Message {business}" with the booking written out. Never the phone number. Tikka
// sends the customer nothing; the business and customer talk on WhatsApp.

export const metadata: Metadata = { title: "Your booking", robots: { index: false, follow: false } };

const STATUS: Record<string, string> = {
  held: "Not booked yet",
  booked: "Booked",
  arrived: "You came in",
  no_show: "Missed",
  cancelled: "Cancelled",
};

async function Pass({ params, searchParams }: { params: PageProps<"/bk/[token]">["params"]; searchParams: PageProps<"/bk/[token]">["searchParams"] }) {
  const [{ token }, sp] = await Promise.all([params, searchParams]);
  // Back from paying the deposit: check with Paystack and record it before showing the pass (the
  // webhook records it too, whichever comes first).
  const reference = typeof sp.reference === "string" ? sp.reference : null;
  if (reference?.startsWith(`bk_${token}_`)) {
    const v = await verifyPayment(reference).catch(() => null);
    if (v?.status === "success") {
      const r = await dbCompleteDeposit(reference, v.amountKobo, v.feeKobo, v.email);
      const id = r.id;
      if (r.kind === "paid" && id) after(() => Promise.all([sendBookingAlert(id), trackDepositReceived(id)]));
    }
  }
  const pass = await getBookingPass(token);
  if (!pass) notFound();
  // A booking the owner added was arranged in a chat: its price may differ from the page's, so the
  // pass never shows a balance amount, and it's moved or cancelled by messaging the business.
  const byOwner = pass.source === "owner";
  // The business can't do it and suggests someone, or it's with them now (lib/pass-job.ts).
  const offer = pass.status === "booked" || pass.status === "cancelled" ? await getPassOffer(token) : null;
  const passedOn = offer?.state === "moved";
  // The customer can move (24 hours' notice) or cancel within the booking rules.
  const change = byOwner ? null : await passBooking(token);
  // After they came in: rate the visit here (once, within 30 days).
  const review = pass.status === "arrived" ? await getPassReview(token) : null;
  // After they came in: their next visit, the next-visit reward and the loyalty card (the second visit).
  const comeBack = pass.status === "arrived" ? await getComeBack("booking", token) : null;
  // One optional question while the business gives a birthday reward and doesn't know theirs yet.
  const birthday = pass.status === "booked" || pass.status === "arrived" ? await passBirthdayAsk(token).catch(() => null) : null;
  // Else, whether they want to hear about offers (it used to be a tick before paying). One question at a time.
  const offers = !birthday && pass.status === "booked" ? await passOffersAsk(token).catch(() => false) : false;
  // Covered by a visit from their prepaid package: nothing to pay but the extras.
  const pack = await getBookingPackage(token);
  // The business said their free reward covers the whole visit.
  const free = !!pass.tikka && freeWithTikka({ claimId: pass.tikka.token, priceKobo: pass.priceKobo, paidInFull: pass.paidInFull });
  const b = pass.business;
  // How to get ready, in the business's words, and their rule about coming late.
  const home = !!(pass.homeArea || pass.home);
  const before = pass.status === "booked" && !passedOn && offer?.state !== "ask" ? beforeLines(await passBefore(token).catch(() => null), b.bookingRules ?? [], home) : null;
  const number = bookingNumber(b);
  const cancelled = pass.status === "cancelled" && !passedOn;
  const message = cancelled ? `Hi ${b.name}, about my ${pass.service} booking (Ref ${pass.code}).` : bookedMessage(b.name, pass);
  const style = { "--biz": b.brandColor, "--on-biz": b.onBrandColor } as React.CSSProperties;
  const when = dateBlock(pass.startsAt);
  // Paid in parts (lib/quote-parts.ts): each payment and its date, until the visit's bill is made.
  const steps = pass.plan && !pass.settled && !pass.paidInFull && (pass.status === "booked" || pass.status === "arrived") ? planSteps(pass, todayWat(new Date())) : [];
  const leftKobo = Math.max(0, (pass.priceKobo ?? 0) - (pass.depositPaidKobo ?? 0));
  const payNow = nextStep(steps)?.leftKobo ?? leftKobo;

  return (
    <div className={`${bizSerif.variable} mx-auto grid max-w-md gap-5 px-4 pb-16 pt-8`} style={style}>
      <Link href={`/${b.slug}`} className="text-label text-ink-muted">
        ← {b.name}
      </Link>

      {offer && <PassOfferCard token={token} offer={offer} business={b.name} service={pass.service} when={`${when.weekday} ${when.day} ${when.month} at ${when.time}`} />}

      <section className="bk-ticket" data-cancelled={cancelled || undefined} aria-label="Your booking">
        <div className="bk-head px-5 pb-5 pt-4">
          <div className="flex items-center justify-between gap-3">
            <div className="flex min-w-0 items-center gap-2.5">
              <span className="bk-logo shrink-0" aria-hidden="true">
                {b.logoUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={b.logoUrl} alt="" className="size-full object-cover" />
                ) : (
                  b.initials
                )}
              </span>
              <span className="truncate text-[14px] font-semibold opacity-90">{b.name}</span>
            </div>
            <span className="bk-stamp" data-quiet={pass.status === "held" || cancelled || undefined}>
              {pass.status === "booked" || pass.status === "arrived" ? <Check size={14} strokeWidth={3} aria-hidden="true" /> : null}
              {passedOn ? `With ${offer.name.split(" ")[0]} now` : (STATUS[pass.status] ?? "Booked")}
              {pass.moved && !cancelled ? " · new time" : ""}
            </span>
          </div>
          <div className="mt-5 flex items-end justify-between gap-4">
            <h1 className="biz-serif min-w-0 text-[32px] leading-[1.05] tracking-[-0.015em]">{pass.service}</h1>
            <div className={`bk-date shrink-0 ${cancelled ? "line-through" : ""}`}>
              <span className="text-[11px] font-semibold uppercase tracking-[0.12em] opacity-85">{when.weekday.slice(0, 3)}</span>
              <span className="biz-serif text-[40px] leading-none">{when.day}</span>
              <span className="text-[12px] font-semibold uppercase tracking-[0.12em] opacity-85">{when.month}</span>
            </div>
          </div>
          <p className={`mt-3 text-[17px] font-semibold ${cancelled ? "line-through opacity-80" : ""}`}>
            {when.weekday} at {when.time}
          </p>
        </div>

        <div className="bk-perf" aria-hidden="true" />

        <dl className="grid gap-3.5 px-5 pb-5 pt-5">
          <div className="bk-row flex items-center gap-2.5 text-body" style={{ "--i": 0 } as React.CSSProperties}>
            <Clock size={17} className="shrink-0 text-ink-muted" aria-hidden="true" />
            <dt className="sr-only">How long</dt>
            <dd>{bookingLength(pass, "The whole day is yours")}</dd>
          </div>
          {pass.withPerson && !passedOn && (
            <div className="bk-row flex items-center gap-2.5 text-body" style={{ "--i": 0 } as React.CSSProperties}>
              <UserRound size={17} className="shrink-0 text-ink-muted" aria-hidden="true" />
              <dt className="sr-only">Who</dt>
              <dd>With {pass.withPerson}</dd>
            </div>
          )}
          {pass.detail && (
            <div className="bk-row flex items-start gap-2.5 text-body" style={{ "--i": 0 } as React.CSSProperties}>
              <Check size={17} className="mt-0.5 shrink-0 text-ink-muted" aria-hidden="true" />
              <dt className="sr-only">What you picked</dt>
              <dd>{pass.detail}</dd>
            </div>
          )}
          {!passedOn && <div className="bk-row flex items-start gap-2.5 text-body" style={{ "--i": 1 } as React.CSSProperties}>
            <MapPin size={17} className="mt-0.5 shrink-0 text-ink-muted" aria-hidden="true" />
            <dt className="sr-only">Where</dt>
            <dd>{pass.homeArea || pass.home ? `${b.name} comes to you${pass.homeArea ? `: ${pass.homeArea}` : " at the address you gave"}` : `${b.name}, ${b.address || place(b.area, b.city)}`}</dd>
          </div>}
          {passedOn ? null : pack ? (
            <div className="bk-row flex items-start gap-2.5" style={{ "--i": 2 } as React.CSSProperties}>
              <Wallet size={17} className="mt-0.5 shrink-0 text-ink-muted" aria-hidden="true" />
              <dt className="sr-only">Payment</dt>
              <dd className="text-body font-semibold">
                Prepaid visit, already paid{pack.leftKobo > 0 ? ` · ${naira(pack.leftKobo / 100)} to pay on the day for the extras` : " · nothing to pay"}
              </dd>
            </div>
          ) : free ? (
            <div className="bk-row flex items-start gap-2.5" style={{ "--i": 2 } as React.CSSProperties}>
              <Wallet size={17} className="mt-0.5 shrink-0 text-ink-muted" aria-hidden="true" />
              <dt className="sr-only">Payment</dt>
              <dd className="text-body font-semibold">Free with your reward · nothing to pay</dd>
            </div>
          ) : byOwner ? (
            <div className="bk-row flex items-start gap-2.5" style={{ "--i": 2 } as React.CSSProperties}>
              <Wallet size={17} className="mt-0.5 shrink-0 text-ink-muted" aria-hidden="true" />
              <dt className="sr-only">Payment</dt>
              <dd className="text-body font-semibold">
                {(() => {
                  // The owner confirms the agreed price when adding it (28 Nov 2026), so the pass shows
                  // the same balance they see; no price: "the rest at your appointment".
                  const paid = pass.depositPaidKobo ?? 0;
                  const left = pass.paidInFull ? 0 : leftToPay(pass, paid);
                  const how = pass.depositMethod && pass.depositMethod !== "pay_link" ? ` by ${pass.depositMethod}` : "";
                  if (left !== null && left <= 0 && paid > 0) return `Paid in full · ${naira(paid / 100)}`;
                  const rest = left === null ? "pay the rest at your appointment" : `${naira(left / 100)} to pay at your appointment`;
                  if (pass.plan && paid && left !== null) return `${naira(paid / 100)} paid · ${naira(left / 100)} left`;
                  return paid ? `${naira(paid / 100)} deposit paid${how} · ${rest}` : left === null ? "Pay at your appointment" : rest[0].toUpperCase() + rest.slice(1);
                })()}
              </dd>
            </div>
          ) : pass.depositPaidKobo ? (
            <div className="bk-row flex items-start gap-2.5" style={{ "--i": 2 } as React.CSSProperties}>
              <Wallet size={17} className="mt-0.5 shrink-0 text-ink-muted" aria-hidden="true" />
              <dt className="sr-only">Deposit</dt>
              <dd className="text-body font-semibold">
                {naira(pass.depositPaidKobo / 100)} paid ·{" "}
                {(() => {
                  const left = leftToPay(pass, pass.depositPaidKobo);
                  return left === null ? `the rest agreed with ${b.name}` : left > 0 ? `${naira(left / 100)} to pay ${pass.homeArea || pass.home ? "on the day" : `at ${b.name}`}` : "nothing more to pay";
                })()}
              </dd>
            </div>
          ) : null}
          {pass.status !== "held" && !passedOn && (
            <div className="bk-row mt-1 flex items-end justify-between gap-3 border-t border-line pt-4" style={{ "--i": 3 } as React.CSSProperties}>
              <div>
                <dt className="text-[11px] font-semibold uppercase tracking-[0.12em] text-ink-muted">Booking ref</dt>
                <dd className="mt-1 font-mono text-[22px] tracking-[0.08em]">{pass.code}</dd>
              </div>
              <span className="text-caption text-ink-muted">Show at the counter</span>
            </div>
          )}
        </dl>
      </section>

      {before && <PassBefore {...before} home={home} business={b.name} />}

      {/* Booked with a Tikka: its code and QR are on the card, which is what the counter needs. */}
      {pass.tikka && (
        <section className="rounded-card border border-line bg-surface-raised p-4" aria-label="Your Tikka">
          <p className="text-label flex items-center gap-1.5 text-ink-muted">
            <Ticket size={16} aria-hidden="true" />
            Your Tikka{pass.tikka.used ? " · used" : ""}
          </p>
          <p className="text-body-lg mt-1 font-semibold">{pass.tikka.reward}</p>
          {!pass.tikka.used && <p className="text-body mt-1 text-ink-muted">Show your Tikka at the counter to get it.</p>}
          <a href={`/t/${pass.tikka.token}`} className="biz-btn mt-3 min-h-12 w-full border border-line-strong">
            Open your Tikka
          </a>
        </section>
      )}

      {pass.status === "held" && pass.depositKobo && pass.transfer ? (
        // Paid by transfer straight to the business (docs/DIRECT_TRANSFERS.md).
        <TransferPay
          kind="booking"
          token={token}
          kobo={Math.max(pass.depositKobo - pass.transfer.receivedKobo, 0) || pass.depositKobo}
          reference={pass.code}
          businessName={b.name}
          account={pass.transfer.account}
          holdUntil={pass.transfer.holdUntil}
          sentAt={pass.transfer.sentAt}
          answer={pass.transfer.answer}
          cardToo={pass.transfer.cardToo}
          idChecked={pass.transfer.idChecked}
          saidKobo={pass.transfer.saidKobo}
          receivedKobo={pass.transfer.receivedKobo}
          missing={pass.transfer.missing}
          lapsed={pass.transfer.lapsed}
          summary={{
            what: pass.service,
            detail: pass.detail,
            when: `${when.weekday.slice(0, 3)} ${when.day} ${when.month}, ${when.time}`,
            totalKobo: pass.priceKind === "fixed" ? pass.priceKobo : null,
            depositKobo: pass.depositKobo,
            leftAfterKobo: leftToPay(pass, pass.depositKobo),
            reference: pass.code,
          }}
        />
      ) : pass.status === "held" && pass.depositKobo ? (
        <HeldPay token={token} depositKobo={pass.depositKobo} holdLive={!!pass.holdLive} name={b.name} />
      ) : null}

      {steps.length > 0 && (
        <section className="grid gap-3 rounded-card border border-line bg-surface-raised px-4 pb-4 pt-2" aria-label="Your payments">
          <PlanSteps steps={steps} />
          {payNow > 0 && <PayPart token={token} label={`Pay ${naira(payNow / 100)}`} allLabel={leftKobo > payNow ? `Pay everything left, ${naira(leftKobo / 100)}` : undefined} />}
          {leftKobo > 0 && <p className="text-caption text-ink-muted">Payments aren&apos;t refundable through Tikka; for anything about this booking, message {b.name}.</p>}
        </section>
      )}

      {pass.status === "held" || passedOn || offer?.state === "ask" ? null : cancelled ? (
        <p className="text-body rounded-md bg-surface-sunken px-4 py-3">
          {/* The customer can cancel from here too, so don't say who did. */}
          This booking was cancelled. Message {b.name} to find another time.
        </p>
      ) : pass.status === "arrived" ? (
        <p className="text-body text-ink-muted">Thanks for coming to {b.name}, {pass.firstName}.</p>
      ) : (
        <p className="text-body text-ink-muted">
          Hi {pass.firstName}, you&apos;re booked. Show this page or your ref when you arrive.{change ? "" : ` To move or cancel, message ${b.name}.`}
        </p>
      )}
      {change && pass.status === "booked" && offer?.state !== "ask" && (
        <PassChange token={token} slug={change.slug} minutes={change.minutes} gap={change.gap} eventDay={change.eventDay} startsAt={change.startsAt} personId={change.personId} depositKobo={pass.depositPaidKobo ?? 0} rules={b.bookingRules ?? []} />
      )}

      {review && <PassReview token={token} businessName={b.name} shownAs={review.shownAs} state={review.state} review={review.review} />}
      {comeBack && <ComeBackCard c={comeBack} />}
      {birthday && !passedOn && offer?.state !== "ask" && <PassBirthday token={token} business={b.name} words={giftWords(birthday.reward)} />}
      {offers && !passedOn && offer?.state !== "ask" && <PassOffers token={token} business={b.name} />}

      {number && (
        <a href={whatsappLink(number, message)} target="_blank" rel="noopener noreferrer" className="biz-btn min-h-[52px] w-full bg-ink text-surface-raised">
          <ActionIcon kind="whatsapp" />
          Message {b.name}
        </a>
      )}
      <p className="text-caption text-center text-ink-muted">Keep this link to find your booking again.</p>
    </div>
  );
}

export default function Page(props: PageProps<"/bk/[token]">) {
  return (
    <main data-theme="light" className="min-h-dvh bg-surface-sunken text-ink">
      <Suspense fallback={<LoadingGrid bare tiles={0} rows={4} className="mx-auto max-w-md px-4 py-8" />}>
        <Pass params={props.params} searchParams={props.searchParams} />
      </Suspense>
    </main>
  );
}

// A held booking's deposit, with the booking fee on top when it carries one (lib/fees.ts).
async function HeldPay({ token, depositKobo, holdLive, name }: { token: string; depositKobo: number; holdLive: boolean; name: string }) {
  const feeKobo = await dbCustomerFeeFor("booking", token);
  const deposit = naira(depositKobo / 100);
  const total = naira((depositKobo + feeKobo) / 100);
  return (
    <section className="grid gap-3 rounded-card border border-line bg-surface-raised p-4">
      <p className="text-body">
        {holdLive
          ? `Your time is held for a few minutes. Pay the ${deposit} deposit to book it.`
          : `Your deposit wasn't paid, so the time isn't booked yet. Pay ${deposit} to book it if it's still free.`}
      </p>
      {feeKobo > 0 && (
        <dl className="text-body grid gap-1.5 rounded-md bg-surface-sunken px-4 py-3">
          <div className="flex justify-between gap-3">
            <dt>Deposit</dt>
            <dd className="text-code">{deposit}</dd>
          </div>
          <div className="flex justify-between gap-3 text-ink-muted">
            <dt>Booking fee</dt>
            <dd className="text-code">{naira(feeKobo / 100)}</dd>
          </div>
          <div className="flex justify-between gap-3 border-t border-line pt-1.5 font-bold">
            <dt>You pay</dt>
            <dd className="text-code">{total}</dd>
          </div>
        </dl>
      )}
      <FinishPaying token={token} label={feeKobo > 0 ? `Pay ${total}` : `Pay ${deposit} deposit`} />
      <p className="text-caption text-ink-muted">
        This deposit holds your time. {feeKobo > 0 ? "It and the booking fee aren't" : "It isn't"} refundable through Tikka. To move or cancel, message {name}.
      </p>
    </section>
  );
}
