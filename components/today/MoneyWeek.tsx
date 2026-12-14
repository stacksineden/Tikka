import { Bell, ChevronRight, CircleAlert, Moon } from "lucide-react";
import Link from "next/link";
import { connection } from "next/server";
import { getBookings } from "@/lib/bookings-data";
import { todayKey, watInstant } from "@/lib/bookings";
import { StayFresh } from "@/components/payments/StayFresh";
import { getBusiness, isDbId } from "@/lib/data";
import { getLedger } from "@/lib/ledger-data";
import { ownerPayLinks, payLinkLimit } from "@/lib/paylinks-data";
import { PayLinksOff } from "@/components/payments/PayLinksOff";
import { depositsOf, moneyBetween, weekStart, type MoneyLine } from "@/lib/ledger";
import type { SessionUser } from "@/lib/types";
import { AddExpenseButton, HowWeCount } from "./MoneyActions";
import { PayLinkList, waitingFirst } from "./PayLinkList";
import { MoneyAlerts } from "./MoneyAlerts";
import { SourceTag } from "./SourceTag";
import { SpentList, type SpentItem } from "./SpentList";

// NEW DIRECTION, stage 2 (docs/OWNER_JOURNEYS.md journey 6): "Am I making money?" for businesses
// from the new setup. This week, Monday to today.

const naira = (kobo: number) => "₦" + Math.round(kobo / 100).toLocaleString("en-NG");

export async function MoneyWeek({ user }: { user: SessionUser }) {
  await connection();
  const now = new Date();
  const from = weekStart(now);
  const to = new Date(from.getTime() + 7 * 86_400_000);
  const [ledger, bookings, links, b, limit] = await Promise.all([
    getLedger(user),
    getBookings(user, new Date(from.getTime() - 60 * 86_400_000), new Date(now.getTime() + 120 * 86_400_000)),
    ownerPayLinks(user),
    getBusiness(user),
    payLinkLimit(user),
  ]);
  const deposits = depositsOf(bookings);
  const m = moneyBetween(ledger, deposits, from, to);
  const waiting = links.filter((l) => l.status === "open");
  // Each thing spent this week, newest first, so a mistake can be taken back.
  const spentThisWeek: SpentItem[] = ledger.expenses
    .filter((e) => new Date(e.at) >= from && new Date(e.at) < to)
    .sort((a, b) => b.at.localeCompare(a.at))
    .map((e) => ({
      id: e.id,
      kind: "once",
      label: e.kind,
      sub: new Date(e.at).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "Africa/Lagos" }),
      amount: naira(e.kobo),
    }));
  const today = todayKey(now);
  const paidIds = new Set(ledger.sales.map((s) => s.bookingId).filter(Boolean));
  const unpaid = bookings.filter((b) => b.status !== "cancelled" && b.status !== "no_show" && new Date(b.startsAt) >= new Date(watInstant(today, 0)) && new Date(b.startsAt) < now && !paidIds.has(b.id)).length;

  return (
    <div className="grid gap-5">
      <div>
        <h1 className="text-heading">Money</h1>
        <p className="text-body-lg mt-1 text-ink-muted">This week, Monday to today.</p>
      </div>
      <div className="grid grid-cols-3 gap-2">
        <Stat label="Money in" kobo={m.inKobo} />
        <Stat label="Spent" kobo={m.spentKobo} />
        <Stat label="You kept" kobo={m.keptKobo} kept />
      </div>
      <HowWeCount />
      <StayFresh waiting={waiting.length > 0} />
      <section className="grid gap-2.5" aria-labelledby="m-links">
        <div className="flex items-baseline justify-between gap-2">
          <h2 id="m-links" className="text-title">
            Payment links
          </h2>
          {links.length > 0 && (
            <Link href="/app/money/links" className="text-label inline-flex min-h-11 items-center gap-1 text-brand">
              See all {links.length} <ChevronRight size={16} aria-hidden="true" />
            </Link>
          )}
        </div>
        {waiting.length > 0 && (
          <p className="text-caption -mt-1.5 text-ink-muted">
            {waiting.length} waiting · {naira(waiting.reduce((n, l) => n + l.amountKobo, 0))}. They turn to Paid as soon as the customer pays.
          </p>
        )}
        <PayLinkList businessName={b?.name ?? ""} links={waitingFirst(links).slice(0, 5)} empty="Links you send show here as Waiting, then Paid." />
        {/* No "Send a payment link" here (14 Dec 2026): a link from Money knew no booking, so a booking it paid
            for still asked for the money on Today. Links start from the booking, Today or the customer. */}
        {limit.ready ? (
          <p className="text-caption text-ink-muted">
            To send one, open their booking on Calendar, tap Take payment on Today, or open the customer&apos;s page. That way it lands on the right booking or bill.
          </p>
        ) : (
          <PayLinksOff why={limit.why} />
        )}
      </section>
      {unpaid > 0 && (
        <Link href="/app" className="flex items-start gap-3 rounded-md bg-gold-soft px-4 py-3.5">
          <CircleAlert size={22} className="shrink-0 text-gold-text" aria-hidden="true" />
          <span className="text-body">
            <b>
              {unpaid} {unpaid === 1 ? "customer" : "customers"} today not marked paid.
            </b>{" "}
            Their money isn&apos;t counted yet. Tap to mark them on Today.
          </span>
        </Link>
      )}
      <AddExpenseButton />
      <Section title="Where it came from" lines={m.came} />
      <Section title="What you spent" lines={m.spent} empty="Nothing added this week." />
      {spentThisWeek.length > 0 && (
        <section className="grid gap-2.5">
          <h2 className="text-title">Added this week</h2>
          <SpentList items={spentThisWeek} empty="Nothing added this week." />
        </section>
      )}
      <section className="grid gap-2.5">
        <div className="flex items-baseline justify-between">
          <h2 className="text-title">Regular costs</h2>
          <span className="text-caption text-ink-muted">Counted for you</span>
        </div>
        <SpentList
          items={ledger.regular.map((r) => ({ id: r.id, kind: "regular" as const, label: r.kind, sub: r.every === "week" ? "Every week" : "Every month", amount: naira(r.kobo) }))}
          empty="Rent, a helper, a shop fee: add them once."
        />
        <AddExpenseButton regular />
      </section>
      {(m.best || m.busiestDay || m.topCustomer) && (
        <section className="grid gap-2.5">
          <h2 className="text-title">This week at a glance</h2>
          <div className="divide-y divide-line rounded-card border border-line bg-surface-raised">
            {m.best && <Row label="Best service" value={m.best.service} />}
            {m.busiestDay && <Row label="Busiest day" value={m.busiestDay} />}
            {m.topCustomer && <Row label="Top customer" value={m.topCustomer.name} />}
          </div>
        </section>
      )}
      <section className="grid gap-2.5">
        <h2 className="text-title">On your phone</h2>
        <div className="divide-y divide-line rounded-card border border-line bg-surface-raised">
          <div className="flex gap-3 px-4 py-3">
            <Moon size={20} className="mt-0.5 shrink-0 text-ink-muted" aria-hidden="true" />
            <span>
              <b>Every evening, 8pm</b>
              <span className="text-caption block text-ink-muted">&quot;Anything you spent today?&quot; Tap a type and the amount, or Nothing today.</span>
            </span>
          </div>
          <div className="flex gap-3 px-4 py-3">
            <Bell size={20} className="mt-0.5 shrink-0 text-ink-muted" aria-hidden="true" />
            <span>
              <b>Every Sunday evening</b>
              <span className="text-caption block text-ink-muted">
                &quot;This week: {naira(m.inKobo)} in, {naira(m.spentKobo)} spent, you kept {naira(m.keptKobo)}.&quot;
              </span>
            </span>
          </div>
        </div>
        <MoneyAlerts vapidKey={process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY} real={isDbId(user.id)} />
      </section>
    </div>
  );
}

