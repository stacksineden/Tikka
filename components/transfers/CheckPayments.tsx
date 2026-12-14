"use client";

import { CalendarPlus, Landmark, MessageCircle } from "lucide-react";
import Link from "next/link";
import { useState, useTransition } from "react";
import { answerTransferAction } from "@/app/app/transfer-actions";
import { whatsappLink } from "@/lib/booking";
import { naira } from "@/lib/format";
import { amountFromBox, sentAgo } from "@/lib/transfers";
import type { UnsentTransfer, WaitingTransfer } from "@/lib/transfers-db";

// Check these payments (docs/DIRECT_TRANSFERS.md): customers who say they sent a transfer, oldest
// first. The owner looks at their bank app's balance, then Got it (booked, or the link paid) or Not
// received (the time stays 2 more hours and the customer sees it). One decision per card.

/** next: after Got it on a payment link, Add a booking for them on the suggested day. */
type Row = WaitingTransfer & { when?: string; next?: string };
/** Not marked as sent (15 Dec 2026): the owner can still confirm it from the bank. */
type Unsent = UnsentTransfer & { when?: string; next?: string };
type Done = { text: string; next?: { href: string; label: string } };

export function CheckPayments({ rows, unsent = [], businessName }: { rows: Row[]; unsent?: Unsent[]; businessName: string }) {
  const [done, setDone] = useState<Record<string, Done>>({});
  const left = rows.filter((r) => !done[r.id]);
  const doneCard = (id: string) => (
    <p key={id} role="status" className="text-body rounded-card border border-line bg-success-soft px-4 py-3">
      {done[id].text}
      {done[id].next && (
        <Link href={done[id].next!.href} className="text-label mt-2 flex min-h-11 items-center gap-1.5 text-brand">
          <CalendarPlus size={18} aria-hidden="true" /> {done[id].next!.label}
        </Link>
      )}
    </p>
  );
  return (
    <div className="grid gap-3">
      <p className="text-body rounded-md bg-gold-soft px-4 py-3">
        <b>Check your bank app balance, not an SMS or a screenshot.</b> Fake alerts look real. Only tap Got it when the money is in your account.
      </p>
      {left.length === 0 && <p className="text-body rounded-card border border-dashed border-line-strong bg-surface-raised p-4">Nobody says they sent one right now.</p>}
      {rows.map((r) =>
        done[r.id] ? doneCard(r.id) : <PaymentCard key={r.id} row={r} businessName={businessName} onDone={(text, next) => setDone((d) => ({ ...d, [r.id]: { text, next } }))} />,
      )}
      {unsent.length > 0 && (
        <section className="mt-3 grid gap-3" aria-labelledby="unsent-h">
          <div>
            <h2 id="unsent-h" className="text-title">
              Not marked as sent
            </h2>
            <p className="text-body mt-1 text-ink-muted">
              These customers haven&apos;t tapped &ldquo;I&apos;ve sent it&rdquo;. Some pay and forget to. If the money is in your bank app, tap They paid me.
            </p>
          </div>
          {unsent.map((r) =>
            done[r.id] ? (
              doneCard(r.id)
            ) : (
              <PaymentCard
                key={r.id}
                row={{ ...r, sentAt: r.createdAt }}
                unsent={r}
                businessName={businessName}
                onDone={(text, next) => setDone((d) => ({ ...d, [r.id]: { text, next } }))}
              />
            ),
          )}
        </section>
      )}
    </div>
  );
}

/** "copied your account number 12 min ago" · "you said Not received" · "link sent 2 hours ago". */
function unsentLine(u: Unsent): string {
  if (u.notReceived) return "you said it hadn't come in yet";
  if (u.copiedAt) return `copied your account number ${sentAgo(u.copiedAt)}`;
  if (u.kind === "booking") return u.expired ? `booked ${sentAgo(u.createdAt)}, time not held now` : `booked ${sentAgo(u.createdAt)}`;
  return `link sent ${sentAgo(u.createdAt)}`;
}

