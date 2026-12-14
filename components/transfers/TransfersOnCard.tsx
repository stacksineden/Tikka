"use client";

import { Landmark, X } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { dismissTransfersAction } from "@/app/payments-actions";

// On Today once Tikka switches direct transfers on (docs/DIRECT_TRANSFERS.md), for owners who were
// paid through Paystack before and whose full account number Tikka doesn't have yet. Nothing changes
// until they add it: payments keep working as they do now. Hidden for good with X.

export function TransfersOnCard() {
  const [hidden, setHidden] = useState(false);
  if (hidden) return null;
  return (
    <aside aria-labelledby="t-direct" className="relative grid gap-3 rounded-card border border-line bg-surface-raised p-4 pr-14">
      <span className="grid size-10 place-items-center rounded-pill bg-brand-soft text-brand">
        <Landmark size={20} aria-hidden="true" />
      </span>
      <div>
        <h2 id="t-direct" className="text-[17px] leading-snug font-bold">
          Customers can now pay you directly
        </h2>
        <p className="text-body mt-1 text-ink-muted">
          Deposits and payment links can go straight into your bank account by transfer. <b className="text-ink">0% fees: every naira is yours.</b> Add your full account number to
          start. Until then, payments work as they do now.
        </p>
      </div>
      <Link href="/app/settings/get-paid" className="btn min-h-11 justify-self-start">
        Add my account number
      </Link>
      <button
        type="button"
        onClick={() => {
          setHidden(true);
          void dismissTransfersAction();
        }}
        className="absolute top-2 right-2 grid size-11 place-items-center rounded-md text-ink-muted hover:bg-surface-sunken"
        aria-label="Hide this"
      >
        <X size={18} aria-hidden="true" />
      </button>
    </aside>
  );
}
