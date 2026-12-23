import { ChevronRight, Sparkles } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { AskButton } from "@/components/report/AskButton";
import { bestLine, dayNames, fillDayAsk, MIN_WEEKS, type BestDaysResult } from "@/lib/best-days";

// Best days (lib/best-days.ts), for owners who aren't tech-savvy: the answer in one line, one thing to
// do about the quiet day, then the numbers behind it. Server-rendered.

const naira = (kobo: number) => "₦" + Math.round(kobo / 100).toLocaleString("en-NG");
const visits = (n: number) => `${n} ${n === 1 ? "visit" : "visits"}`;

export function BestDaysView({ x, spark }: { x: BestDaysResult; spark: string | null }) {
  if (!x.ready)
    return (
      <section className="grid gap-3 rounded-card border border-line bg-surface-raised p-5">
        <p className="text-[19px] leading-snug font-bold">{x.weeks < MIN_WEEKS ? "Your best days show after your first month." : "Not enough visits to tell yet."}</p>
        <p className="text-body text-ink-muted">Mark every customer on Today as they come in, walk-ins too. This page then works out which days bring in the most.</p>
        <Link href="/app" className="btn btn-lg rounded-pill">
          Go to Today
        </Link>
      </section>
    );
  const { r } = x;
  const money = r.days.some((d) => d.kobo > 0);
  const top = Math.max(1, ...r.days.map((d) => (money ? d.kobo : d.visits)));
  const topRate = r.rates[0]?.koboPerHour ?? 1;

  return (
    <>
      <section className="grid gap-2 rounded-card bg-night p-5 text-on-night" data-theme="light">
        <p className="text-[26px] leading-tight font-extrabold">{bestLine(r)}</p>
        {money && r.best.length > 0 && (
          <ul className="text-body grid gap-1">
            {r.best.map((d) => (
              <li key={d.name}>
                About {naira(d.averageKobo)} on an average {d.name}
              </li>
            ))}
          </ul>
        )}
      </section>

      {r.quiet && (
        <section className="grid gap-3 rounded-card border border-line bg-brand-soft p-4" aria-label="What to do next">
          <p className="flex items-start gap-3">
            <Sparkles size={20} className="mt-0.5 shrink-0 text-brand" aria-hidden="true" />
            <span className="min-w-0">
              {spark && <b className="text-caption block text-brand">{spark}</b>}
              <span className="text-body">
                {dayNames([r.quiet])} are quiet: {r.quiet.visits ? `only ${visits(r.quiet.visits)}` : "nobody came in"} in {r.weeks} weeks. {spark ? "Shall I find people to ask for the next one?" : "Message a few customers for the next one."}
              </span>
            </span>
          </p>
          {spark ? (
            <AskButton ask={fillDayAsk(r.quiet.name)} label={`Find people for ${r.quiet.name}`} />
          ) : (
            <Link href="/app/follow-up" className="btn min-h-12 rounded-pill">
              Follow up <ChevronRight size={18} aria-hidden="true" />
            </Link>
          )}
        </section>
      )}

      <Card title={money ? "What an average day brings in" : "Visits on each day"}>
        {r.days.map((d) => (
          <li key={d.name} className="grid gap-1.5 px-4 py-3">
            <span className="flex items-baseline justify-between gap-3">
              <b>{d.name}</b>
              <b className="shrink-0 tabular-nums">{money ? naira(d.averageKobo) : d.visits}</b>
            </span>
            <Bar share={(money ? d.kobo : d.visits) / top} strong={r.best.includes(d)} />
            {money && (
              <span className="text-caption text-ink-muted">
                {visits(d.visits)} in {r.weeks} weeks
              </span>
            )}
          </li>
        ))}
      </Card>

      {r.rates.length > 0 && (
        <Card title="What pays best for your time">
          {r.rates.slice(0, 5).map((s, i) => (
            <li key={s.name} className="grid gap-1.5 px-4 py-3">
              <span className="flex items-baseline justify-between gap-3">
                <b className="min-w-0 break-words">{s.name}</b>
                <b className="shrink-0 tabular-nums">{naira(s.koboPerHour)} an hour</b>
              </span>
              <Bar share={s.koboPerHour / topRate} strong={i === 0} />
            </li>
          ))}
        </Card>
      )}

      {r.time && (
        <p className="text-body rounded-card border border-line bg-surface-raised p-4">
          <b>Most appointments are in the {r.time.name.slice(0, -1)}</b>: {r.time.visits} of {r.time.of}.
        </p>
      )}

      <p className="text-caption text-ink-muted">
        From {visits(r.visits)} you marked in the last {r.weeks} full weeks. Money counts on the day the customer came in
        {r.rates.length > 0 ? ", and an hour is the time you set for each service, before what you spend on products" : ""}.
        {r.packages && " Visits from a prepaid package are counted without money, because it was paid earlier."}
      </p>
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

function Card({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="rounded-card border border-line bg-surface-raised" aria-label={title}>
      <h2 className="px-4 pt-4 pb-2 text-[17px] font-bold">{title}</h2>
      <ul className="divide-y divide-line">{children}</ul>
    </section>
  );
}
