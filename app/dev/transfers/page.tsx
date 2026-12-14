import "@/components/business/site.css";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { CheckPayments } from "@/components/transfers/CheckPayments";
import { CheckPaymentsCard } from "@/components/transfers/CheckPaymentsCard";
import { TransferPay } from "@/components/payments/TransferPay";
import { TakeCards } from "@/components/payments/TakeCards";
import { CacLater } from "@/components/payments/CacLater";
import { TransfersOnCard } from "@/components/transfers/TransfersOnCard";
import { TheyPaidMe } from "@/components/transfers/TheyPaidMe";
import { PaymentsCard } from "@/components/payments/PaymentsTeaser";
import { BizFaq } from "@/components/landing/ForBusinesses";
import { DepositVisual } from "@/components/landing/FeatureVisuals";

// DEV ONLY: every screen of paying the business directly (docs/DIRECT_TRANSFERS.md) with sample
// data, for checking at 375px without making bookings in the shared database. Buttons that call the
// server won't find these sample rows.

export const metadata: Metadata = { title: "Direct transfers", robots: { index: false, follow: false } };

const account = { bankName: "Moniepoint MFB", accountNumber: "8123456789", accountName: "RONKE ADE BEAUTY" };
// Sample times around now (after connection(), so they're read per request).
function sampleTimes() {
  const now = Date.now();
  return { inHalfAnHour: new Date(now + 30 * 60_000).toISOString(), ago: (m: number) => new Date(now - m * 60_000).toISOString() };
}

export default function Page() {
  if (process.env.NODE_ENV === "production") notFound();
  return (
    <Suspense>
      <Screens />
    </Suspense>
  );
}

async function Screens() {
  await connection();
  const { inHalfAnHour, ago } = sampleTimes();
  const rows = [
    { kind: "booking" as const, id: "b1", firstName: "Ada", phone: "2348150000002", kobo: 1_000_000, for: "Full glam", startsAt: null, when: "Thursday 17 Dec, 10:00am", ref: "BK-7QX2", sentAt: ago(12), token: "x" },
    { kind: "link" as const, id: "l1", firstName: "Halima", phone: null, kobo: 1_500_000, for: "Balance for bridal trial", startsAt: null, ref: "PL8K2M4QRT", sentAt: ago(190), token: "y" },
  ];
  const unsent = [
    { kind: "link" as const, id: "u1", firstName: "Tofunmi", phone: "2348150000003", kobo: 1_800_000, for: "makeup", startsAt: null, ref: "TR0Q45Z6DZ", token: "z", createdAt: ago(80), copiedAt: ago(14), notReceived: false, expired: false },
    { kind: "booking" as const, id: "u2", firstName: "Bisi", phone: "2348150000004", kobo: 600_000, for: "Soft glam", startsAt: null, when: "Saturday 19 Dec, 10:00am", ref: "BK-9RT4", token: "w", createdAt: ago(45), copiedAt: null, notReceived: false, expired: true },
    { kind: "link" as const, id: "u3", firstName: "Kemi", phone: null, kobo: 500_000, for: "Lashes", startsAt: null, ref: "PL2M9QW4RT", token: "v", createdAt: ago(300), copiedAt: null, notReceived: false, expired: false },
  ];
  const step = (title: string, children: React.ReactNode) => (
    <section className="grid gap-2">
      <h2 className="text-label text-ink-muted">{title}</h2>
      {children}
    </section>
  );
  return (
    <main data-theme="light" className="min-h-dvh bg-surface-sunken text-ink">
      <div className="mx-auto grid max-w-md gap-8 px-4 py-8">
        <h1 className="text-heading">Direct transfers</h1>
        {step("Pass: send it", <TransferPay kind="booking" token="0" kobo={1_000_000} reference="BK-7QX2" businessName="Ronke's Glam" account={account} holdUntil={inHalfAnHour} sentAt={null} answer={null} cardToo idChecked />)}
        {step("Pass: waiting for the owner", <TransferPay kind="booking" token="0" kobo={1_000_000} reference="BK-7QX2" businessName="Ronke's Glam" account={account} holdUntil={inHalfAnHour} sentAt={ago(3)} answer={null} />)}
        {step("Pass: not received", <TransferPay kind="booking" token="0" kobo={1_000_000} reference="BK-7QX2" businessName="Ronke's Glam" account={account} holdUntil={inHalfAnHour} sentAt={ago(40)} answer="not_received" idChecked />)}
        {step("Pass: hold ran out, never sent", <TransferPay kind="booking" token="0" kobo={1_000_000} reference="BK-7QX2" businessName="Ronke's Glam" account={null} sentAt={null} answer={null} />)}
        {step("Payment link", <TransferPay kind="link" token="0" kobo={1_500_000} reference="PL8K2M4QRT" businessName="Ronke's Glam" account={account} sentAt={null} answer={null} idChecked />)}
        {step("Today, Money and Calendar card", <><CheckPaymentsCard rows={rows.slice(0, 1)} /><CheckPaymentsCard rows={rows} /></>)}
        {step("Card: may have paid (copied, never said sent)", <><CheckPaymentsCard rows={[]} maybe={unsent.slice(0, 1)} /><CheckPaymentsCard rows={rows} maybe={unsent.slice(0, 1)} /></>)}
        {step("Check payments", <CheckPayments rows={rows} unsent={unsent} businessName="Ronke's Glam" />)}
        {step("Money: a waiting transfer link", <div className="grid rounded-card border border-line bg-surface-raised p-4"><TheyPaidMe kind="link" id="u1" firstName="Tofunmi" kobo={1_800_000} /></div>)}
        {step("Get paid: how customers pay you", <TakeCards cards={false} />)}
        {step("Get paid: CAC papers later", <CacLater />)}
        {step("Today: existing owners once the switch is on", <TransfersOnCard />)}
        {step("Home card (switch on)", <PaymentsCard transfers />)}
        {step("For businesses: deposit picture (switch on)", <DepositVisual transfers />)}
      </div>
      <BizFaq tiers={[]} plusKobo={1_000_000} transfers />
      <div className="hidden">
      </div>
    </main>
  );
}
