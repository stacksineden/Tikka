import "@/components/business/site.css";
import type { Metadata } from "next";
import { BadgeCheck, Lock, ShieldCheck } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { after } from "next/server";
import { Suspense } from "react";
import { bizSerif } from "@/components/business/fonts";
import { PayButton } from "@/components/payments/PayButton";
import { ActionIcon } from "@/components/tikka/ActionIcon";
import { whatsappLink } from "@/lib/booking";
import { getBusinessBySlug } from "@/lib/data";
import { naira, shortDate } from "@/lib/format";
import { bookingNumber } from "@/lib/page";
import { dbCustomerFeeFor } from "@/lib/customer-fee-db";
import { dbCompletePayLink, dbPayPage, type PayPage } from "@/lib/paylinks-db";
import { demoPayPage, isDemoToken } from "@/lib/paylinks-demo";
import { DemoPayButton } from "@/components/payments/DemoPayButton";
import { TransferPay } from "@/components/payments/TransferPay";

/** A real pay link, or (new direction, development) a demo one. */
const payPage = (token: string) => (isDemoToken(token) ? demoPayPage(token) : dbPayPage(token));
import { sendPayLinkAlert } from "@/lib/push";
import { verifyPayment } from "@/lib/paystack";
import { siteUrl } from "@/lib/supabase/env";
import { LoadingGrid } from "@/components/ui/Loading";

// A pay link (REVENUE_PLAN 5.3): the business, what it's for and how much, then Paystack. Back from
// Paystack (?reference=), the payment is checked with Paystack and recorded before the receipt shows;
// the webhook records it too, whichever comes first. Never the business's account details.

// The link preview in WhatsApp says what it is: "Pay ₦200 to Stacks Glow · Conrrows".
export async function generateMetadata({ params }: PageProps<"/pay/[token]">): Promise<Metadata> {
  const { token } = await params;
  const link = await payPage(token);
  const found = link ? await getBusinessBySlug(link.businessSlug) : null;
  if (!link || !found) return { title: "Pay", robots: { index: false, follow: false } };
  const amount = naira(link.amountKobo / 100);
  const title = link.status === "paid" ? `Paid ${amount} to ${found.business.name}` : `Pay ${amount} to ${found.business.name}`;
  const description = "transfer" in link && link.transfer ? `${link.note}. Pay by bank transfer, straight to ${found.business.name}.` : `${link.note}. Pay securely by card, bank transfer or USSD.`;
  return {
    title: { absolute: `${title} · ${link.note}` },
    description,
    openGraph: { title: `${title} · ${link.note}`, description, type: "website" },
    robots: { index: false, follow: false },
  };
}

