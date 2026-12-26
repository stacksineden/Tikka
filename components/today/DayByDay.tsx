import { ChevronDown } from "lucide-react";
import type { MoneyDay } from "@/lib/ledger";
import { CostActions } from "@/components/money/CostActions";

// Money day by day (18 Dec 2026): an owner checking the week couldn't see which day a number came
// from. Today first; each day opens to who paid, how, and what was spent, each cost with Change and
// Remove. Totals come from moneyByDay(), the same rules as the week, so the days add up to it.

const naira = (kobo: number) => "₦" + Math.round(kobo / 100).toLocaleString("en-NG");

function dayName(day: string, today: string): string {
  if (day === today) return "Today";
  return new Date(`${day}T12:00:00Z`).toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "short", timeZone: "UTC" });
}

export function DayByDay({ days, today }: { days: MoneyDay[]; today: string }) {
  const newestFirst = [...days].reverse();
  return (
    <section className="grid gap-2.5" aria-labelledby="m-days">
      <h2 id="m-days" className="text-title">
        Day by day
      </h2>
      <div className="divide-y divide-line rounded-card border border-line bg-surface-raised">
        {newestFirst.map((d) => {
          const empty = d.entries.length === 0;
          const head = (
            <>
              <span className="min-w-0">
                <b>{dayName(d.day, today)}</b>
                <span className="text-caption block text-ink-muted">
                  {empty ? "Nothing recorded" : `${naira(d.inKobo)} in · ${naira(d.spentKobo)} spent`}
                </span>
              </span>
              {!empty && (
                <span className="flex shrink-0 items-center gap-1">
                  <span className="text-right">
                    <span className="text-caption block text-ink-muted">Kept</span>
                    <b className={`text-code ${d.keptKobo < 0 ? "text-danger" : ""}`}>{d.keptKobo < 0 ? "−" + naira(-d.keptKobo) : naira(d.keptKobo)}</b>
                  </span>
                  <ChevronDown size={18} className="text-ink-muted transition-transform group-open:rotate-180" aria-hidden="true" />
                </span>
              )}
            </>
          );
          if (empty)
            return (
              <div key={d.day} className="flex min-h-14 items-center justify-between gap-3 px-4 py-3">
                {head}
              </div>
            );
          return (
            <details key={d.day} className="group" open={d.day === today}>
              <summary className="flex min-h-14 cursor-pointer list-none items-center justify-between gap-3 px-4 py-3 [&::-webkit-details-marker]:hidden">
                {head}
              </summary>
              <ul className="grid gap-0.5 px-4 pb-3">
                {d.entries.map((e, i) => (
                  <li key={i} className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 rounded-md bg-surface px-3 py-2">
                    <span className="min-w-0">
                      <span className="block break-words">{e.label}</span>
                      <span className="text-caption block break-words text-ink-muted">{e.sub}</span>
                    </span>
                    <span className="flex shrink-0 items-center">
                      <b className={`text-code ${e.kind === "in" ? "text-success" : ""}`}>
                        {e.kind === "in" ? "+" : "−"}
                        {naira(e.kobo)}
                      </b>
                      {e.expense && <CostActions {...e.expense} kobo={e.kobo} day={e.expense.kind === "once" ? d.day : undefined} label={`${e.label}, ${naira(e.kobo)}`} />}
                    </span>
                  </li>
                ))}
              </ul>
            </details>
          );
        })}
      </div>
    </section>
  );
}
