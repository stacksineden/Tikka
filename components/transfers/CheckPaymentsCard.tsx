import { ChevronRight, Landmark } from "lucide-react";
import Link from "next/link";
import { naira } from "@/lib/format";
import { CHECK_PAYMENTS_URL } from "@/lib/transfers";

/**
 * Today's card: "Check 2 payments": customers who say they sent a transfer, and (15 Dec 2026) ones
 * who copied the account number over 10 minutes ago without saying so (`maybe`). Owners only.
 */
export function CheckPaymentsCard({
  rows,
  maybe = [],
  parts = [],
}: {
  rows: { firstName: string; kobo: number }[];
  maybe?: { firstName: string; kobo: number }[];
  /** Part-paid bookings and money to send back (15 Dec 2026). */
  parts?: { state: "waiting" | "refund"; firstName: string; refundKobo: number }[];
}) {
  if (rows.length === 0 && maybe.length === 0 && parts.length === 0) return null;
  if (rows.length === 0 && maybe.length === 0) {
    const back = parts.filter((p) => p.state === "refund");
    const first = back[0] ?? parts[0];
    return (
      <Link href={CHECK_PAYMENTS_URL} className="flex min-h-11 items-center gap-3 rounded-card border border-line bg-surface-raised p-4">
        <span className="grid size-10 shrink-0 place-items-center rounded-pill bg-gold-soft text-ink">
          <Landmark size={20} aria-hidden="true" />
        </span>
        <span className="min-w-0 flex-1">
          <b className="block text-[17px]">
            {back.length === 1 && parts.length === 1
              ? `Send back ${naira(first.refundKobo / 100)} to ${first.firstName}`
              : back.length > 0
                ? `${back.length} to send back`
                : parts.length === 1
                  ? `${first.firstName} hasn't sent the whole deposit`
                  : `${parts.length} waiting for the rest of a deposit`}
          </b>
          <span className="text-caption block text-ink-muted">
            {back.length > 0 ? "Money for a time you didn't keep, or over the price. Send it back, then tap done." : "Their time is kept for a while. Ask for the rest, or book them anyway."}
          </span>
        </span>
        <ChevronRight size={20} className="shrink-0 text-ink-muted" aria-hidden="true" />
      </Link>
    );
  }
  if (rows.length === 0) {
    const m = maybe[0];
    return (
      <Link href={CHECK_PAYMENTS_URL} className="flex min-h-11 items-center gap-3 rounded-card border border-line bg-surface-raised p-4">
        <span className="grid size-10 shrink-0 place-items-center rounded-pill bg-gold-soft text-ink">
          <Landmark size={20} aria-hidden="true" />
        </span>
        <span className="min-w-0 flex-1">
          <b className="block text-[17px]">{maybe.length === 1 ? `${m.firstName} may have paid you ${naira(m.kobo / 100)}` : `${maybe.length} customers may have paid you`}</b>
          <span className="text-caption block text-ink-muted">They copied your account number but didn&apos;t say they sent it. Check your bank app.</span>
        </span>
        <ChevronRight size={20} className="shrink-0 text-ink-muted" aria-hidden="true" />
      </Link>
    );
  }
  const n = rows.length + maybe.length;
  const first = rows[0];
  return (
    <Link href={CHECK_PAYMENTS_URL} className="flex min-h-11 items-center gap-3 rounded-card border border-line bg-surface-raised p-4">
      <span className="grid size-10 shrink-0 place-items-center rounded-pill bg-gold-soft text-ink">
        <Landmark size={20} aria-hidden="true" />
      </span>
      <span className="min-w-0 flex-1">
        <b className="block text-[17px]">{n === 1 ? `Did ${naira(first.kobo / 100)} come in from ${first.firstName}?` : `Check ${n} payments`}</b>
        <span className="text-caption block text-ink-muted">{n === 1 ? "They say they sent it. Check your bank app, then confirm." : `${first.firstName} and ${n - 1} more ${maybe.length ? "may have sent" : "say they sent"} a transfer.`}</span>
      </span>
      <ChevronRight size={20} className="shrink-0 text-ink-muted" aria-hidden="true" />
    </Link>
  );
}
