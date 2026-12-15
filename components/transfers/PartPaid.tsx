"use client";

import { HandCoins, Hourglass, MessageCircle } from "lucide-react";
import { useState, useTransition } from "react";
import { answerTransferAction, bookPartPaidAction, refundDoneAction } from "@/app/app/transfer-actions";
import { whatsappLink } from "@/lib/booking";
import { naira, shortDate } from "@/lib/format";
import { amountFromBox, partAskMessage, passUrl, refundMessage } from "@/lib/transfers";
import type { PartPaid } from "@/lib/transfers-db";

/** Part-paid bookings waiting for the rest, and money to send back, with their dates in words. */
export type PartRow = PartPaid & { when: string; untilLabel: string | null };

// Part-paid transfers on Check payments (15 Dec 2026): bookings where less than the deposit came in
// (the time waits for the rest, 24 hours at most), and money the owner should send back (a time
// that wasn't kept, or paid over the price). Tikka never refunds: the owner sends it and taps done.

export function PartPaidList({ rows, businessName }: { rows: PartRow[]; businessName: string }) {
  const [done, setDone] = useState<Record<string, string>>({});
  const waiting = rows.filter((r) => r.state === "waiting");
  const refunds = rows.filter((r) => r.state === "refund");
  const doneCard = (id: string) => (
    <p key={id} role="status" className="text-body rounded-card border border-line bg-success-soft px-4 py-3">
      {done[id]}
    </p>
  );
  const finish = (id: string) => (text: string) => setDone((d) => ({ ...d, [id]: text }));
  return (
    <>
      {waiting.length > 0 && (
        <section className="mt-3 grid gap-3" aria-labelledby="part-h">
          <div>
            <h2 id="part-h" className="text-title">
              Waiting for the rest
            </h2>
            <p className="text-body mt-1 text-ink-muted">Less than the deposit came in. Their time is kept until the time shown; their page asks them for the rest.</p>
          </div>
          {waiting.map((r) => (done[r.id] ? doneCard(r.id) : <WaitingCard key={r.id} row={r} businessName={businessName} onDone={finish(r.id)} />))}
        </section>
      )}
      {refunds.length > 0 && (
        <section className="mt-3 grid gap-3" aria-labelledby="back-h">
          <div>
            <h2 id="back-h" className="text-title">
              Send back
            </h2>
            <p className="text-body mt-1 text-ink-muted">Money that came to your account for a time you didn&apos;t keep, or over the price. Send it back from your bank app, then tap I&apos;ve sent it back.</p>
          </div>
          {refunds.map((r) => (done[r.id] ? doneCard(r.id) : <RefundCard key={r.id} row={r} businessName={businessName} onDone={finish(r.id)} />))}
        </section>
      )}
    </>
  );
}

function Parts({ row }: { row: PartRow }) {
  if (row.parts.length === 0) return null;
  return (
    <ul className="text-caption grid gap-0.5 text-ink-muted">
      {row.parts.map((p, i) => (
        <li key={i}>
          {naira(p.kobo / 100)} came in on {shortDate(p.at)}
        </li>
      ))}
    </ul>
  );
}

