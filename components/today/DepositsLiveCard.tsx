"use client";

// Today, the first time the owner opens it after deposits went live (their ID approved and their bank
// account in, with the deposit they picked in setup): one card, until they tap "Got it".

import { CircleCheck, Loader2 } from "lucide-react";
import { useState, useTransition } from "react";
import { seenDepositLiveAction } from "@/app/app/today-actions";

export function DepositsLiveCard({ deposit }: { deposit: string }) {
  const [gone, setGone] = useState(false);
  const [pending, start] = useTransition();
  if (gone) return null;
  return (
    <section role="status" className="flex flex-wrap items-center gap-3 rounded-card border-2 border-success bg-success-soft px-4 py-3.5">
      <CircleCheck size={24} className="shrink-0 text-success" aria-hidden="true" />
      <p className="min-w-0 flex-1 text-body">
        <b className="block text-[17px]">You&apos;re approved. Deposits are on.</b>
        Customers now pay {deposit} when they book. It goes straight to your bank. Your page now shows <b>ID checked by Tikka</b>.
      </p>
      <button
        type="button"
        className="btn btn-secondary min-h-11 shrink-0 rounded-pill px-4"
        disabled={pending}
        onClick={() =>
          start(async () => {
            await seenDepositLiveAction();
            setGone(true);
          })
        }
      >
        {pending && <Loader2 className="animate-spin" aria-hidden="true" />} Got it
      </button>
    </section>
  );
}
