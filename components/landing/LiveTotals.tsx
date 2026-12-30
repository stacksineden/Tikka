import { getHomeTotals } from "@/lib/home-totals";
import { homeTotalItems } from "@/lib/stats";

// "So far on Tikka" on the homepage: what real businesses took in on Tikka, split into what drops
// brought in and everything else (the two add up to the total), then bookings and clients who came in.
// Server-rendered and cached for about a minute. It says plainly that Tikka is in its pilot (decided
// 7 Dec 2026, so visitors weighing Tikka read the numbers for what they are); with nothing to show yet,
// or the database out of reach, only that line shows.
export async function LiveTotals() {
  const t = await getHomeTotals();
  const items = t ? homeTotalItems(t) : [];
  const pilot = (
    <p className="text-label mt-1.5 max-w-xl text-on-night-muted">
      Tikka is in its pilot, which started in November 2026.{items.length > 0 ? " These are real numbers from the businesses using it so far." : ""}
    </p>
  );
  if (items.length === 0) return <section className="mx-auto max-w-6xl px-5 pb-10 sm:px-6 sm:pb-14">{pilot}</section>;
  // Wide screens: one row of however many there are. Phones: the total fills the first row, then two
  // a row, and an odd last one fills its row. A column never gets narrower than its number, so a
  // growing total takes the room it needs instead of being cut off.
  const wide = ["", "lg:grid-cols-1", "lg:grid-cols-[repeat(2,minmax(min-content,1fr))]", "lg:grid-cols-[repeat(3,minmax(min-content,1fr))]", "lg:grid-cols-[repeat(4,minmax(min-content,1fr))]", "lg:grid-cols-[repeat(5,minmax(min-content,1fr))]"][items.length];
  const rest = items.length - (items[0]?.key === "totalKobo" ? 1 : 0);
  return (
    <section aria-labelledby="totals-h" className="mx-auto max-w-6xl px-5 pb-10 sm:px-6 sm:pb-14">
      <h2 id="totals-h" className="text-caption flex items-center gap-2 font-mono uppercase tracking-[0.12em] text-on-night-muted">
        <span className="size-2 rounded-pill bg-success" aria-hidden="true" />
        So far on Tikka
      </h2>
      {pilot}
      <dl className={`mt-3 grid grid-cols-2 gap-px overflow-hidden rounded-card bg-night-raised ring-1 ring-on-night-muted/20 ${wide}`}>
        {items.map((x, i) => (
          <div key={x.key} className={`bg-night px-4 py-4 sm:px-5 sm:py-5 ${x.key === "totalKobo" || (i === items.length - 1 && rest % 2 === 1) ? "col-span-2 lg:col-span-1" : ""}`}>
            <dd className={`font-mono leading-tight font-bold tabular-nums sm:text-[32px] ${x.key === "totalKobo" ? "text-[32px] text-success" : "text-[26px] text-on-night"}`}>{x.value}</dd>
            <dt className="text-label mt-1 text-on-night-muted">{x.label}</dt>
          </div>
        ))}
      </dl>
    </section>
  );
}
