// "What customers pay now" under a deposit choice (19 Dec 2026): the owner found one sample service
// confusing ("it's talking about just one service"), so the rule shows on each service it covers.

import { FIRST } from "@/lib/deposit-list";

export { namesLine, topPrice } from "@/lib/deposit-list";

const naira = (n: number) => "₦" + Math.round(n).toLocaleString("en-NG");

export interface PricedService {
  name: string;
  /** ₦; the dearest choice when it has choices. */
  price: number;
}

export function PayNowList({ services, depositFor, label = "What customers pay now" }: { services: PricedService[]; depositFor: (price: number) => number; label?: string }) {
  const priced = services.filter((s) => s.price > 0);
  if (!priced.length) return null;
  const shown = priced.slice(0, FIRST);
  return (
    <div className="grid gap-1 rounded-card border border-line bg-surface-raised p-4">
      <span className="text-caption text-ink-muted">{label}</span>
      <ul className="grid gap-1.5">
        {shown.map((s) => (
          <li key={s.name} className="flex items-baseline justify-between gap-3">
            <span className="min-w-0 flex-1">
              <span className="block font-semibold break-words">{s.name}</span>
              <span className="text-caption tabular-nums text-ink-muted">{naira(s.price)}</span>
            </span>
            <b className="shrink-0 tabular-nums">{naira(depositFor(s.price))} now</b>
          </li>
        ))}
      </ul>
      {priced.length > FIRST && <span className="text-caption text-ink-muted">and {priced.length - FIRST} more, the same way</span>}
    </div>
  );
}
