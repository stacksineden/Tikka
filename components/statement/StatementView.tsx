import { Download } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { monthName } from "@/lib/month-report";
import { INCOME_ROWS, lengthLabel, statementNotes, statementPeriod, type Statement } from "@/lib/statement";

// The business statement's screen (lib/statement.ts): how many months, the totals, one Download button
// (the PDF has every payment day by day), then every month and what the numbers are. Server-rendered; no JavaScript.

const naira = (kobo: number) => (kobo < 0 ? "−" : "") + "₦" + Math.round(Math.abs(kobo) / 100).toLocaleString("en-NG");

export function StatementView({ s, choices, length, business, base = "/app/statement", pdf = "/api/statement" }: { s: Statement | null; choices: number[]; length: number; business: string; base?: string; pdf?: string }) {
  if (!s)
    return (
      <section className="grid gap-3 rounded-card border border-line bg-surface-raised p-5">
        <p className="text-[19px] leading-snug font-bold">Your statement is ready once you record your first payment.</p>
        <p className="text-body text-ink-muted">Mark every payment on Today, and add what you spend, so it shows everything you earned.</p>
        <Link href="/app" className="btn btn-lg rounded-pill">
          Go to Today
        </Link>
      </section>
    );
  const gaps = s.months.some((m) => m.inKobo > 0 && m.spentKobo === null);
  return (
    <>
      {choices.length > 1 && (
        <nav className="flex flex-wrap gap-2" aria-label="How many months">
          {choices.map((n) => (
            <Link key={n} href={`${base}?m=${n}`} replace scroll={false} aria-current={n === length ? "page" : undefined} className={`inline-flex min-h-11 items-center rounded-pill border px-4 text-body font-semibold ${n === length ? "border-brand bg-brand text-on-brand" : "border-line bg-surface-raised"}`}>
              {lengthLabel(n)}
            </Link>
          ))}
        </nav>
      )}

      <section className="grid gap-1.5 rounded-card bg-night p-5 text-on-night" data-theme="light" aria-labelledby="st-h">
        <h2 id="st-h" className="text-label text-on-night-muted">
          Money in, {statementPeriod(s)}
        </h2>
        <p className="text-[40px] leading-none font-extrabold break-words tabular-nums">{naira(s.inKobo)}</p>
        <ul className="text-body mt-2 grid gap-1 border-t border-on-night/15 pt-3">
          {s.averageKobo !== null && <li>{naira(s.averageKobo)} a month on average</li>}
          {s.keptKobo !== null && <li>{naira(s.keptKobo)} kept after spending</li>}
          {s.customers > 0 && (
            <li>
              {s.customers} {s.customers === 1 ? "customer" : "customers"} came in{s.returning > 0 ? `, ${s.returning} more than once` : ""}
            </li>
          )}
        </ul>
      </section>

      <a href={`${pdf}?m=${length}`} download className="btn btn-lg rounded-pill">
        <Download size={18} aria-hidden="true" /> Download as PDF
      </a>
      <div className="-mt-1 grid justify-items-start">
        <p className="text-caption text-ink-muted">Every payment and cost, day by day, for your accountant, a bank or a lender. It shows customers&apos; names, never their numbers.</p>
        <a href={`${pdf}?m=${length}&names=no`} download className="text-body inline-flex min-h-11 items-center font-semibold underline underline-offset-4">
          Download without names
        </a>
      </div>

      {gaps && (
        <Link href="/app/money" className="text-body rounded-md bg-gold-soft px-4 py-3.5">
          Some months have no spending, so the statement can&apos;t show what you kept in all. <b className="underline underline-offset-4">Open Money</b>
        </Link>
      )}

      <Card title="Month by month">
        {[...s.months].reverse().map((m) => (
          <li key={m.key} className="flex items-start justify-between gap-3 px-4 py-3">
            <span className="min-w-0">
              <b className="block">
                {monthName(m.key, true)}
                {m.running && " so far"}
              </b>
              <span className="text-caption block text-ink-muted">
                {m.spentKobo === null || m.keptKobo === null ? "Spending not recorded" : `Spent ${naira(m.spentKobo)} · kept ${naira(m.keptKobo)}`}
              </span>
            </span>
            <b className="shrink-0 tabular-nums">{naira(m.inKobo)}</b>
          </li>
        ))}
      </Card>

      <Card title="How the money came in">
        {INCOME_ROWS.filter(([k]) => s.income[k] > 0).map(([k, label]) => (
          <li key={k} className="flex min-h-12 items-center justify-between gap-3 px-4 py-2">
            <span className="min-w-0">{label}</span>
            <b className="shrink-0 tabular-nums">{naira(s.income[k])}</b>
          </li>
        ))}
      </Card>

      <section className="text-caption grid gap-1.5 text-ink-muted" aria-label="What the statement says about these numbers">
        <b>The statement also says:</b>
        {statementNotes(s, business).map((n) => (
          <p key={n}>{n}</p>
        ))}
      </section>
    </>
  );
}

function Card({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="rounded-card border border-line bg-surface-raised" aria-label={title}>
      <h2 className="px-4 pt-4 pb-2 text-[17px] font-bold">{title}</h2>
      <ul className="divide-y divide-line">{children}</ul>
    </section>
  );
}
