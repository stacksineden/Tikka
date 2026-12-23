import { ArrowDownRight, ArrowUpRight, CalendarCheck, ChevronLeft, ChevronRight, CircleAlert, Download, Sparkles, Users } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { addMonths, headlineMoney, monthName, WEEKDAYS, type MonthReport } from "@/lib/month-report";
import { groupLine, headline } from "@/lib/plus-value";
import { PlusValueRows } from "@/components/plus/PlusValue";
import { AskButton } from "./AskButton";

// The monthly report's screen (lib/month-report.ts), made for owners who aren't tech-savvy: the main
// points in one card, what's missing, one thing to do, then the details in order. Server-rendered.

const naira = (kobo: number) => (kobo < 0 ? "−" : "") + "₦" + Math.round(Math.abs(kobo) / 100).toLocaleString("en-NG");
const times = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
/** Monday first, as owners think of a week. */
const WEEK = [1, 2, 3, 4, 5, 6, 0];

export function MonthReportView({ r, first, last, spark }: { r: MonthReport; first: string; last: string; spark: string | null }) {
  const money = headlineMoney(r);
  const empty = r.money.inKobo === 0 && r.money.spentKobo === 0 && r.people.customers === 0 && r.booked === 0;
  const points = [
    r.bestDay ? `${r.bestDay.name}s were your best day, with ${times(r.bestDay.visits, "visit")}.` : null,
    r.people.returning > 0 ? `${times(r.people.returning, "customer")} came back.` : null,
    r.people.newCustomers > 0 ? `${times(r.people.newCustomers, "customer")} came for the first time.` : null,
  ].filter((x): x is string => !!x);
  const most = Math.max(1, ...r.weekdays);
  const top = Math.max(1, ...r.months.map((m) => m.inKobo));
  const next = r.next;

  return (
    <>
      <MonthSwitch month={r.key} first={first} last={last} />
      {empty ? (
        <section className="grid gap-3 rounded-card border border-line bg-surface-raised p-5">
          <p className="text-[19px] leading-snug font-bold">Nothing recorded {r.range.phrase}.</p>
          <p className="text-body text-ink-muted">Your report fills in by itself as you mark customers and payments on Today.</p>
          <Link href="/app" className="btn btn-lg rounded-pill">
            Go to Today
          </Link>
        </section>
      ) : (
        <>
          <section className="grid gap-1.5 rounded-card bg-night p-5 text-on-night" data-theme="light" aria-labelledby="rep-h">
            <h2 id="rep-h" className="text-label text-on-night-muted">
              {money.label}
            </h2>
            <p className="text-[40px] leading-none font-extrabold break-words tabular-nums">{naira(money.kobo)}</p>
            {money.compare && (
              <p className="text-label flex items-start gap-1">
                {money.up ? <ArrowUpRight size={16} className="mt-0.5 shrink-0" aria-hidden="true" /> : <ArrowDownRight size={16} className="mt-0.5 shrink-0" aria-hidden="true" />}
                {money.compare}
              </p>
            )}
            {points.length > 0 && (
              <ul className="text-body mt-2 grid gap-1 border-t border-on-night/15 pt-3">
                {points.map((p) => (
                  <li key={p}>{p}</li>
                ))}
              </ul>
            )}
          </section>

          {r.missing.map((m) => (
            <Link key={m.id} href={m.href} className="flex items-start gap-3 rounded-md bg-gold-soft px-4 py-3.5">
              <CircleAlert size={22} className="shrink-0 text-gold-text" aria-hidden="true" />
              <span className="text-body min-w-0 flex-1">
                {m.text} <b className="underline underline-offset-4">{m.action}</b>
              </span>
            </Link>
          ))}

          {next && (
            <section className="grid gap-3 rounded-card border border-line bg-brand-soft p-4" aria-label="What to do next">
              <p className="flex items-start gap-3">
                <Sparkles size={20} className="mt-0.5 shrink-0 text-brand" aria-hidden="true" />
                <span className="min-w-0">
                  {spark && <b className="text-caption block text-brand">{spark}</b>}
                  <span className="text-body">{next.text}</span>
                </span>
              </p>
              {next.ask && spark ? (
                <AskButton ask={next.ask} label={next.action} />
              ) : (
                <Link href={next.href ?? "/app/follow-up"} className="btn min-h-12 rounded-pill">
                  {next.ask ? "Follow up" : next.action} <ChevronRight size={18} aria-hidden="true" />
                </Link>
              )}
            </section>
          )}

          <Card title="Money">
            <Row label="Came in" value={naira(r.money.inKobo)} />
            <Row label="Spent" value={r.knowsSpending ? naira(r.money.spentKobo) : "Not added"} />
            {r.knowsSpending && <Row label="Kept" value={naira(r.money.keptKobo)} strong />}
            {r.months.length > 1 && (
              <li className="grid gap-3 px-4 py-3">
                <span className="text-caption text-ink-muted">Money in, month by month</span>
                <ul className="grid gap-2">
                  {r.months.map((m) => (
                    <li key={m.key} className="grid grid-cols-[40px_minmax(0,1fr)_auto] items-center gap-2">
                      <span className="text-caption">{m.name.slice(0, 3)}</span>
                      <Bar share={m.inKobo / top} strong={m.key === r.key} />
                      <span className="text-caption tabular-nums">{naira(m.inKobo)}</span>
                    </li>
                  ))}
                </ul>
              </li>
            )}
          </Card>

          <Card title="Bookings and customers" icon={<Users size={18} aria-hidden="true" />}>
            <Row label="Customers who came in" value={String(r.people.customers)} strong />
            <Row label="New" value={String(r.people.newCustomers)} />
            <Row label="Came back" value={String(r.people.returning)} />
            <Row label={r.range.running ? "Appointments so far" : "Appointments booked"} value={String(r.booked)} />
            <Row label="Didn't show up" value={String(r.noShows)} />
          </Card>

          {r.money.services.length > 0 && (
            <Card title="Best services">
              {r.money.services.slice(0, 3).map((s) => (
                <Row key={s.name} label={s.name} value={naira(s.kobo)} />
              ))}
            </Card>
          )}

          {r.people.visits > 0 && (
            <Card title="Your days" icon={<CalendarCheck size={18} aria-hidden="true" />}>
              <li className="grid gap-2 px-4 py-3">
                <span className="text-caption text-ink-muted">Visits on each day of the week</span>
                <ul className="grid gap-2">
                  {WEEK.map((d) => (
                    <li key={d} className="grid grid-cols-[88px_minmax(0,1fr)_24px] items-center gap-2">
                      <span className="text-caption">{WEEKDAYS[d]}</span>
                      <Bar share={r.weekdays[d] / most} strong={WEEKDAYS[d] === r.bestDay?.name} />
                      <span className="text-caption text-right tabular-nums">{r.weekdays[d]}</span>
                    </li>
                  ))}
                </ul>
              </li>
            </Card>
          )}

          {r.plus && (
            <Card title="What Tikka Plus brought in">
              <li className="px-4 py-3">
                <b className="block text-[22px] leading-tight tabular-nums">{headline(r.plus).big}</b>
                <span className="text-caption text-ink-muted">{headline(r.plus).small}</span>
              </li>
              {r.plus.groups.map((g) => (
                <li key={g.kind} className="text-body flex items-start justify-between gap-3 px-4 py-3">
                  <span className="min-w-0">{groupLine(g)}</span>
                  {g.spentKobo > 0 && <b className="shrink-0 tabular-nums">{naira(g.spentKobo)}</b>}
                </li>
              ))}
              <li className="px-4 py-1">
                <PlusValueRows rows={r.plus.rows} />
              </li>
            </Card>
          )}

          <a href={`/api/month-report?m=${r.key}`} download className="btn btn-secondary btn-lg rounded-pill">
            <Download size={18} aria-hidden="true" /> Download as PDF
          </a>
          <p className="text-caption text-ink-muted">
            One page you can send to your accountant. It shows only what you recorded in Tikka, so anything you didn&apos;t add isn&apos;t in it. Every payment and cost, one by one, is
            under More on Money.
          </p>
        </>
      )}
    </>
  );
}

