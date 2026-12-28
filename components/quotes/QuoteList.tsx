"use client";

// Quotes (lib/quotes.ts): the owner's list, the ones that need them first. One main button per
// quote (Send, Check payments, See booking), and the rest behind More: change, they paid me
// directly, cancel. Sending opens the owner's own WhatsApp with the message and the link ready.

import { YOUR_CIRCLE } from "@/lib/features";
import { CalendarDays, Check, ChevronDown, ChevronRight, Loader2, MessageCircle, Pencil, Plus, UsersRound, X } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { bookQuoteAction, cancelQuoteAction, closeQuoteRequestAction, markQuoteSentAction, reopenQuoteRequestAction } from "@/app/app/quote-actions";
import { Sheet } from "@/components/today/Sheet";
import { watParts } from "@/lib/bookings";
import { teamLine } from "@/lib/circle";
import { formatPhone } from "@/lib/clients";
import { naira } from "@/lib/format";
import { waLink } from "@/lib/leads";
import { requestLine, requestReplyMessage, type QuoteRequest } from "@/lib/quote-requests";
import { QUOTE_STATUS_TEXT, quoteMessage, quoteWhen, sortQuotes, type Quote } from "@/lib/quotes";

export function QuoteList({ quotes, requests = [], circle = 0, businessName, fresh }: { quotes: Quote[]; requests?: QuoteRequest[]; circle?: number; businessName: string; fresh?: string }) {
  const list = sortQuotes(quotes);
  const open = list.filter((q) => q.status === "waiting" || q.status === "paying");
  const booked = list.filter((q) => q.status === "booked");
  const rest = list.filter((q) => q.status === "ended" || q.status === "cancelled");
  const [showRest, setShowRest] = useState(false);
  const justSaved = fresh ? list.find((q) => q.id === fresh && q.status === "waiting") : undefined;

  return (
    <>
      <div className="grid gap-1">
        <h1 className="text-heading">Quotes</h1>
        <p className="text-body text-ink-muted">
          For jobs you price after talking, like a wedding. Send the price on WhatsApp, and they pay the deposit to hold the date.
        </p>
      </div>

      <Link href="/app/quotes/new" className="btn btn-primary btn-lg w-full">
        <Plus aria-hidden="true" /> Send a quote
      </Link>

      {(YOUR_CIRCLE || circle > 0) && (
        <Link href="/app/circle" className="flex min-h-14 items-center gap-3 rounded-card border border-line bg-surface-raised px-4 py-3">
          <UsersRound size={20} className="shrink-0 text-brand" aria-hidden="true" />
          <span className="min-w-0 flex-1">
            <b className="block">Your circle{circle > 0 && <span className="text-ink-muted"> · {circle}</span>}</b>
            <span className="text-caption block text-ink-muted">People you bring on jobs, like your gele artist or photographer.</span>
          </span>
          <ChevronRight size={20} className="shrink-0 text-ink-muted" aria-hidden="true" />
        </Link>
      )}

      {justSaved && <SendNow q={justSaved} businessName={businessName} />}

      {requests.length > 0 && (
        <section className="grid gap-2" aria-labelledby="qt-asked">
          <h2 id="qt-asked" className="text-[19px] font-bold">
            Asked for a quote <span className="text-ink-muted">· {requests.length}</span>
          </h2>
          <ul className="grid gap-2">
            {requests.map((r) => (
              <RequestRow key={r.id} r={r} businessName={businessName} />
            ))}
          </ul>
        </section>
      )}

      {open.length > 0 && (
        <section className="grid gap-2" aria-labelledby="qt-open">
          <h2 id="qt-open" className="text-[19px] font-bold">
            Waiting <span className="text-ink-muted">· {open.length}</span>
          </h2>
          <ul className="grid gap-2">
            {open.map((q) => (
              <Row key={q.id} q={q} businessName={businessName} fresh={q.id === justSaved?.id} />
            ))}
          </ul>
        </section>
      )}

      {booked.length > 0 && (
        <section className="grid gap-2" aria-labelledby="qt-booked">
          <h2 id="qt-booked" className="text-[19px] font-bold">
            Booked <span className="text-ink-muted">· {booked.length}</span>
          </h2>
          <ul className="grid gap-2">
            {booked.slice(0, 30).map((q) => (
              <Row key={q.id} q={q} businessName={businessName} />
            ))}
          </ul>
        </section>
      )}

      {!list.length && !requests.length && (
        <p className="text-body rounded-card border border-line bg-surface-raised px-4 py-5 text-ink-muted">
          No quotes yet. When a bride messages you about her wedding, tap Send a quote, add who&apos;s getting ready and your prices, and send it from your WhatsApp.
        </p>
      )}

      {rest.length > 0 && (
        <section className="grid gap-2">
          <button type="button" className="text-label inline-flex min-h-11 items-center gap-1 text-ink-muted" onClick={() => setShowRest((s) => !s)} aria-expanded={showRest}>
            <ChevronDown size={16} className={showRest ? "rotate-180" : ""} aria-hidden="true" /> Ended and cancelled · {rest.length}
          </button>
          {showRest && (
            <ul className="grid gap-2">
              {rest.slice(0, 30).map((q) => (
                <Row key={q.id} q={q} businessName={businessName} />
              ))}
            </ul>
          )}
        </section>
      )}
    </>
  );
}

