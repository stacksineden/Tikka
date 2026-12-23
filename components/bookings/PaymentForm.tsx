"use client";

// "Add a payment" on a booking paid in parts (lib/quote-parts.ts): the plan with what's paid, then
// the money the customer paid outside the link, filled in with the next payment. Ones added by hand
// can be taken back; ones paid through a link can't.

import { useState } from "react";
import type { DepositMethodIn } from "@/app/app/bookings-actions";
import { Chip, NairaInput } from "@/components/today/Sheet";
import { dayLabel, type Booking } from "@/lib/bookings";
import { naira } from "@/lib/format";
import { nextStep, planSteps, todayWat } from "@/lib/quote-parts";
import { PlanSteps } from "./PlanSteps";

const HOW = { cash: "cash", transfer: "transfer", card: "card", pay_link: "payment link" } as const;

export function PaymentForm({
  b,
  pending,
  error,
  onAdd,
  onRemove,
}: {
  b: Booking;
  pending: boolean;
  error: string;
  onAdd: (naira: number, method: DepositMethodIn, paidOn: string) => void;
  onRemove: (paymentId: string) => void;
}) {
  const [today] = useState(() => todayWat(new Date()));
  const steps = planSteps(b, today);
  const left = Math.max(0, (b.priceKobo ?? 0) - (b.depositPaidKobo ?? 0));
  const [amount, setAmount] = useState(Math.round((nextStep(steps)?.leftKobo ?? left) / 100));
  const [method, setMethod] = useState<DepositMethodIn>("transfer");
  const [day, setDay] = useState(today);
  const [other, setOther] = useState(false);
  const [removing, setRemoving] = useState<string | null>(null);
  const over = amount * 100 > left;
  return (
    <div className="mt-3 grid gap-4">
      <PlanSteps steps={steps} />
      {left > 0 && (
        <div className="grid gap-2.5 rounded-md bg-surface-sunken p-3">
          <NairaInput id="bk-part" value={amount} onChange={setAmount} label="How much did they pay?" />
          {over && <p className="text-caption text-danger">Only {naira(left / 100)} is left to pay.</p>}
          <div className="flex flex-wrap gap-2" role="group" aria-label="How they paid">
            {(["transfer", "cash", "card"] as const).map((m) => (
              <Chip key={m} on={method === m} onClick={() => setMethod(m)}>
                {m === "transfer" ? "Transfer" : m === "cash" ? "Cash" : "Card"}
              </Chip>
            ))}
          </div>
          <div className="flex flex-wrap gap-2" role="group" aria-label="When they paid">
            <Chip on={!other} onClick={() => (setOther(false), setDay(today))}>
              Today
            </Chip>
            <Chip on={other} onClick={() => setOther(true)}>
              Another day
            </Chip>
          </div>
          {other && <input type="date" className="input h-12" aria-label="The day they paid" value={day} max={today} onChange={(e) => e.target.value && setDay(e.target.value)} />}
          <button type="button" className="btn min-h-12" disabled={pending || amount <= 0 || over} onClick={() => onAdd(amount, method, day)}>
            {pending ? "Saving…" : `Save ${amount > 0 ? naira(amount) : ""} payment`}
          </button>
        </div>
      )}
      {!!b.laterPayments?.length && (
        <div className="grid gap-1">
          <span className="text-label">Payments after the deposit</span>
          <ul className="grid divide-y divide-line">
            {b.laterPayments.map((p) => (
              <li key={p.id} className="flex min-h-12 items-center justify-between gap-3 py-1">
                <span className="text-body">
                  {naira(p.kobo / 100)} <span className="text-ink-muted">· {HOW[p.method]}, {dayLabel(p.at)}</span>
                </span>
                {p.method !== "pay_link" &&
                  (removing === p.id ? (
                    <button type="button" className="btn btn-ghost min-h-11 text-danger" disabled={pending} onClick={() => onRemove(p.id)}>
                      Yes, remove it
                    </button>
                  ) : (
                    <button type="button" className="btn btn-ghost min-h-11 text-ink-muted" aria-label={`Remove the ${naira(p.kobo / 100)} payment`} onClick={() => setRemoving(p.id)}>
                      Remove
                    </button>
                  ))}
              </li>
            ))}
          </ul>
        </div>
      )}
      <p role="alert" className="text-caption min-h-5 text-danger">
        {error}
      </p>
    </div>
  );
}
