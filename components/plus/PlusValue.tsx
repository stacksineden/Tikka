import { ChevronDown, HandHeart, Layers, MessageCircle, Stamp, TicketCheck, TrendingUp } from "lucide-react";
import Link from "next/link";
import { LIMITED_OFFERS, PREPAID_VISITS } from "@/lib/features";
import { shortDate } from "@/lib/format";
import { groupLine, headline, timesLine, type PlusValue, type PlusValueKind, type PlusValueRow } from "@/lib/plus-value";
import { priceLabel } from "@/lib/pricing";

// "What Tikka Plus brought you this month" (lib/plus-value.ts): the full card on the Tikka Plus
// page, and one line on Today. Owners only.

const ICONS: Record<PlusValueKind, typeof Layers> = { friend: HandHeart, drop: Layers, loyalty: Stamp, package: TicketCheck, follow_up: MessageCircle };

/** What to set up when nothing has come in yet, each one only if it isn't running. */
export interface PlusNext {
  drop: boolean;
  loyalty: boolean;
  friend: boolean;
}

/** Every visit counted: who, when, the action that brought them and how much. Adds up to the total. */
export function PlusValueRows({ rows }: { rows: PlusValueRow[] }) {
  if (!rows.length) return null;
  return (
    <details className="group">
      <summary className="text-label flex min-h-11 cursor-pointer list-none items-center gap-2 text-brand [&::-webkit-details-marker]:hidden">
        <ChevronDown size={18} className="shrink-0 transition-transform group-open:rotate-180" aria-hidden="true" /> See what brought each one
      </summary>
      <ul className="grid divide-y divide-line">
        {rows.map((r, i) => (
          <li key={i} className="flex items-start justify-between gap-3 py-3">
            <span className="min-w-0">
              <span className="text-body block font-bold">{r.name}</span>
              <span className="text-caption block">{r.how}</span>
              <span className="text-caption block text-ink-muted">{r.kind === "package" ? "Paid" : "Came in"} {shortDate(r.at)}</span>
            </span>
            {r.spentKobo > 0 ? <span className="shrink-0 font-mono">{priceLabel(r.spentKobo)}</span> : <span className="text-caption shrink-0 text-ink-muted">No amount added</span>}
          </li>
        ))}
      </ul>
    </details>
  );
}

export function PlusValueCard({ value, priceKobo, planName, preview = false, next }: { value: PlusValue; priceKobo?: number; planName?: string; preview?: boolean; next?: PlusNext }) {
  const h = headline(value);
  const times = timesLine(value, priceKobo, planName);
  const steps = next ? ([next.drop && { href: "/app/drops/new", label: "Run your offer" }, next.loyalty && { href: "/app/loyalty", label: "Turn on your loyalty card" }, next.friend && { href: "/app/friends", label: "Turn on Bring a friend" }].filter(Boolean) as { href: string; label: string }[]) : [];
  return (
    <section className="grid gap-3 rounded-card border-2 border-success bg-surface-raised p-5" aria-labelledby="plus-value-title">
      <p id="plus-value-title" className="text-label text-ink-muted">
        {preview ? "What Tikka Plus brought in · last 30 days (demo)" : `What Tikka Plus brought you · since ${shortDate(value.since)}`}
      </p>
      <p className="grid gap-0.5">
        <b className="font-mono text-[28px] leading-tight">{h.big}</b>
        <span className="text-body text-ink-muted">{h.small}</span>
      </p>
      {times && (
        <p className="text-body flex items-center gap-2 font-bold text-success">
          <TrendingUp size={20} className="shrink-0" aria-hidden="true" /> {times}
        </p>
      )}
      {value.groups.length > 0 && (
        <ul className="grid gap-2.5 border-t border-line pt-3">
          {value.groups.map((g) => {
            const Icon = ICONS[g.kind];
            return (
              <li key={g.kind} className="text-body flex items-start gap-2.5">
                <Icon size={20} className="mt-0.5 shrink-0 text-brand" aria-hidden="true" />
                <span className="min-w-0 flex-1">{groupLine(g)}</span>
                {g.spentKobo > 0 && <span className="shrink-0 font-mono">{priceLabel(g.spentKobo)}</span>}
              </li>
            );
          })}
        </ul>
      )}
      <PlusValueRows rows={value.rows} />
      {value.visits === 0 && (
        <div className="grid gap-2">
          <p className="text-body text-ink-muted">Clients who come in {LIMITED_OFFERS && "with a Tikka from your offer, "}for their loyalty card reward, through a friend or after you message them show here{PREPAID_VISITS && ", and prepaid visits you sell"}.</p>
          {steps.length > 0 && (
            <div className="flex flex-wrap gap-2">
              {steps.map((s) => (
                <Link key={s.href} href={s.href} className="btn btn-secondary min-h-11 text-label">
                  {s.label}
                </Link>
              ))}
            </div>
          )}
        </div>
      )}
      <p className="text-caption text-ink-muted">
        Counts the money you recorded when they paid, each visit once{(PREPAID_VISITS || value.groups.some((g) => g.kind === "package")) && ", and prepaid visits on the day they\u2019re paid for"}. A message counts when they come in and pay within 30 days of your message. Regular visits aren&apos;t counted.
      </p>
    </section>
  );
}

/** Today's one line: only when something came in. */
export function PlusValueLine({ value }: { value: PlusValue }) {
  if (!value.visits) return null;
  const h = headline(value);
  return (
    <Link href="/app/plus" className="flex min-h-14 items-center gap-3 rounded-card border border-line bg-surface-raised px-4 py-3">
      <TrendingUp size={20} className="shrink-0 text-success" aria-hidden="true" />
      <span className="text-body min-w-0 flex-1">
        <b>Tikka Plus this month:</b> <span className="font-mono">{h.big}</span> {h.small.replace(" Tikka Plus brought in", "")}
      </span>
      <span className="text-label shrink-0 text-brand">See</span>
    </Link>
  );
}