/** A bride's request from the business page: Send a quote (filled in from it); the rest behind More. */
function RequestRow({ r, businessName }: { r: QuoteRequest; businessName: string }) {
  const [more, setMore] = useState(false);
  const [done, setDone] = useState(false);
  const [pending, start] = useTransition();
  const router = useRouter();
  const reply = waLink(r.phone, requestReplyMessage(businessName, r));
  const toggle = (close: boolean) =>
    start(async () => {
      const ok = close ? await closeQuoteRequestAction(r.id) : await reopenQuoteRequestAction(r.id);
      if (ok) setDone(close);
      if (!close) router.refresh();
    });

  if (done) {
    return (
      <li className="flex items-center justify-between gap-3 rounded-card border border-line bg-surface-raised px-4 py-3">
        <span className="text-body">Done. {r.firstName} is off the list.</span>
        <button type="button" className="text-label min-h-11 px-2 text-brand" disabled={pending} onClick={() => toggle(false)}>
          Undo
        </button>
      </li>
    );
  }
  return (
    <li className="grid gap-2 rounded-card border border-brand bg-surface-raised px-4 py-3">
      <div className="min-w-0">
        <b className="block text-[17px] [overflow-wrap:anywhere]">
          {r.firstName} · {r.service}
        </b>
        <span className="text-caption block text-ink-muted">{requestLine(r)}</span>
        {r.note && <span className="text-caption mt-0.5 block [overflow-wrap:anywhere]">&ldquo;{r.note}&rdquo;</span>}
      </div>
      <Link href={`/app/quotes/new?from=${encodeURIComponent(r.id)}`} className="btn btn-primary min-h-12 w-full rounded-pill">
        Send a quote
      </Link>
      <button type="button" className="text-label inline-flex min-h-11 items-center gap-1 justify-self-start text-ink-muted" onClick={() => setMore((m) => !m)} aria-expanded={more}>
        <ChevronDown size={16} className={more ? "rotate-180" : ""} aria-hidden="true" /> More
      </button>
      {more && (
        <div className="grid gap-2">
          <span className="text-caption text-ink-muted">{formatPhone(r.phone)}</span>
          {reply && (
            <a href={reply} target="_blank" rel="noopener" className="btn btn-secondary min-h-12 rounded-pill">
              <MessageCircle aria-hidden="true" /> Ask {r.firstName} something first
            </a>
          )}
          <button type="button" className="btn btn-ghost min-h-12 rounded-pill" disabled={pending} onClick={() => toggle(true)}>
            {pending ? <Loader2 className="animate-spin" aria-hidden="true" /> : <Check aria-hidden="true" />} Done, take it off the list
          </button>
        </div>
      )}
    </li>
  );
}

/** Right after saving: the one thing to do next. */
function SendNow({ q, businessName }: { q: Quote; businessName: string }) {
  const href = q.phone ? waLink(q.phone, quoteMessage(businessName, q)) : null;
  if (!href) return null;
  return (
    <div className="grid gap-3 rounded-card border border-brand bg-surface-raised px-4 py-4">
      <p className="text-body">
        <b>Saved.</b> Now send {q.firstName} the price: WhatsApp opens with the message and the link ready.
      </p>
      <a href={href} target="_blank" rel="noopener" onClick={() => markQuoteSentAction(q.id)} className="btn btn-primary btn-lg w-full">
        <MessageCircle aria-hidden="true" /> Send to {q.firstName} on WhatsApp
      </a>
    </div>
  );
}

