"use client";

import { useState, useTransition } from "react";
import { setFeePayerAction } from "@/app/app/fee-actions";
import type { FeePayer } from "@/lib/fees";

// On Today when the December 2026 fee is on and the owner hasn't chosen who pays it yet (lib/fees.ts).
// One decision, two big buttons; it goes once they pick. Until then the business pays it.

export function FeeChangedCard({ hasPayments }: { hasPayments: boolean }) {
  const [done, setDone] = useState<FeePayer | null>(null);
  const [problem, setProblem] = useState(false);
  const [pending, start] = useTransition();
  const pick = (payer: FeePayer) =>
    start(async () => {
      const r = await setFeePayerAction(payer);
      if (r.ok) setDone(payer);
      else setProblem(true);
    });

  if (done) {
    return (
      <p role="status" className="text-body rounded-card border border-line bg-surface-raised px-4 py-3">
        Saved. {done === "customer" ? "Your customers pay the fee on top." : "You pay the fee: it comes out of each payment."} You can change it in Get paid.
      </p>
    );
  }
  return (
    <section className="grid gap-3 rounded-card border border-line bg-surface-raised p-4">
      <div>
        <h2 className="text-title text-[17px]">Payment fees changed</h2>
        <p className="text-body mt-1 text-ink-muted">
          Tikka&apos;s fee is now 3% of each {hasPayments ? "deposit and payment link" : "online payment"} (at least ₦200, at most ₦2,500), and you choose who pays it. Until you choose, you pay it.
        </p>
      </div>
      <div className="grid gap-2 sm:grid-cols-2">
        <button type="button" disabled={pending} onClick={() => pick("customer")} className="btn min-h-12">
          My customer pays it
        </button>
        <button type="button" disabled={pending} onClick={() => pick("business")} className="btn btn-secondary min-h-12">
          I&apos;ll pay it
        </button>
      </div>
      {problem && (
        <p role="alert" className="text-caption text-danger">
          Couldn&apos;t save. Check your connection and try again.
        </p>
      )}
    </section>
  );
}