function Bar({ share, strong }: { share: number; strong: boolean }) {
  return (
    <span className="h-3 overflow-hidden rounded-pill bg-surface-sunken" aria-hidden="true">
      <span className={`block h-full rounded-pill ${strong ? "bg-brand" : "bg-brand/40"}`} style={{ width: share > 0 ? `${Math.max(4, share * 100)}%` : 0 }} />
    </span>
  );
}

function Card({ title, icon, children }: { title: string; icon?: ReactNode; children: ReactNode }) {
  return (
    <section className="rounded-card border border-line bg-surface-raised" aria-label={title}>
      <h2 className="flex items-center gap-2 px-4 pt-4 pb-2 text-[17px] font-bold">
        {icon} {title}
      </h2>
      <ul className="divide-y divide-line">{children}</ul>
    </section>
  );
}

function Row({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <li className="flex min-h-12 items-center justify-between gap-3 px-4 py-2">
      <span className={`min-w-0 break-words ${strong ? "font-bold" : ""}`}>{label}</span>
      <b className="shrink-0 tabular-nums">{value}</b>
    </li>
  );
}

function MonthSwitch({ month, first, last }: { month: string; first: string; last: string }) {
  const side = "grid size-11 shrink-0 place-items-center rounded-pill border border-line bg-surface-raised";
  const link = (key: string, icon: ReactNode) =>
    key >= first && key <= last ? (
      <Link href={`/app/report?m=${key}`} className={side} aria-label={`${monthName(key, true)}`}>
        {icon}
      </Link>
    ) : (
      <span className="size-11 shrink-0" aria-hidden="true" />
    );
  return (
    <nav className="flex items-center justify-between gap-3" aria-label="Month">
      {link(addMonths(month, -1), <ChevronLeft size={20} aria-hidden="true" />)}
      <b className="text-[17px]">{monthName(month, true)}</b>
      {link(addMonths(month, 1), <ChevronRight size={20} aria-hidden="true" />)}
    </nav>
  );
}