function Row({ q, businessName, fresh = false }: { q: Quote; businessName: string; fresh?: boolean }) {
  const [more, setMore] = useState(false);
  const [paidSheet, setPaidSheet] = useState(false);
  const [pending, start] = useTransition();
  const [note, setNote] = useState("");
  const router = useRouter();
  const href = q.phone ? waLink(q.phone, quoteMessage(businessName, q)) : null;
  const day = watParts(q.startsAt).day;
  const canChange = q.status === "waiting" || q.status === "ended" || q.status === "cancelled";

  function cancel() {
    start(async () => {
      const r = await cancelQuoteAction(q.id);
      setNote(r.kind === "cancelled" ? `Cancelled. ${q.firstName}'s link now says the quote was cancelled.` : r.kind === "booked" ? "It's booked. Cancel the booking on Calendar." : "Couldn't cancel. Try again.");
      router.refresh();
    });
  }

  return (
    <li className="grid gap-2 rounded-card border border-line bg-surface-raised px-4 py-3">
      <div className="flex items-start gap-3">
        <div className="min-w-0 flex-1">
          <b className="block text-[17px] [overflow-wrap:anywhere]">
            {q.firstName} · {q.title}
          </b>
          <span className="text-caption block text-ink-muted">{quoteWhen(q)}</span>
          <span className="text-caption block">
            {naira(q.totalKobo / 100)}
            {q.depositKobo > 0 && ` · ${naira(q.depositKobo / 100)} deposit`}
            {q.parts.length > 0 && `, then ${q.parts.length === 1 ? "1 payment" : `${q.parts.length} payments`}`}
          </span>
          <span className={`text-caption mt-0.5 block font-semibold ${q.status === "booked" ? "text-success" : q.status === "paying" ? "text-brand" : "text-ink-muted"}`}>
            {q.status === "waiting" && !q.sentAt ? "Not sent yet" : q.status === "paying" && q.sentIt ? "Says they've sent it" : QUOTE_STATUS_TEXT[q.status]}
          </span>
        </div>
        {!fresh && <MainButton q={q} href={href} day={day} />}
      </div>
      {!!q.team?.length && (
        <Link href={`/app/quotes/${q.id}/team`} className="flex min-h-12 items-center gap-2 rounded-md bg-surface-sunken px-3 py-2">
          <UsersRound size={18} className="shrink-0 text-brand" aria-hidden="true" />
          <span className="text-body min-w-0 flex-1">
            <b>Your circle</b> <span className="text-ink-muted">· {teamLine(q)}</span>
          </span>
          <ChevronRight size={18} className="shrink-0 text-ink-muted" aria-hidden="true" />
        </Link>
      )}

      {q.status === "waiting" && q.taken && (
        <p role="status" className="text-caption rounded-md bg-gold-soft px-3 py-2">
          You already have a booking that day{q.wholeDay ? "" : " and time"}, so {q.firstName} can&apos;t book it. Change the day, or cancel this quote.
        </p>
      )}
      {q.status !== "booked" && q.status !== "paying" && (
        <button type="button" className="text-caption inline-flex min-h-11 items-center gap-1 text-left text-ink-muted" onClick={() => setMore((m) => !m)} aria-expanded={more}>
          <ChevronDown size={14} className={more ? "rotate-180" : ""} aria-hidden="true" /> {more ? "Less" : "More"}
        </button>
      )}
      {more && (
        <div className="grid gap-2">
          {q.phone && <p className="text-caption text-ink-muted">{formatPhone(q.phone)}</p>}
          <ul className="text-caption grid gap-0.5">
            {q.lines.map((l, i) => (
              <li key={i} className="flex justify-between gap-3">
                <span>{l.label}</span>
                <span className="shrink-0">{naira(l.kobo / 100)}</span>
              </li>
            ))}
            {q.team?.map((t) => (
              <li key={t.id} className="flex justify-between gap-3">
                <span>
                  {t.does}, {t.name}
                </span>
                <span className="shrink-0">{naira(t.kobo / 100)}</span>
              </li>
            ))}
          </ul>
          <div className="flex flex-wrap gap-2">
            {canChange && (
              <Link href={`/app/quotes/${q.id}`} className="btn btn-secondary min-h-11 rounded-pill px-4 text-sm">
                <Pencil size={16} aria-hidden="true" /> {q.status === "waiting" ? "Change" : "Send a new price"}
              </Link>
            )}
            {q.status === "waiting" && (
              <>
                <button type="button" className="btn btn-secondary min-h-11 rounded-pill px-4 text-sm" onClick={() => setPaidSheet(true)}>
                  <Check size={16} aria-hidden="true" /> They paid me directly
                </button>
                {q.sentAt && href && (
                  <a href={href} target="_blank" rel="noopener" onClick={() => markQuoteSentAction(q.id)} className="btn btn-secondary min-h-11 rounded-pill px-4 text-sm">
                    <MessageCircle size={16} aria-hidden="true" /> Send again
                  </a>
                )}
                <button type="button" className="btn btn-ghost min-h-11 rounded-pill px-4 text-sm text-danger" disabled={pending} onClick={cancel}>
                  {pending ? <Loader2 size={16} className="animate-spin" aria-hidden="true" /> : <X size={16} aria-hidden="true" />} Cancel quote
                </button>
              </>
            )}
          </div>
        </div>
      )}
      {note && (
        <p role="status" className="text-caption text-ink-muted">
          {note}
        </p>
      )}
      {paidSheet && <PaidSheet q={q} onClose={() => setPaidSheet(false)} />}
    </li>
  );
}

