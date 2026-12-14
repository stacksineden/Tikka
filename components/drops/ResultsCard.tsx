import { count, naira } from "@/lib/format";
import type { DropReport } from "@/lib/report";

const money = (kobo: number) => naira(kobo / 100);

/** The drop report's results (PRD B6): sales are "recorded", reward costs "estimated". */
export function ResultsCard({ report: r, posters = [], again }: { report: DropReport; posters?: { label: string; views: number; claims: number }[]; /** Came in again on a later day (cameBackAgain()). */ again?: { came: number; of: number } }) {
  const rows: [string, string, string?][] = [
    ["Customers who came in", count(r.customers), r.customers ? `${count(r.newCustomers)} new · ${count(r.returningCustomers)} been before` : undefined],
    ["Recorded sales", money(r.recordedSalesKobo), "What staff typed at the counter"],
    ...(r.paidOnlineKobo ? ([["Paid online", money(r.paidOnlineKobo), "Payment links sent for this drop's Tikkas"]] as [string, string, string][]) : []),
    ...(r.bookings || r.bookingKobo
      ? ([["Booked with a Tikka", money(r.bookingKobo), `${count(r.bookings)} booking${r.bookings === 1 ? "" : "s"} · deposits and what they paid at the visit`]] as [string, string, string][])
      : []),
    [
      "Estimated reward cost",
      money(r.estimatedRewardCostKobo),
      r.freeItemsWithoutCost ? `${count(r.freeItemsWithoutCost)} free item${r.freeItemsWithoutCost === 1 ? "" : "s"} not counted` : undefined,
    ],
    ["Tikka fee", r.feeLabel],
    ["Cost " + r.costPerLabel, r.costPerCustomerKobo === null ? "—" : money(r.costPerCustomerKobo), "Reward cost and Tikka fee, shared out"],
    ["Spent beyond the reward", count(r.spentBeyondReward)],
    ...(again && again.of > 0
      ? ([["Came back again", `${count(again.came)} of ${count(again.of)}`, "Came in again on a later day, any way"]] as [string, string, string][])
      : []),
    ["Next-visit Tikkas used", count(r.cameBack)],
    ["Shared their Tikka", count(r.shares), "Tapped \u201cShare my Tikka\u201d"],
  ];
  const usedPosters = posters.filter((p) => p.views > 0 || p.claims > 0);
  return (
    <section className="min-w-0 rounded-card border border-gold/40 bg-gold-soft p-4 sm:p-6" aria-labelledby="results-h">
      <h2 id="results-h" className="text-caption font-semibold uppercase tracking-[0.06em] text-gold-text">
        Results
      </h2>
      <p className="text-heading mt-1">{r.headline}</p>
      {r.gaveLine && <p className="text-body mt-1 font-semibold">{r.gaveLine}</p>}
      <dl className="mt-4 grid gap-px overflow-hidden rounded-md bg-line sm:grid-cols-2">
        {rows.map(([k, v, note]) => (
          <div key={k} className="bg-surface-raised p-3">
            <dt className="text-caption text-ink-muted">{k}</dt>
            <dd className="text-title tabular-nums">{v}</dd>
            {note && <dd className="text-caption text-ink-muted">{note}</dd>}
          </div>
        ))}
      </dl>
      {usedPosters.length > 0 && (
        <div className="mt-4">
          <h3 className="text-body font-semibold">Each poster&rsquo;s QR</h3>
          <ul className="mt-2 divide-y divide-line overflow-hidden rounded-md border border-line bg-surface-raised">
            {usedPosters.map((p) => (
              <li key={p.label} className="flex items-center justify-between gap-3 px-3 py-2.5">
                <span className="min-w-0 truncate">{p.label}</span>
                <span className="text-caption shrink-0 tabular-nums text-ink-muted">
                  {count(p.views)} scanned · {count(p.claims)} claimed
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
