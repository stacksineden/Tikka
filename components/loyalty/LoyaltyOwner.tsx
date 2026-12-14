"use client";

import { Loader2, Pencil } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { setLoyaltyOnAction } from "@/app/app/loyalty-actions";
import { Sheet } from "@/components/today/Sheet";
import type { LoyaltyReward } from "@/lib/loyalty";
import type { CardLook } from "./LoyaltyCard";
import { LoyaltySetup, type PricedService } from "./LoyaltySetup";

/** On / Paused: paused keeps every card, and visits stop counting until it's back on. */
export function LoyaltyOnSwitch({ on, disabled }: { on: boolean; disabled?: boolean }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [value, setValue] = useState(on);
  const flip = () =>
    start(async () => {
      const next = !value;
      const r = await setLoyaltyOnAction(next);
      if (r.ok) {
        setValue(next);
        router.refresh();
      }
    });
  return (
    <button type="button" role="switch" aria-checked={value} disabled={disabled || pending} onClick={flip} className="inline-flex min-h-11 items-center gap-2 rounded-pill border border-line bg-surface px-3 text-sm font-semibold disabled:opacity-60">
      {pending ? <Loader2 size={16} className="animate-spin" aria-hidden="true" /> : <span className={`size-2.5 rounded-pill ${value ? "bg-success" : "bg-line-strong"}`} aria-hidden="true" />}
      {value ? "On" : "Paused"}
    </button>
  );
}

/** "Change the card": the setup screen in a sheet. */
export function LoyaltyChange(props: { look: CardLook; services: PricedService[]; initial: { size: number; half: LoyaltyReward | null; full: LoyaltyReward | null; friend?: LoyaltyReward | null; minNaira: number; countPast: boolean; on: boolean } }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className="btn btn-secondary min-h-12 w-full rounded-pill" onClick={() => setOpen(true)}>
        <Pencil size={16} aria-hidden="true" /> Change the card
      </button>
      {open && (
        <Sheet title="Change your loyalty card" onClose={() => setOpen(false)}>
          <LoyaltySetup {...props} onSaved={() => setOpen(false)} />
        </Sheet>
      )}
    </>
  );
}