function Stat({ label, kobo, kept }: { label: string; kobo: number; kept?: boolean }) {
  return (
    <div className={`rounded-md border p-3 ${kept ? "border-transparent bg-success-soft" : "border-line bg-surface-raised"}`}>
      <span className={`text-caption ${kept ? "" : "text-ink-muted"}`}>{label}</span>
      <b className={`text-code block text-[16px] ${kept ? "text-success" : ""}`}>{naira(kobo)}</b>
    </div>
  );
}

function Section({ title, lines, empty }: { title: string; lines: MoneyLine[]; empty?: string }) {
  return (
    <section className="grid gap-2.5">
      <h2 className="text-title">{title}</h2>
      <div className="divide-y divide-line rounded-card border border-line bg-surface-raised">
        {lines.length === 0 && empty && <p className="text-body px-4 py-3.5 text-ink-muted">{empty}</p>}
        {lines.map((l) => (
          <div key={`${l.label}-${l.source}`} className="flex items-center justify-between gap-3 px-4 py-3">
            <span className="grid min-w-0 gap-1">
              <span>
                {l.label}
                {l.note && <span className="text-caption block text-ink-muted">{l.note}</span>}
              </span>
              <SourceTag source={l.source} />
            </span>
            <b className="text-code shrink-0">{naira(l.kobo)}</b>
          </div>
        ))}
      </div>
    </section>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center justify-between gap-3 px-4 py-3">
      <span>{label}</span>
      <b>{value}</b>
    </div>
  );
}
