"use client";

import { useState, useTransition } from "react";
import { setFeePayerAction } from "@/app/app/fee-actions";
import { feeSplit, TIKKA_FEE_LINE, type FeePayer } from "@/lib/fees";
import { naira } from "@/lib/format";

// Who pays the fee on payment links and online deposits (lib/fees.ts). Two big choices, nothing
// picked until the owner picks; until then the business pays it, and the screen says so. Each choice
// shows exactly what the customer pays and what the owner receives on an example.

const EXAMPLE_KOBO = 1_000_000; // ₦10,000

export function FeeChoice({ feePayer, chosen }: { feePayer: FeePayer; chosen: boolean }) {
  const [picked, setPicked] = useState<FeePayer | null>(chosen ? feePayer : null);
  const [problem, setProblem] = useState(false);
  const [saved, setSaved] = useState(false);
  const [pending, start] = useTransition();

  const pick = (payer: FeePayer) => {
    if (pending || payer === picked) return;
    const before = picked;
    setPicked(payer);
    setProblem(false);
    setSaved(false);
    start(async () => {
      const r = await setFeePayerAction(payer);
      if (r.ok) setSaved(true);
      else {
        setPicked(before);
        setProblem(true);
      }
    });
  };

  const options: { payer: FeePayer; title: string }[] = [
    { payer: "customer", title: "My customer pays the fee" },
    { payer: "business", title: "I'll pay the fee" },
  ];

  return (
    <div className="grid gap-3">
      <p className="text-body">
        Tikka&apos;s fee is {TIKKA_FEE_LINE} on each online payment. Paystack&apos;s fee comes out of it. Who pays it?
      </p>
      <div className="grid gap-2" role="radiogroup" aria-label="Who pays the fee">
        {options.map(({ payer, title }) => {
          const s = feeSplit(EXAMPLE_KOBO, payer);
          const on = picked === payer;
          return (
            <button
              key={payer}
              type="button"
              role="radio"
              aria-checked={on}
              disabled={pending}
              onClick={() => pick(payer)}
              className={`min-h-14 rounded-card border px-4 py-3 text-left ${on ? "border-brand bg-brand-soft" : "border-line bg-surface-raised"}`}
            >
              <span className="text-body block font-semibold">{title}</span>
              <span className="text-caption block text-ink-muted">
                On {naira(EXAMPLE_KOBO / 100)}: customer pays {naira(s.customerPaysKobo / 100)} · you receive {naira(s.ownerGetsKobo / 100)}
              </span>
            </button>
          );
        })}
      </div>
      {!picked && <p className="text-caption text-ink-muted">Until you choose, you pay it. Your customers never see a fee.</p>}
      {saved && (
        <p role="status" className="text-caption text-ink-muted">
          Saved. New payment links and deposits use this. Ones you already sent stay as they were.
        </p>
      )}
      {problem && (
        <p role="alert" className="text-caption text-danger">
          Couldn&apos;t save. Check your connection and try again.
        </p>
      )}
    </div>
  );
}
