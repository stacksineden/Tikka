import { getHomeTotals } from "@/lib/home-totals";
import { homeTotalItems } from "@/lib/stats";

// "So far on Tikka" on the homepage: real businesses' bookings, what was paid on them, Tikkas
// claimed and what drops brought in. Server-rendered and cached for about a minute; hidden when
// there's nothing to show yet or the database can't be reached.
export async function LiveTotals() {
  const t = await getHomeTotals();
  const items = t ? homeTotalItems(t) : [];
  if (items.length === 0) return null;
  // Wide screens: one row of however many there are. Phones: two a row, and an odd last one fills its row.
  const wide = ["", "lg:grid-cols-1", "lg:grid-cols-2", "lg:grid-cols-3", "lg:grid-cols-4"][items.length];
  return (
    <section aria-labelledby="totals-h" className="mx-auto max-w-6xl px-5 pb-10 sm:px-6 sm:pb-14">
      <h2 id="totals-h" className="text-caption flex items-center gap-2 font-mono uppercase tracking-[0.12em] text-on-night-muted">
        <span className="size-2 rounded-pill bg-success" aria-hidden="true" />
        So far on Tikka
      </h2>
      <dl className={`mt-3 grid grid-cols-2 gap-px overflow-hidden rounded-card bg-night-raised ring-1 ring-on-night-muted/20 ${wide}`}>
        {items.map((x, i) => (
          <div key={x.key} className={`bg-night px-4 py-4 sm:px-5 sm:py-5 ${i === items.length - 1 && items.length % 2 === 1 ? "col-span-2 lg:col-span-1" : ""}`}>
            <dd className="font-mono text-[26px] leading-tight font-bold tabular-nums text-on-night sm:text-[32px]">{x.value}</dd>
            <dt className="text-label mt-1 text-on-night-muted">{x.label}</dt>
          </div>
        ))}
      </dl>
    </section>
  );
}