async function Pay({ params, searchParams }: { params: PageProps<"/pay/[token]">["params"]; searchParams: PageProps<"/pay/[token]">["searchParams"] }) {
  const [{ token }, sp] = await Promise.all([params, searchParams]);
  const reference = typeof sp.reference === "string" ? sp.reference : null;
  if (reference && reference.startsWith(`pl_${token}_`)) {
    const v = await verifyPayment(reference).catch(() => null);
    if (v?.status === "success") {
      const r = await dbCompletePayLink(reference, v.amountKobo, v.feeKobo, v.email);
      const id = r.id;
      if (r.kind === "paid" && id) after(() => sendPayLinkAlert(id));
    }
  }
  const link = await payPage(token);
  if (!link) notFound();
  const found = await getBusinessBySlug(link.businessSlug);
  if (!found) notFound();
  const b = found.business;
  const number = bookingNumber(b);
  const amount = naira(link.amountKobo / 100);
  // The customer's fee on top (lib/fees.ts), on links made after it was switched on. The business gets the amount.
  // Paid by transfer straight to the business: no fee, no Paystack (docs/DIRECT_TRANSFERS.md).
  const transfer = "transfer" in link ? (link.transfer as PayPage["transfer"]) : undefined;
  const feeKobo = link.status === "open" && !isDemoToken(token) && !transfer ? await dbCustomerFeeFor("pay_link", token) : 0;
  const total = naira((link.amountKobo + feeKobo) / 100);
  const style = { "--biz": b.brandColor, "--on-biz": b.onBrandColor } as React.CSSProperties;

  return (
    <div className={`${bizSerif.variable} mx-auto grid max-w-md gap-5 px-4 pb-16 pt-8`} style={style}>
      <Link href={`/${b.slug}`} className="text-label text-ink-muted">
        ← {b.name}
      </Link>
      <section className="overflow-hidden rounded-card border border-line bg-surface-raised shadow-raised">
        <div className="px-5 pb-4 pt-5" style={{ background: "var(--biz)", color: "var(--on-biz)" }}>
          <p className="text-label opacity-90">{link.status === "paid" ? "Paid" : `Pay ${b.name}`}</p>
          <p className="biz-serif mt-1 text-[40px] leading-none tracking-[-0.01em]">{amount}</p>
          <p className="mt-2 text-[16px] font-semibold">{link.note}</p>
        </div>
        <div className="relative h-0 border-t border-dashed border-line" aria-hidden="true" />
        <div className="grid gap-3 px-5 py-4">
          {link.status === "paid" ? (
            <>
              <p className="text-body flex items-center gap-2 font-semibold text-success">
                <BadgeCheck size={20} aria-hidden="true" />
                Paid{link.paidAt ? ` on ${shortDate(link.paidAt)}` : ""}. Thank you{link.customerName ? `, ${link.customerName}` : ""}!
              </p>
              <p className="text-body text-ink-muted">{isDemoToken(token) || transfer ? "" : "Paystack has emailed your receipt. "}Show this page at {b.name} if they ask.</p>
              {"receiptToken" in link && link.receiptToken && (
                <Link href={`/r/${link.receiptToken}`} className="biz-btn min-h-12 w-full border border-line-strong">
                  See your receipt
                </Link>
              )}
            </>
          ) : link.status === "cancelled" ? (
            <p className="text-body">{b.name} cancelled this payment link. Message them if you still need to pay.</p>
          ) : (
            transfer ? (
              <>
                {link.customerName && <p className="text-body">Hi {link.customerName}, this is from {b.name}.</p>}
                <TransferPay
                  kind="link"
                  token={token}
                  kobo={link.amountKobo}
                  reference={token.toUpperCase()}
                  businessName={b.name}
                  account={transfer.account}
                  sentAt={transfer.sentAt}
                  answer={transfer.answer}
                  idChecked={transfer.idChecked}
                  saidKobo={transfer.saidKobo}
                  summary={{ what: link.note, depositKobo: link.amountKobo, reference: token.toUpperCase() }}
                />
                <p className="text-caption text-ink-muted">
                  The money goes straight to {b.name}&apos;s bank account: Tikka never holds it. Payments aren&apos;t refundable through Tikka; for anything about this payment, message {b.name}.
                </p>
              </>
            ) : (
            <>
              {link.customerName && <p className="text-body">Hi {link.customerName}, this is from {b.name}.</p>}
              {feeKobo > 0 && (
                <dl className="text-body grid gap-1.5 rounded-md bg-surface-sunken px-4 py-3">
                  <div className="flex justify-between gap-3">
                    <dt>{link.note}</dt>
                    <dd className="text-code">{amount}</dd>
                  </div>
                  <div className="flex justify-between gap-3 text-ink-muted">
                    <dt>Service fee</dt>
                    <dd className="text-code">{naira(feeKobo / 100)}</dd>
                  </div>
                  <div className="flex justify-between gap-3 border-t border-line pt-1.5 font-bold">
                    <dt>You pay</dt>
                    <dd className="text-code">{total}</dd>
                  </div>
                </dl>
              )}
              <p className="text-body rounded-md bg-gold-soft px-4 py-3">
                Paying by bank transfer? Send <b className="font-mono">exactly {total}</b>. Paystack sends any other amount back to you.
              </p>
              {isDemoToken(token) ? <DemoPayButton token={token} label={`Pretend it's paid (demo)`} /> : <PayButton token={token} label={`Pay ${total}`} />}
              <p className="text-caption flex items-start gap-2 text-ink-muted">
                <Lock size={14} className="mt-0.5 shrink-0" aria-hidden="true" />
                Paid securely through Tikka with Paystack: card, bank transfer or USSD. The money goes to {b.name}{feeKobo > 0 ? ", and the service fee to Tikka" : ""}. Payments aren&apos;t refundable through Tikka; for anything about this payment, message {b.name}.
              </p>
              {b.idChecked && (
                <p className="text-caption flex items-start gap-2 text-ink-muted">
                  <ShieldCheck size={14} className="mt-0.5 shrink-0" aria-hidden="true" />
                  ID checked by Tikka: we checked the ID of the person who runs {b.name}.
                </p>
              )}
            </>
            )
          )}
        </div>
      </section>
      {!!link.packageToken && (
        <Link href={`/pk/${link.packageToken}`} className="biz-btn min-h-12 w-full border border-line-strong">
          See your package
        </Link>
      )}
      {"bookingToken" in link && !!link.bookingToken && (
        <Link href={`/bk/${link.bookingToken}`} className="biz-btn min-h-12 w-full border border-line-strong">
          See your booking and payments
        </Link>
      )}
      {number && (
        <a
          href={whatsappLink(
            number,
            link.status === "paid"
              ? `Hi ${b.name}, I've paid ${amount} for ${link.note} through Tikka${link.paidAt ? ` (${shortDate(link.paidAt)})` : ""}. Here's my receipt: ${siteUrl()}/pay/${token}`
              : `Hi ${b.name}, I have a question about the ${amount} payment link for ${link.note}.`,
          )} target="_blank" rel="noopener noreferrer" className="biz-btn min-h-12 w-full border border-line-strong">
          <ActionIcon kind="whatsapp" />
          Message {b.name}
        </a>
      )}
    </div>
  );
}

export default function Page(props: PageProps<"/pay/[token]">) {
  return (
    <main data-theme="light" className="min-h-dvh bg-surface-sunken text-ink">
      <Suspense fallback={<LoadingGrid bare tiles={0} rows={4} className="mx-auto max-w-md px-4 py-8" />}>
        <Pay params={props.params} searchParams={props.searchParams} />
      </Suspense>
    </main>
  );
}