function MainButton({ q, href, day }: { q: Quote; href: string | null; day: string }) {
  const cls = "inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-pill px-4 text-sm font-semibold";
  if (q.status === "booked")
    return (
      <Link href={`/app/bookings#day-${day}`} className={`${cls} border border-line bg-surface text-ink`}>
        <CalendarDays size={16} aria-hidden="true" /> See booking
      </Link>
    );
  if (q.status === "paying")
    return q.sentIt ? (
      <Link href="/app/check-payments" className={`${cls} border border-brand bg-brand text-on-brand`}>
        Check payment
      </Link>
    ) : null;
  // A team is asked first: Your circle has the Send button once they've answered.
  if (q.status === "waiting" && !q.sentAt && href && !q.team?.length)
    return (
      <a href={href} target="_blank" rel="noopener" onClick={() => markQuoteSentAction(q.id)} className={`${cls} border border-brand bg-brand text-on-brand`}>
        <MessageCircle size={16} aria-hidden="true" /> Send
      </a>
    );
  return null;
}

/** "They paid me directly": what they paid (the deposit to start with), how, and when. */
function PaidSheet({ q, onClose }: { q: Quote; onClose: () => void }) {
  const router = useRouter();
  const [amount, setAmount] = useState(q.depositKobo ? String(q.depositKobo / 100) : "");
  const [method, setMethod] = useState<"transfer" | "cash" | "card">("transfer");
  const [today, setToday] = useState(true);
  const todayKey = watParts(new Date()).day;
  const [day, setDay] = useState(todayKey);
  const [error, setError] = useState("");
  const [pending, start] = useTransition();
  const kobo = Math.round((Number(amount.replace(/[^\d.]/g, "")) || 0) * 100);

  function save() {
    start(async () => {
      const paidAt = today ? undefined : new Date(`${day}T11:00:00Z`).toISOString();
      const r = await bookQuoteAction(q.id, { kobo, method, paidAt });
      if (r.kind === "booked" || r.kind === "already") {
        onClose();
        router.refresh();
        return;
      }
      setError(r.kind === "bad_amount" ? `Type an amount up to ${naira(q.totalKobo / 100)}.` : r.kind === "bad_date" ? "Pick a day in the last 6 months." : "Couldn't book it. Try again.");
    });
  }

  return (
    <Sheet title={`Book ${q.firstName} in`} onClose={onClose}>
      <p className="text-body text-ink-muted">
        {q.firstName} paid you outside Tikka. This books {quoteWhen(q)} at {naira(q.totalKobo / 100)} and keeps what they paid.
      </p>
      <label className="grid gap-1.5">
        <span className="text-label">How much did they pay?</span>
        <input className="input h-12" inputMode="numeric" value={amount} onChange={(e) => (setAmount(e.target.value), setError(""))} placeholder="₦0 if nothing yet" />
      </label>
      {kobo > 0 && (
        <>
          <fieldset className="grid gap-1.5">
            <legend className="text-label mb-1.5">How?</legend>
            <div className="grid grid-cols-3 gap-2">
              {(["transfer", "cash", "card"] as const).map((m) => (
                <button key={m} type="button" aria-pressed={method === m} onClick={() => setMethod(m)} className={`min-h-12 rounded-card border text-sm font-semibold ${method === m ? "border-brand bg-brand-soft text-brand" : "border-line bg-surface"}`}>
                  {m === "transfer" ? "Transfer" : m === "cash" ? "Cash" : "Card"}
                </button>
              ))}
            </div>
          </fieldset>
          <fieldset className="grid gap-1.5">
            <legend className="text-label mb-1.5">When?</legend>
            <div className="grid grid-cols-2 gap-2">
              <button type="button" aria-pressed={today} onClick={() => setToday(true)} className={`min-h-12 rounded-card border text-sm font-semibold ${today ? "border-brand bg-brand-soft text-brand" : "border-line bg-surface"}`}>
                Today
              </button>
              <button type="button" aria-pressed={!today} onClick={() => setToday(false)} className={`min-h-12 rounded-card border text-sm font-semibold ${!today ? "border-brand bg-brand-soft text-brand" : "border-line bg-surface"}`}>
                Another day
              </button>
            </div>
            {!today && <input type="date" aria-label="The day they paid" className="input h-12" value={day} max={todayKey} onChange={(e) => setDay(e.target.value)} />}
          </fieldset>
        </>
      )}
      <button type="button" className="btn btn-primary btn-lg w-full" disabled={pending} onClick={save}>
        {pending && <Loader2 className="animate-spin" aria-hidden="true" />} Book {q.firstName} in
      </button>
      {error && (
        <p role="alert" className="text-caption text-danger">
          {error}
        </p>
      )}
    </Sheet>
  );
}
