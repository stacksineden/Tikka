"use client";

import { CalendarPlus, Landmark, MessageCircle } from "lucide-react";
import Link from "next/link";
import { useState, useTransition } from "react";
import { answerTransferAction } from "@/app/app/transfer-actions";
import { whatsappLink } from "@/lib/booking";
import { naira } from "@/lib/format";
import { amountFromBox, partAskMessage, passUrl, sentAgo, untilWords } from "@/lib/transfers";
import type { UnsentTransfer, WaitingTransfer } from "@/lib/transfers-db";
import { PartPaidList, type PartRow } from "./PartPaid";

// Check these payments (docs/DIRECT_TRANSFERS.md): customers who say they sent a transfer, oldest
// first. The owner looks at their bank app's balance, then Got it (booked, or the link paid) or Not
// received (the time stays 2 more hours and the customer sees it). One decision per card.

/** next: after Got it on a payment link, Add a booking for them on the suggested day. */
type Row = WaitingTransfer & { when?: string; next?: string };
/** Not marked as sent (15 Dec 2026): the owner can still confirm it from the bank. */
type Unsent = UnsentTransfer & { when?: string; next?: string };
type Done = { text: string; next?: { href: string; label: string } };

export function CheckPayments({ rows, unsent = [], parts = [], businessName }: { rows: Row[]; unsent?: Unsent[]; parts?: PartRow[]; businessName: string }) {
  const [done, setDone] = useState<Record<string, Done>>({});
  const left = rows.filter((r) => !done[r.id]);
  const doneCard = (id: string) => (
    <p key={id} role="status" className="text-body rounded-card border border-line bg-success-soft px-4 py-3">
      {done[id].text}
      {done[id].next &&
        (done[id].next!.href.startsWith("http") ? (
          <a href={done[id].next!.href} target="_blank" rel="noopener noreferrer" className="text-label mt-2 flex min-h-11 items-center gap-1.5 text-brand">
            <MessageCircle size={18} aria-hidden="true" /> {done[id].next!.label}
          </a>
        ) : (
          <Link href={done[id].next!.href} className="text-label mt-2 flex min-h-11 items-center gap-1.5 text-brand">
            <CalendarPlus size={18} aria-hidden="true" /> {done[id].next!.label}
          </Link>
        ))}
    </p>
  );
  return (
    <div className="grid gap-3">
      <p className="text-body rounded-md bg-gold-soft px-4 py-3">
        <b>Check your bank app balance, not an SMS or a screenshot.</b> Fake alerts look real. Only say it came in when the money is in your account.
      </p>
      {left.length === 0 && <p className="text-body rounded-card border border-dashed border-line-strong bg-surface-raised p-4">Nobody says they sent one right now.</p>}
      {rows.map((r) =>
        done[r.id] ? doneCard(r.id) : <PaymentCard key={r.id} row={r} businessName={businessName} onDone={(text, next) => setDone((d) => ({ ...d, [r.id]: { text, next } }))} />,
      )}
      {parts.length > 0 && <PartPaidList rows={parts} businessName={businessName} />}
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
                row={{ ...r, sentAt: r.createdAt, saidKobo: null, receivedKobo: 0, depositKobo: r.kobo }}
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

/** "copied your account number 12 min ago" · "you said nothing came in" · "link sent 2 hours ago". */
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
  // What the customer says they sent, when it isn't the amount asked.
  const said = row.saidKobo != null && row.saidKobo !== row.kobo ? row.saidKobo : null;
  const shown = said ?? row.kobo;

  function answer(received: boolean, kobo: number | null = null) {
    setError("");
    start(async () => {
      const r = await answerTransferAction(row.kind, row.id, received, kobo);
      if (!r.ok) return setError(r.error);
      if (r.kind === "already") return onDone(`Already answered for ${row.firstName}.`);
      if (!received) return onDone(row.receivedKobo > 0 ? `Saved. ${row.firstName} sees that their last transfer hasn't arrived.` : `Saved. ${row.firstName} sees that it hasn't arrived. Their time is kept 2 more hours.`);
      const got = naira((kobo ?? row.kobo) / 100);
      if (r.kind === "taken") return onDone(`Saved. Someone else took that time, so ${row.firstName} is under Send back below.`);
      if (r.kind === "part") {
        const leftK = r.leftKobo ?? 0;
        const msg = row.phone && row.token ? whatsappLink(row.phone, partAskMessage({ firstName: row.firstName, businessName, paidKobo: (row.receivedKobo ?? 0) + (kobo ?? row.kobo), depositKobo: row.depositKobo, passUrl: passUrl(row.token) })) : undefined;
        return onDone(
          `Saved. ${got} came in, ${naira(leftK / 100)} short of the deposit. ${row.firstName}'s time is kept${r.until ? ` until ${untilWords(r.until)}` : ""} for the rest, and their page asks for it.`,
          msg ? { href: msg, label: `Ask ${row.firstName} for the other ${naira(leftK / 100)}` } : undefined,
        );
      }
      const back = r.backKobo ? ` They paid ${naira(r.backKobo / 100)} more than the price: send that back to them.` : "";
      onDone(
        row.kind === "booking"
          ? `Saved. ${row.firstName} is booked: ${naira(((row.receivedKobo ?? 0) + (kobo ?? row.kobo)) / 100)} paid by transfer.${back}`
          : `Saved. ${row.firstName} paid ${got} by transfer.${r.short && r.leftKobo ? ` ${naira(r.leftKobo / 100)} is still owed: it's on People who owe you.` : ""}`,
        row.kind === "link" && row.next ? { href: row.next, label: `Book ${row.firstName}'s next visit` } : undefined,
      );
    });
  }

  const message = `Hi ${row.firstName}, it's ${businessName}. About your transfer of ${naira(shown / 100)} (${row.ref}): `;

  return (
    <section className="grid gap-3 rounded-card border border-line bg-surface-raised p-4" aria-label={`${naira(shown / 100)} from ${row.firstName}`}>
      <div className="flex items-start gap-3">
        <span className="grid size-10 shrink-0 place-items-center rounded-pill bg-brand-soft text-brand">
          <Landmark size={20} aria-hidden="true" />
        </span>
        <div className="min-w-0 flex-1">
          <b className="block text-[17px]">
            {naira(shown / 100)} from {row.firstName}
            {unsent ? "?" : ""}
          </b>
          <span className="text-caption block text-ink-muted">
            {row.for ?? "Payment"}
            {row.when ? ` · ${row.when}` : ""} · {unsent ? unsentLine(unsent) : `sent ${sentAgo(row.sentAt)}`}
          </span>
          <span className="text-caption block text-ink-muted">Ref {row.ref}</span>
        </div>
      </div>
      {(said !== null || (row.receivedKobo ?? 0) > 0) && (
        <p className="text-body rounded-md bg-surface-sunken px-3 py-2">
          {(row.receivedKobo ?? 0) > 0
            ? `${naira(row.receivedKobo / 100)} of the ${naira(row.depositKobo / 100)} deposit came in before. ${amount} is still to come.`
            : `You asked for ${amount}.`}
          {said !== null ? ` ${row.firstName} says they sent ${naira(said / 100)}.` : ""}
        </p>
      )}

      {other ? (
        <div className="grid gap-2">
          <label className="grid gap-1">
            <span className="text-label">How much does your bank app show from {row.firstName}?</span>
            <input className="input text-code h-12 text-[17px]" inputMode="numeric" value={box} onChange={(e) => setBox(e.target.value)} placeholder="e.g. 5000" />
          </label>
          {row.kind === "booking" && <p className="text-caption text-ink-muted">Less than the deposit keeps their time on hold for the rest. You can still book them anyway.</p>}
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
        <div className="grid gap-2">
          <button type="button" className="btn min-h-12" disabled={pending} onClick={() => answer(true, shown)}>
            {unsent ? `They paid me ${naira(shown / 100)}` : `${naira(shown / 100)} came in`}
          </button>
          <button type="button" className="btn btn-secondary min-h-12" disabled={pending} onClick={() => setOther(true)}>
            A different amount came in
          </button>
          {!unsent && (
            <button type="button" className="btn btn-secondary min-h-12" disabled={pending} onClick={() => answer(false)}>
              Nothing came in
            </button>
          )}
          {row.phone && (
            <a href={whatsappLink(row.phone, message)} target="_blank" rel="noopener noreferrer" className="text-label flex min-h-11 items-center gap-1.5 text-brand">
              <MessageCircle size={16} aria-hidden="true" /> Message {row.firstName}
            </a>
          )}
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
