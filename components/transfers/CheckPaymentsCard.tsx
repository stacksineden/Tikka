import { ChevronRight, Landmark } from "lucide-react";
import Link from "next/link";
import { naira } from "@/lib/format";
import { CHECK_PAYMENTS_URL } from "@/lib/transfers";

/** Today's card: "Check 2 payments": customers who say they sent a transfer (owners only). */
export function CheckPaymentsCard({ rows }: { rows: { firstName: string; kobo: number }[] }) {
  const n = rows.length;
  const first = rows[0];
  return (
    <Link href={CHECK_PAYMENTS_URL} className="flex min-h-11 items-center gap-3 rounded-card border border-line bg-surface-raised p-4">
      <span className="grid size-10 shrink-0 place-items-center rounded-pill bg-gold-soft text-ink">
        <Landmark size={20} aria-hidden="true" />
      </span>
      <span className="min-w-0 flex-1">
        <b className="block text-[17px]">{n === 1 ? `Did ${naira(first.kobo / 100)} come in from ${first.firstName}?` : `Check ${n} payments`}</b>
        <span className="text-caption block text-ink-muted">{n === 1 ? "They say they sent it. Check your bank app, then confirm." : `${first.firstName} and ${n - 1} more say they sent a transfer.`}</span>
      </span>
      <ChevronRight size={20} className="shrink-0 text-ink-muted" aria-hidden="true" />
    </Link>
  );
}
