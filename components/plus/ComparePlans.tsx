import { Check, Minus } from "lucide-react";
import { PLUS_COMPARE, type PlanCell } from "@/lib/plus";

// "Compare Free and Tikka Plus": folded under the plans, so the cards stay short and everything
// that comes with Tikka Plus can still be checked before paying (26 Dec 2026).

function Cell({ v }: { v: PlanCell }) {
  if (v === true) {
    return (
      <>
        <Check size={20} className="mx-auto text-success" aria-hidden="true" />
        <span className="sr-only">Included</span>
      </>
    );
  }
  if (v === false) {
    return (
      <>
        <Minus size={18} className="mx-auto text-ink-muted opacity-50" aria-hidden="true" />
        <span className="sr-only">Not included</span>
      </>
    );
  }
  return <span className="text-caption leading-snug font-semibold">{v}</span>;
}

export function ComparePlans() {
  return (
    <details className="group overflow-hidden rounded-card border border-line bg-surface-raised">
      <summary className="text-body flex min-h-14 cursor-pointer list-none items-center justify-between gap-4 px-5 py-3 font-semibold">
        Compare Free and Tikka Plus
        <span className="text-xl text-ink-muted transition-transform group-open:rotate-45" aria-hidden="true">
          +
        </span>
      </summary>
      <table className="text-body w-full table-fixed border-t border-line">
        <colgroup>
          <col className="w-[46%]" />
          <col className="w-[27%]" />
          <col className="w-[27%]" />
        </colgroup>
        <thead>
          <tr className="text-label">
            <th scope="col" className="px-4 py-3 text-left sm:px-5">
              <span className="sr-only">What you get</span>
            </th>
            <th scope="col" className="px-1.5 py-3 text-center">
              Free
            </th>
            <th scope="col" className="bg-brand-soft px-1.5 py-3 text-center text-brand">
              Tikka Plus
            </th>
          </tr>
        </thead>
        {PLUS_COMPARE.map((g) => (
          <tbody key={g.title}>
            <tr>
              <th scope="rowgroup" colSpan={3} className="text-label border-t border-line bg-surface-sunken px-4 py-2.5 text-left text-ink-muted sm:px-5">
                {g.title}
              </th>
            </tr>
            {g.rows.map(([what, free, plus]) => (
              <tr key={what} className="border-t border-line">
                <th scope="row" className="px-4 py-3 text-left font-normal sm:px-5">
                  {what}
                </th>
                <td className="px-1.5 py-3 text-center">
                  <Cell v={free} />
                </td>
                <td className="bg-brand-soft px-1.5 py-3 text-center">
                  <Cell v={plus} />
                </td>
              </tr>
            ))}
          </tbody>
        ))}
      </table>
    </details>
  );
}