function PaymentCard({ row, unsent, businessName, onDone }: { row: Row; unsent?: Unsent; businessName: string; onDone: (text: string, next?: { href: string; label: string }) => void }) {
  const [other, setOther] = useState(false);
  const [box, setBox] = useState("");
  const [error, setError] = useState("");
  const [pending, start] = useTransition();
  const amount = naira(row.kobo / 100);

  function answer(received: boolean, kobo: number | null = null) {
    setError("");
    start(async () => {
      const r = await answerTransferAction(row.kind, row.id, received, kobo);
      if (!r.ok) return setError(r.error);
      if (r.kind === "already") return onDone(`Already answered for ${row.firstName}.`);
      if (!received) return onDone(`Saved. ${row.firstName} sees that it hasn't arrived. Their time is kept 2 more hours.`);
      const got = kobo === null ? amount : naira(kobo / 100);
      onDone(
        row.kind === "booking"
          ? `Saved. ${row.firstName} is booked: ${got} paid by transfer.${r.short ? " It's less than the deposit, so the rest is to pay on the day." : ""}`
          : `Saved. ${row.firstName} paid ${got} by transfer.`,
        row.kind === "link" && row.next ? { href: row.next, label: `Book ${row.firstName}'s next visit` } : undefined,
      );
    });
  }

  const message = `Hi ${row.firstName}, it's ${businessName}. About your transfer of ${amount} (${row.ref}): `;

  return (
    <section className="grid gap-3 rounded-card border border-line bg-surface-raised p-4" aria-label={`${amount} from ${row.firstName}`}>
      <div className="flex items-start gap-3">
        <span className="grid size-10 shrink-0 place-items-center rounded-pill bg-brand-soft text-brand">
          <Landmark size={20} aria-hidden="true" />
        </span>
        <div className="min-w-0 flex-1">
          <b className="block text-[17px]">
            {amount} from {row.firstName}
            {unsent ? "?" : ""}
          </b>
          <span className="text-caption block text-ink-muted">
            {row.for ?? "Payment"}
            {row.when ? ` · ${row.when}` : ""} · {unsent ? unsentLine(unsent) : `sent ${sentAgo(row.sentAt)}`}
          </span>
          <span className="text-caption block text-ink-muted">Ref {row.ref}</span>
        </div>
      </div>

      {other ? (
        <div className="grid gap-2">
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
                const k = amountFromBox(box, row.kobo);
                if (k === null) return setError("Type the amount you got, like 6000.");
                answer(true, k);
              }}
            >
              Save
            </button>
            <button type="button" className="btn btn-secondary min-h-12" disabled={pending} onClick={() => (setOther(false), setError(""))}>
              Back
            </button>
          </div>
        </div>
      ) : (
        <>
          {unsent ? (
            <button type="button" className="btn min-h-12" disabled={pending} onClick={() => answer(true)}>
              They paid me
            </button>
          ) : (
            <div className="grid grid-cols-2 gap-2">
              <button type="button" className="btn min-h-12" disabled={pending} onClick={() => answer(true)}>
                Got it
              </button>
              <button type="button" className="btn btn-secondary min-h-12" disabled={pending} onClick={() => answer(false)}>
                Not received
              </button>
            </div>
          )}
          <div className="flex flex-wrap items-center gap-x-4">
            <button type="button" className="text-label min-h-11 text-ink-muted underline underline-offset-4" onClick={() => setOther(true)}>
              A different amount came in
            </button>
            {row.phone && (
              <a href={whatsappLink(row.phone, message)} target="_blank" rel="noopener noreferrer" className="text-label flex min-h-11 items-center gap-1.5 text-brand">
                <MessageCircle size={16} aria-hidden="true" /> Message {row.firstName}
              </a>
            )}
          </div>
        </>
      )}
      {error && (
        <p role="alert" className="text-caption text-danger">
          {error}
        </p>
      )}
    </section>
  );
}
