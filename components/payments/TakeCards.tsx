"use client";

import { CreditCard, Landmark } from "lucide-react";
import { useState, useTransition } from "react";
import { setPayMethodAction } from "@/app/app/payout-actions";
import { TIKKA_FEE_LINE } from "@/lib/fees";

// How customers pay this business (docs/DIRECT_TRANSFERS.md, D1): by transfer straight to its own
// account, free; cards too only if the owner switches them on (Paystack, with Tikka's fee).

export function TakeCards({ cards }: { cards: boolean }) {
  const [on, setOn] = useState(cards);
  const [problem, setProblem] = useState(false);
  const [pending, start] = useTransition();

  const pick = (next: boolean) => {
    if (pending || next === on) return;
    setOn(next);
    setProblem(false);
    start(async () => {
      const r = await setPayMethodAction(next);
      if (!r.ok) {
        setOn(!next);
        setProblem(true);
      }
    });
  };

  const options = [
    { cards: false, icon: Landmark, title: "Bank transfer only", note: "0% fees. Customers send it straight to your account." },
    { cards: true, icon: CreditCard, title: "Bank transfer and cards", note: `Transfers stay at 0%. A card payment has a fee of ${TIKKA_FEE_LINE}.` },
  ];

  return (
    <section className="grid gap-3 rounded-card border border-line bg-surface-raised p-4 sm:p-5">
      <h2 className="text-title text-[17px] leading-6">How customers pay you</h2>
      <div className="grid gap-2" role="radiogroup" aria-label="How customers pay you">
        {options.map((o) => {
          const picked = on === o.cards;
          const Icon = o.icon;
          return (
            <button
              key={o.title}
              type="button"
              role="radio"
              aria-checked={picked}
              disabled={pending}
              onClick={() => pick(o.cards)}
              className={`flex min-h-14 items-start gap-3 rounded-card border px-4 py-3 text-left ${picked ? "border-brand bg-brand-soft" : "border-line bg-surface-raised"}`}
            >
              <Icon size={20} className="mt-0.5 shrink-0 text-ink-muted" aria-hidden="true" />
              <span className="min-w-0">
                <span className="text-body block font-semibold">{o.title}</span>
                <span className="text-caption block text-ink-muted">{o.note}</span>
              </span>
            </button>
          );
        })}
      </div>
      <p role="alert" className="text-caption min-h-5 text-danger">
        {problem ? "That didn't save. Try again." : ""}
      </p>
    </section>
  );
}
