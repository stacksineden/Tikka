import { ChevronRight, Eye } from "lucide-react";
import Link from "next/link";
import { SOURCE_LABEL, weekLine, type PageVisitStats } from "@/lib/page-visits";

// Your page: how many people opened the page (20261227110000_page_visits.sql). A headline number, a
// 14-day bar strip (one series, the brand hue; each bar says its day and count on hover and to screen
// readers) and the top places visitors came from. One visit per visitor per day; the team doesn't count.
// Free shows the week's number; the 14 days and where they came from are Tikka Plus (docs/PLUS_PHASES.md).

const dayName = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString("en-NG", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });

export function PageVisits({ stats, slug, plus = true }: { stats: PageVisitStats; slug: string; plus?: boolean }) {
  const max = Math.max(1, ...stats.days.map((d) => d.visits));
  const top = stats.sources.filter((s) => s.visits > 0).slice(0, 3);
  const empty = stats.total === 0;

  return (
    <section className="rounded-card border border-line bg-surface-raised p-4" aria-labelledby="visits-h">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p id="visits-h" className="text-label flex items-center gap-1.5 text-ink-muted">
            <Eye size={16} aria-hidden="true" /> Visits to your page
          </p>
          <p className="mt-1 font-mono text-[34px] font-bold leading-none tabular-nums">{stats.week.toLocaleString("en-NG")}</p>
          <p className="text-body mt-1">{empty ? "No visits yet" : weekLine(stats.week, stats.prevWeek)}</p>
        </div>
        <dl className="text-caption grid shrink-0 gap-1 text-right text-ink-muted">
          <div>
            <dt className="inline">Today </dt>
            <dd className="inline font-semibold text-ink tabular-nums">{stats.today.toLocaleString("en-NG")}</dd>
          </div>
          <div>
            <dt className="inline">Last 30 days </dt>
            <dd className="inline font-semibold text-ink tabular-nums">{stats.month.toLocaleString("en-NG")}</dd>
          </div>
        </dl>
      </div>

      {!empty && !plus && (
        <Link href="/app/plus" className="text-caption mt-3 flex min-h-11 items-center justify-between gap-2 rounded-md bg-brand-soft px-3 py-2 text-ink">
          <span>
            <b>See where they came from</b> (Instagram, WhatsApp, Google) and every day for 2 weeks, with Tikka Plus.
          </span>
          <ChevronRight size={16} className="shrink-0 text-ink-muted" aria-hidden="true" />
        </Link>
      )}

      {!empty && plus && (
        <>
          <ol className="mt-4 flex h-16 items-end gap-[2px]" aria-label="Visits each day, last 14 days">
            {stats.days.map((d) => (
              <li key={d.day} className="flex h-full flex-1 items-end" title={`${dayName(d.day)}: ${d.visits}`}>
                <span className="sr-only">
                  {dayName(d.day)}: {d.visits} visit{d.visits === 1 ? "" : "s"}
                </span>
                <span
                  aria-hidden="true"
                  className={`block w-full rounded-t-[4px] ${d.visits ? "bg-brand" : "bg-line"}`}
                  style={{ height: d.visits ? `${Math.max(8, (d.visits / max) * 100)}%` : "2px" }}
                />
              </li>
            ))}
          </ol>
          <p className="text-caption mt-1 flex justify-between text-ink-muted" aria-hidden="true">
            <span>{dayName(stats.days[0]?.day ?? "")}</span>
            <span>Today</span>
          </p>
        </>
      )}

      {plus && top.length > 0 && (
        <p className="text-caption mt-3 text-ink-muted">
          From: {top.map((s) => `${SOURCE_LABEL[s.source]} ${s.visits}`).join(" · ")}
        </p>
      )}
      <p className="text-caption mt-2 text-ink-muted">
        {empty ? `Share usetikka.com/${slug} on your status and put it in your bio. Visits show here.` : "Each person counts once a day. You and your team don't count."}
      </p>
    </section>
  );
}
