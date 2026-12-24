"use client";

// "They already paid" (10 Dec 2026): a booking they came to on an earlier day, never marked paid
// (often one the owner added without a price). The owner says what they paid for it, how and when;
// it's recorded as paid in full on that day (bookingDepositAction with full), so Money counts it then,
// nothing stays owed and the loyalty card can stamp it. Add to bill is for something extra they owe.

import { Loader2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { bookingDepositAction } from "@/app/app/bookings-actions";
import { SamePayment, type PaidLink } from "@/components/payments/SamePayment";
import { Chip, NairaInput, Sheet } from "@/components/today/Sheet";
import { watParts } from "@/lib/bookings";

const MESSAGES: Record<string, string> = {
  bad_amount: "Type what they paid.",
  bad_date: "Pick a day in the last 6 months, not in the future.",
  paid_online: "Part of this was paid online. Take the rest on Today, under People who owe you.",
  settled: "This visit is already paid. Open it on Today to change it.",
  cancelled: "This booking was cancelled.",
  not_found: "That visit isn't there any more.",
};

const METHODS = [
  ["cash", "Cash"],
  ["transfer", "Transfer"],
  ["card", "Card"],
] as const;

const longDay = (day: string) => new Date(`${day}T12:00:00+01:00`).toLocaleDateString("en-GB", { day: "numeric", month: "long", timeZone: "Africa/Lagos" });

export function AlreadyPaidSheet({ bookingId, first, title, at, onClose, onDone }: { bookingId: string; first: string; title: string; /** When the visit was. */ at: string; onClose: () => void; onDone: (message: string) => void }) {
  const router = useRouter();
  const today = watParts(new Date()).day;
  const visitDay = watParts(at).day;
  const [amount, setAmount] = useState(0);
  const [method, setMethod] = useState<"cash" | "transfer" | "card" | null>(null);
  const [sameDay, setSameDay] = useState(true);
  const [day, setDay] = useState(visitDay);
  const [error, setError] = useState("");
  const [link, setLink] = useState<PaidLink | null>(null);
  const [pending, start] = useTransition();
  const paidOn = sameDay ? visitDay : day;
  const ok = amount > 0 && !!method && /^\d{4}-\d{2}-\d{2}$/.test(paidOn) && paidOn <= today;

  function save(another = false) {
    start(async () => {
      const r: { kind: string; link?: PaidLink } = await bookingDepositAction(bookingId, amount, method!, paidOn, true, another).catch(() => ({ kind: "error" }));
      if (r.kind === "same_money" && r.link) return setLink(r.link);
      setLink(null);
      if (r.kind !== "saved") return setError(MESSAGES[r.kind] ?? "Couldn't save. Try again.");
      router.refresh();
      onDone(`Saved. ${first} paid ₦${amount.toLocaleString("en-NG")} for ${title} on ${longDay(paidOn)}. Nothing left to pay.`);
    });
  }

  if (link)
    return (
      <Sheet title="Is this the same money?" onClose={onClose}>
        <SamePayment bookingId={bookingId} first={first} link={link} typedKobo={amount * 100} full pending={pending} onSame={(m) => (router.refresh(), onDone(m))} onAnother={() => save(true)} />
      </Sheet>
    );

  return (
    <Sheet title={`What did ${first} pay?`} onClose={onClose}>
      <p className="text-body text-ink-muted">
        For {title} on {longDay(visitDay)}. Everything they paid for it, deposit included. It shows in Money on the day they paid.
      </p>
      <div className="grid gap-1.5">
        <label htmlFor="ap-amount" className="text-label">
          How much?
        </label>
        <NairaInput id="ap-amount" value={amount} onChange={(n) => (setAmount(n), setError(""))} label="What they paid" />
      </div>
      <div className="grid gap-1.5">
        <span className="text-label">How did they pay?</span>
        <div className="flex flex-wrap gap-2">
          {METHODS.map(([m, label]) => (
            <Chip key={m} on={method === m} onClick={() => (setMethod(m), setError(""))}>
              {label}
            </Chip>
          ))}
        </div>
      </div>
      <div className="grid gap-1.5">
        <span className="text-label">When did they pay?</span>
        <div className="flex flex-wrap gap-2">
          <Chip on={sameDay} onClick={() => (setSameDay(true), setError(""))}>
            On the day ({longDay(visitDay)})
          </Chip>
          <Chip on={!sameDay} onClick={() => (setSameDay(false), setError(""))}>
            Another day
          </Chip>
        </div>
        {!sameDay && <input type="date" aria-label="The day they paid" className="input h-12" value={day} min={visitDay} max={today} onChange={(e) => (setDay(e.target.value), setError(""))} />}
      </div>
      <button type="button" className="btn btn-lg w-full rounded-pill" disabled={!ok || pending} onClick={() => save()}>
        {pending && <Loader2 className="animate-spin" aria-hidden="true" />}
        Save: paid in full
      </button>
      {error && (
        <p role="alert" className="text-caption text-danger">
          {error}
        </p>
      )}
    </Sheet>
  );
}
