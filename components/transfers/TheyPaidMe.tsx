"use client";

import { Landmark } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { answerTransferAction } from "@/app/app/transfer-actions";
import { naira } from "@/lib/format";
import { amountFromBox } from "@/lib/transfers";

// "They paid me" on a transfer the customer never marked as sent (15 Dec 2026): on Money's payment
// links and "Didn't finish paying". One tap opens the check (bank app balance, never an SMS or a
// screenshot), the next confirms it, the same as Got it on Check payments.

export function TheyPaidMe({ kind, id, firstName, kobo }: { kind: "booking" | "link"; id: string; firstName: string; kobo: number }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [other, setOther] = useState(false);
  const [box, setBox] = useState("");
  const [error, setError] = useState("");
  const [done, setDone] = useState("");
  const [pending, start] = useTransition();
  const amount = naira(kobo / 100);

  function confirm(paid: number | null) {
    setError("");
    start(async () => {
      const r = await answerTransferAction(kind, id, true, paid);
      if (!r.ok) return setError(r.error);
      const got = paid === null ? amount : naira(paid / 100);
      setDone(
        r.kind === "already"
          ? `Already confirmed for ${firstName}.`
          : r.kind === "part"
            ? `Saved. ${got} came in, ${naira((r.leftKobo ?? 0) / 100)} short of the deposit. Their time is kept for the rest: see Check payments to ask for it or book them anyway.`
            : r.kind === "taken"
              ? `Saved. Someone else took that time, so send ${firstName}'s money back (it's on Check payments).`
              : kind === "booking"
                ? `Saved. ${firstName} is booked: ${got} paid by transfer.${r.backKobo ? ` They paid ${naira(r.backKobo / 100)} more than the price: send that back to them.` : ""}`
                : `Saved. ${firstName} paid ${got} by transfer.${r.short && r.leftKobo ? ` ${naira(r.leftKobo / 100)} is still owed: it's on People who owe you.` : ""}`,
      );
      router.refresh();
    });
  }

  if (done)
    return (
      <p role="status" className="text-body rounded-md bg-success-soft px-3 py-2.5">
        {done}
      </p>
    );

  if (!open)
    return (
      <button type="button" className="btn btn-secondary min-h-11 justify-self-start rounded-pill px-4" onClick={() => setOpen(true)}>
        <Landmark size={16} aria-hidden="true" /> They paid me
      </button>
    );

  return (
    <div className="grid gap-2.5 rounded-md border border-line bg-surface-sunken p-3">
      <p className="text-body">
        <b>Check your bank app balance, not an SMS or a screenshot.</b> Did {amount} come in from {firstName}?
      </p>
      {other ? (
        <>
          <label className="grid gap-1">
            <span className="text-label">How much came in?</span>
            <input className="input text-code h-12 text-[17px]" inputMode="numeric" value={box} onChange={(e) => setBox(e.target.value)} placeholder="e.g. 6000" />
          </label>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              className="btn min-h-12"
              disabled={pending}
              onClick={() => {
                const k = amountFromBox(box, kobo);
                if (k === null) return setError("Type the amount you got, like 6000.");
                confirm(k);
              }}
            >
              {pending ? "Saving…" : "Save"}
            </button>
            <button type="button" className="btn btn-secondary min-h-12" disabled={pending} onClick={() => (setOther(false), setError(""))}>
              Back
            </button>
          </div>
        </>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-2">
            <button type="button" className="btn min-h-12" disabled={pending} onClick={() => confirm(null)}>
              {pending ? "Saving…" : "Yes, it's in"}
            </button>
            <button type="button" className="btn btn-secondary min-h-12" disabled={pending} onClick={() => (setOpen(false), setError(""))}>
              Not yet
            </button>
          </div>
          <button type="button" className="text-label min-h-11 justify-self-start text-ink-muted underline underline-offset-4" onClick={() => setOther(true)}>
            A different amount came in
          </button>
        </>
      )}
      {error && (
        <p role="alert" className="text-caption text-danger">
          {error}
        </p>
      )}
    </div>
  );
}