function WaitingCard({ row, businessName, onDone }: { row: PartRow; businessName: string; onDone: (text: string) => void }) {
  const [more, setMore] = useState(false);
  const [box, setBox] = useState("");
  const [error, setError] = useState("");
  const [pending, start] = useTransition();
  const left = Math.max(row.depositKobo - row.receivedKobo, 0);
  const ask = row.phone
    ? whatsappLink(row.phone, partAskMessage({ firstName: row.firstName, businessName, paidKobo: row.receivedKobo, depositKobo: row.depositKobo, passUrl: passUrl(row.token) }))
    : null;

  function anyway() {
    setError("");
    start(async () => {
      const r = await bookPartPaidAction(row.id);
      if (!r.ok) return setError(r.error);
      onDone(`Saved. ${row.firstName} is booked with ${naira(row.receivedKobo / 100)} paid. The rest is paid on the day.`);
    });
  }

  function cameIn(kobo: number) {
    setError("");
    start(async () => {
      const r = await answerTransferAction("booking", row.id, true, kobo);
      if (!r.ok) return setError(r.error);
      if (r.kind === "taken") return onDone(`Saved. Someone else took that time, so send ${row.firstName}'s money back (it's under Send back).`);
      if (r.kind === "part") return onDone(`Saved. ${naira((row.receivedKobo + kobo) / 100)} of ${naira(row.depositKobo / 100)} is in now. ${naira((r.leftKobo ?? 0) / 100)} still to come.`);
      onDone(`Saved. ${row.firstName} is booked: ${naira((row.receivedKobo + kobo) / 100)} paid by transfer.${r.backKobo ? ` They paid ${naira(r.backKobo / 100)} more than the price: send that back to them.` : ""}`);
    });
  }

  return (
    <section className="grid gap-3 rounded-card border border-line bg-surface-raised p-4" aria-label={`${row.firstName}: ${naira(row.receivedKobo / 100)} of ${naira(row.depositKobo / 100)}`}>
      <div className="flex items-start gap-3">
        <span className="grid size-10 shrink-0 place-items-center rounded-pill bg-gold-soft text-ink">
          <Hourglass size={20} aria-hidden="true" />
        </span>
        <div className="min-w-0 flex-1">
          <b className="block text-[17px]">
            {row.firstName}: {naira(row.receivedKobo / 100)} of {naira(row.depositKobo / 100)}
          </b>
          <span className="text-caption block text-ink-muted">
            {row.for ?? "Booking"} · {row.when}
          </span>
          <span className="text-caption block text-ink-muted">
            {naira(left / 100)} to come{row.untilLabel ? ` · time kept until ${row.untilLabel}` : ""}
            {row.missing ? " · you said the last one hadn't come in" : ""}
          </span>
          <Parts row={row} />
        </div>
      </div>

      {more ? (
        <div className="grid gap-2">
          <label className="grid gap-1">
            <span className="text-label">How much more does your bank app show?</span>
            <input className="input text-code h-12 text-[17px]" inputMode="numeric" value={box} onChange={(e) => setBox(e.target.value)} placeholder={`e.g. ${left / 100}`} />
          </label>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              className="btn min-h-12"
              disabled={pending}
              onClick={() => {
                const k = amountFromBox(box, row.depositKobo);
                if (k === null) return setError("Type the amount you got, like 6000.");
                cameIn(k);
              }}
            >
              Save
            </button>
            <button type="button" className="btn btn-secondary min-h-12" disabled={pending} onClick={() => (setMore(false), setError(""))}>
              Back
            </button>
          </div>
        </div>
      ) : (
        <div className="grid gap-2">
          {ask && (
            <a href={ask} target="_blank" rel="noopener noreferrer" className="btn min-h-12">
              <MessageCircle size={18} aria-hidden="true" /> Ask {row.firstName} for {naira(left / 100)}
            </a>
          )}
          <button type="button" className="btn btn-secondary min-h-12" disabled={pending} onClick={() => setMore(true)}>
            More came in
          </button>
          <button type="button" className="btn btn-secondary min-h-12" disabled={pending} onClick={anyway}>
            Book them anyway
          </button>
          <p className="text-caption text-ink-muted">Book them anyway keeps their time with {naira(row.receivedKobo / 100)} paid; they pay the rest on the day.</p>
        </div>
      )}
      {error && (
        <p role="alert" className="text-caption text-danger">
          {error}
        </p>
      )}
    </section>
  );
}

function RefundCard({ row, businessName, onDone }: { row: PartRow; businessName: string; onDone: (text: string) => void }) {
  const [error, setError] = useState("");
  const [pending, start] = useTransition();
  const amount = naira(row.refundKobo / 100);
  const msg = row.phone
    ? whatsappLink(row.phone, refundMessage({ firstName: row.firstName, businessName, kobo: row.refundKobo, overPrice: row.overPrice, what: row.for }))
    : null;

  function sentBack() {
    setError("");
    start(async () => {
      const r = await refundDoneAction(row.id);
      if (!r.ok) return setError(r.error);
      onDone(`Saved. You sent ${amount} back to ${row.firstName}.`);
    });
  }

  return (
    <section className="grid gap-3 rounded-card border border-line bg-surface-raised p-4" aria-label={`Send back ${amount} to ${row.firstName}`}>
      <div className="flex items-start gap-3">
        <span className="grid size-10 shrink-0 place-items-center rounded-pill bg-gold-soft text-ink">
          <HandCoins size={20} aria-hidden="true" />
        </span>
        <div className="min-w-0 flex-1">
          <b className="block text-[17px]">
            Send back {amount} to {row.firstName}
          </b>
          <span className="text-caption block text-ink-muted">
            {row.overPrice ? `They paid more than the price of ${row.for ?? "their booking"}` : `Their time wasn't kept: ${row.for ?? "booking"}, ${row.when}`}
          </span>
          <Parts row={row} />
        </div>
      </div>
      <div className="grid gap-2">
        {msg && (
          <a href={msg} target="_blank" rel="noopener noreferrer" className="btn btn-secondary min-h-12">
            <MessageCircle size={18} aria-hidden="true" /> Message {row.firstName}
          </a>
        )}
        <button type="button" className="btn min-h-12" disabled={pending} onClick={sentBack}>
          I&apos;ve sent it back
        </button>
      </div>
      {error && (
        <p role="alert" className="text-caption text-danger">
          {error}
        </p>
      )}
    </section>
  );
}
