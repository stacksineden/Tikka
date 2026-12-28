"use client";

import { Check } from "lucide-react";
import Link from "next/link";
import { useState, useTransition } from "react";
import { setBudgetsAction } from "@/app/app/price-offer-actions";

// "Do you want clients to tell you their budget?" (lib/price-offers.ts): one answer for the whole business.
// Off until it's answered. Asked in setup, once on Today, and changed on Price offers.

export function BudgetQuestion({ value, onPick, pending = false, children }: { value: boolean | null; onPick: (on: boolean) => void; pending?: boolean; children?: React.ReactNode }) {
  return (
    <section className="grid gap-3 rounded-card border border-line bg-surface-raised p-4" aria-labelledby="budget-q">
      <div>
        <h2 id="budget-q" className="text-title text-[17px]">
          Do you want clients to tell you their budget?
        </h2>
        <p className="text-body mt-1 text-ink-muted">If yes, they see a “Working with a budget?” button under your prices. You choose which budgets to accept.</p>
      </div>
      <div className="grid gap-2 sm:grid-cols-2">
        {([true, false] as const).map((on) => (
          <button key={String(on)} type="button" aria-pressed={value === on} disabled={pending} onClick={() => onPick(on)} className={`btn min-h-12 ${value === on ? "" : "btn-secondary"}`}>
            {value === on && <Check size={18} aria-hidden="true" />}
            {on ? "Yes, let them ask" : "No, my prices are fixed"}
          </button>
        ))}
      </div>
      {children}
    </section>
  );
}

/** On Today, once: it goes after the answer. */
export function BudgetAskCard() {
  const [done, setDone] = useState<boolean | null>(null);
  const [error, setError] = useState("");
  const [pending, start] = useTransition();
  if (done !== null)
    return (
      <div role="status" className="text-body rounded-card border border-line bg-surface-raised px-4 py-3">
        {done ? "Saved. Clients can now tell you their budget." : "Saved. Clients only see your prices. You can change this on Price offers."}
        {done && (
          <Link href="/app/price-offers" className="flex min-h-11 items-center font-semibold text-brand underline underline-offset-4">
            Set your last price (optional)
          </Link>
        )}
      </div>
    );
  return (
    <BudgetQuestion
      value={null}
      pending={pending}
      onPick={(on) =>
        start(async () => {
          const r = await setBudgetsAction(on);
          if (r.ok) setDone(on);
          else setError(r.error);
        })
      }
    >
      {error && (
        <p role="alert" className="text-caption text-danger">
          {error}
        </p>
      )}
    </BudgetQuestion>
  );
}
