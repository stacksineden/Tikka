// Today's "Take deposits" card (14 Dec 2026, lib/take-deposits.ts): at the top until deposits work,
// one plain line about the next thing to do, opening the screen that does it.

import { ChevronRight, Clock, ShieldCheck } from "lucide-react";
import Link from "next/link";
import { takeDepositsText, type TakeDeposits } from "@/lib/take-deposits";

export function TakeDepositsCard({ card }: { card: TakeDeposits }) {
  const t = takeDepositsText(card);
  const Icon = card.kind === "checking" ? Clock : ShieldCheck;
  const inner = (
    <>
      <span className={`grid size-10 shrink-0 place-items-center rounded-pill ${t.href ? "bg-gold text-ink" : "bg-surface-sunken text-ink-muted"}`}>
        <Icon size={20} aria-hidden="true" />
      </span>
      <span className="grid min-w-0 flex-1 gap-0.5">
        <b className="text-[17px] leading-snug">{t.title}</b>
        <span className="text-caption text-ink-muted">{t.body}</span>
        {t.action && (
          <span className="text-label mt-1 inline-flex items-center gap-0.5 text-brand">
            {t.action} <ChevronRight size={18} aria-hidden="true" />
          </span>
        )}
      </span>
    </>
  );
  return t.href ? (
    <Link href={t.href} className="flex min-h-16 items-start gap-3 rounded-card border-2 border-gold bg-gold-soft px-4 py-3.5">
      {inner}
    </Link>
  ) : (
    <section role="status" className="flex min-h-16 items-start gap-3 rounded-card border border-line bg-surface-raised px-4 py-3.5">
      {inner}
    </section>
  );
}
