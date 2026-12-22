"use client";

// "How many people?" next to the agreed price (22 Dec 2026): four aso-ebi ladies at ₦20,000 each are
// one booking of ₦80,000 (lib/group.ts). Big − and + buttons, one decision.

import { Minus, Plus } from "lucide-react";
import { MAX_GROUP, groupSum } from "@/lib/group";

export function PeopleField({ people, onChange, eachKobo }: { people: number; onChange: (n: number) => void; eachKobo: number }) {
  const btn = "grid size-11 place-items-center rounded-pill border border-line-strong bg-surface-raised disabled:opacity-40";
  return (
    <div className="grid gap-1.5">
      <span className="text-label">How many people?</span>
      <div className="flex items-center gap-3">
        <button type="button" className={btn} aria-label="One fewer" disabled={people <= 1} onClick={() => onChange(Math.max(1, people - 1))}>
          <Minus size={18} aria-hidden="true" />
        </button>
        <b className="text-code min-w-8 text-center text-[20px]" aria-live="polite">
          {people}
        </b>
        <button type="button" className={btn} aria-label="One more" disabled={people >= MAX_GROUP} onClick={() => onChange(Math.min(MAX_GROUP, people + 1))}>
          <Plus size={18} aria-hidden="true" />
        </button>
      </div>
      <span className="text-caption text-ink-muted">
        {people > 1 ? `${groupSum(people, eachKobo)}, all on one booking.` : "Booking for a group, like friends getting ready together? Add them here."}
      </span>
    </div>
  );
}
