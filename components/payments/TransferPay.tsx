"use client";

import { Check, Copy, Landmark, Loader2, ShieldCheck } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { timeLabel, whenLabel } from "@/lib/bookings";
import { naira } from "@/lib/format";
import { amountFromBox, type TransferAccount } from "@/lib/transfers";

// Paying the business directly (docs/DIRECT_TRANSFERS.md), on the booking pass and the payment-link
// page: the account the bank confirmed, the exact amount, the reference, then "I've sent it". The
// business checks its bank app and confirms; this page shows where it's at and checks again by itself.

const PROBLEM: Record<string, string> = {
  taken: "Someone else booked this time before your transfer was confirmed. Message the business: they'll sort out your money.",
  confirmed: "Already confirmed. You're booked.",
  slow_down: "You've tapped this a few times. The business has been told: give them a little time.",
  not_found: "We couldn't find this payment.",
  bad_amount: "Type the amount you sent, like 5000.",
};

const dayKey = (d: string | Date) => new Date(d).toLocaleDateString("en-CA", { timeZone: "Africa/Lagos" });

export function TransferPay({
  kind,
  token,
  kobo,
  reference,
  businessName,
  account,
  holdUntil,
  sentAt,
  answer,
  cardToo = false,
  idChecked = false,
  summary,
  saidKobo = null,
  receivedKobo = 0,
  missing = false,
  lapsed = false,
}: {
  kind: "booking" | "link";
  token: string;
  kobo: number;
  reference: string;
  businessName: string;
  account: TransferAccount | null;
  /** The time is kept until then (bookings). */
  holdUntil?: string | null;
  sentAt: string | null;
  answer: "received" | "not_received" | "part" | null;
  cardToo?: boolean;
  idChecked?: boolean;
  /** What they're paying for, so a screenshot of this page says it all (15 Dec 2026). */
  summary?: PaySummary;
  /** What they said they sent (null: the amount asked). */
  saidKobo?: number | null;
  /** Part-paid bookings: what the business confirmed so far; `kobo` is then what's still to send. */
  receivedKobo?: number;
  /** The business said the last top-up hadn't come in. */
  missing?: boolean;
  /** The part-paid wait ran out: the time wasn't kept, the business has their money. */
  lapsed?: boolean;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [copied, setCopied] = useState<"number" | "amount" | null>(null);
  const [card, setCard] = useState(false);
  const [email, setEmail] = useState("");
  const [other, setOther] = useState(false);
  const [box, setBox] = useState("");
  const amount = naira(kobo / 100);
  const part = answer === "part" || receivedKobo > 0;
  const waiting = !!sentAt && answer === null;
  // Copied the number or amount: they're probably paying in their bank app (15 Dec 2026). The first
  // copy is recorded so the owner is asked to check if "I've sent it" never comes, and when they come
  // back to this page we ask them straight away.
  const [paying, setPaying] = useState(false);
  const [ask, setAsk] = useState(false);
  const told = useRef(false);

  // While the business is checking, look again every 20 seconds so "Confirmed" shows by itself.
  useEffect(() => {
    if (!waiting) return;
    const t = setInterval(() => router.refresh(), 20_000);
    return () => clearInterval(t);
  }, [waiting, router]);

  // Back from the bank app: ask "Did you send it?", and look again in case the business already confirmed.
  useEffect(() => {
    if (!paying || waiting) return;
    const back = () => {
      if (document.visibilityState !== "visible") return;
      setAsk(true);
      router.refresh();
    };
    document.addEventListener("visibilitychange", back);
    // The business can confirm from their bank without the tap: show it when they do.
    const t = setInterval(() => router.refresh(), 30_000);
    return () => {
      document.removeEventListener("visibilitychange", back);
      clearInterval(t);
    };
  }, [paying, waiting, router]);

  function copy(what: "number" | "amount", text: string) {
    setPaying(true);
    if (!told.current && token !== "0") {
      told.current = true;
      fetch("/api/transfer/copied", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ kind, token }), keepalive: true }).catch(() => undefined);
    }
    navigator.clipboard?.writeText(text).then(
      () => {
        setCopied(what);
        setTimeout(() => setCopied(null), 1800);
      },
      () => undefined,
    );
  }

  async function sent(said: number | null = null) {
    setBusy(true);
    setError("");
    try {
      const res = await fetch(kind === "booking" ? "/api/book-v2/sent" : "/api/pay/sent", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ token, kobo: said }),
      });
      const data = (await res.json()) as { ok: boolean; reason?: string };
      if (!data.ok) setError(PROBLEM[data.reason ?? ""] ?? "That didn't go through. Try again.");
      else setOther(false);
      router.refresh();
    } catch {
      setError("Couldn't reach Tikka. Check your connection and try again.");
    }
    setBusy(false);
  }

  async function payByCard() {
    setBusy(true);
    setError("");
    try {
      const res = await fetch("/api/book-v2/card", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ token, email }) });
      const data = (await res.json()) as { ok: boolean; url?: string; reason?: string };
      if (data.ok && data.url) return window.location.assign(data.url);
      setError(data.reason === "bad_email" ? "Type your email, for the card receipt." : "Paying by card didn't open. Try again, or pay by transfer.");
    } catch {
      setError("Couldn't reach Tikka. Check your connection.");
    }
    setBusy(false);
  }

  // "4:30pm", or "Tue 15 Dec, 4:30pm" when it's not today (a time kept 7 days after "I've sent it").
  const until = holdUntil ? (dayKey(holdUntil) === dayKey(new Date()) ? timeLabel(holdUntil) : whenLabel(holdUntil)) : null;

  const summaryBlock = summary ? <Summary s={summary} receivedKobo={receivedKobo} /> : null;

  // The part-paid wait ran out: nothing to pay into, the business has their money (Tikka never refunds).
  if (lapsed) {
    return (
      <section className="grid gap-3 rounded-card border border-line bg-surface-raised p-4" aria-live="polite">
        {summaryBlock}
        <p className="text-body rounded-md bg-gold-soft px-4 py-3">
          <b>Your time wasn&apos;t kept.</b> {businessName} got {naira(receivedKobo / 100)} from you, less than the deposit, and the rest didn&apos;t come in time. Message {businessName} about your money or to book again.
        </p>
      </section>
    );
  }

  if (waiting) {
    return (
      <section className="grid gap-3 rounded-card border border-line bg-surface-raised p-4" aria-live="polite">
        {summaryBlock}
        <p className="text-title flex items-center gap-2 text-[17px]">
          <Loader2 size={20} className="animate-spin text-ink-muted" aria-hidden="true" />
          Waiting for {businessName} to confirm
        </p>
        <p className="text-body text-ink-muted">
          You said you sent {naira((saidKobo ?? kobo) / 100)}. {businessName} checks their bank app and confirms here. {kind === "booking" ? "Your time stays kept until they do." : ""} You can close this page: the link shows it when it&apos;s done.
        </p>
      </section>
    );
  }

  return (
    <section className="grid gap-3 rounded-card border border-line bg-surface-raised p-4">
      {summaryBlock}
      {ask && account && (
        <div role="status" className="grid gap-2.5 rounded-md border-2 border-ink bg-gold-soft px-4 py-3">
          <p className="text-body">
            <b>
              Did you send {amount} to {businessName}?
            </b>{" "}
            Tap I&apos;ve sent it so they know to check. If you haven&apos;t sent it yet, the details are below.
          </p>
          <button type="button" disabled={busy} className="biz-btn min-h-[52px] w-full bg-ink text-surface-raised" onClick={() => sent()}>
            {busy ? "One moment…" : part ? "I've sent the rest" : "I've sent it"}
          </button>
        </div>
      )}
      {part ? (
        <div role="status" className="text-body grid gap-1 rounded-md bg-gold-soft px-4 py-3">
          <p>
            <b>
              {naira(receivedKobo / 100)} received{summary ? ` of ${naira(summary.depositKobo / 100)}` : ""}.
            </b>{" "}
            Send {amount} more{until ? ` by ${until}` : ""} to keep your time.
          </p>
          {missing && <p>{businessName} hasn&apos;t seen your last transfer yet. Check in your bank app that it went through, then tap I&apos;ve sent the rest again.</p>}
        </div>
      ) : answer === "not_received" ? (
        <p role="status" className="text-body rounded-md bg-gold-soft px-4 py-3">
          <b>{businessName} hasn&apos;t seen your transfer yet.</b> Check in your bank app that it went through, then tap I&apos;ve sent it again.
          {until ? ` Your time is kept until ${until}.` : ""}
        </p>
      ) : (
        <p className="text-body">
          {kind === "booking" ? (
            <>
              Send <b>{amount}</b> to {businessName} to book your time.{until ? ` We keep it for you until ${until}.` : ""}
            </>
          ) : (
            <>
              Send <b>{amount}</b> to {businessName} by bank transfer.
            </>
          )}
        </p>
      )}

      {account ? (
        <dl className="grid gap-2.5 rounded-md bg-surface-sunken px-4 py-3">
          <div>
            <dt className="text-caption text-ink-muted">Bank</dt>
            <dd className="text-body flex items-center gap-2 font-semibold">
              <Landmark size={16} className="text-ink-muted" aria-hidden="true" />
              {account.bankName}
            </dd>
          </div>
          <div>
            <dt className="text-caption text-ink-muted">Account number</dt>
            <dd className="flex items-center justify-between gap-2">
              <span className="text-code text-[22px] tracking-[0.06em]">{account.accountNumber}</span>
              <button type="button" className="btn btn-secondary min-h-11 rounded-pill px-3" onClick={() => copy("number", account.accountNumber)}>
                {copied === "number" ? <Check size={16} aria-hidden="true" /> : <Copy size={16} aria-hidden="true" />}
                {copied === "number" ? "Copied" : "Copy"}
              </button>
            </dd>
          </div>
          <div>
            <dt className="text-caption text-ink-muted">Account name</dt>
            <dd className="text-body font-semibold">{account.accountName}</dd>
          </div>
          <div>
            <dt className="text-caption text-ink-muted">Amount, exactly</dt>
            <dd className="flex items-center justify-between gap-2">
              <span className="text-code text-[20px]">{amount}</span>
              <button type="button" className="btn btn-secondary min-h-11 rounded-pill px-3" onClick={() => copy("amount", String(kobo / 100))}>
                {copied === "amount" ? <Check size={16} aria-hidden="true" /> : <Copy size={16} aria-hidden="true" />}
                {copied === "amount" ? "Copied" : "Copy"}
              </button>
            </dd>
          </div>
          <div>
            <dt className="text-caption text-ink-muted">In the description, write</dt>
            <dd className="text-code text-[17px]">{reference}</dd>
          </div>
        </dl>
      ) : (
        <p className="text-body rounded-md bg-surface-sunken px-4 py-3">Your time isn&apos;t held any more. If you already sent it, tap I&apos;ve sent it and {businessName} will check.</p>
      )}

      {idChecked && account && (
        <p className="text-caption flex items-start gap-2 text-ink-muted">
          <ShieldCheck size={16} className="mt-0.5 shrink-0" aria-hidden="true" />
          <span>Tikka checked {businessName}&apos;s ID, and the bank confirmed this account name.</span>
        </p>
      )}

      <button
        type="button"
        disabled={busy}
        className={`biz-btn min-h-[52px] w-full bg-ink text-surface-raised ${paying ? "sticky bottom-3 z-10 shadow-lg" : ""}`}
        onClick={() => sent()}
      >
        {busy ? "One moment…" : part ? `I've sent the ${amount}` : `I've sent ${amount}`}
      </button>
      {other ? (
        <div className="grid gap-2 rounded-md border border-line px-3 py-3">
          <label className="grid gap-1">
            <span className="text-label">How much did you send?</span>
            <input className="input text-code h-12 text-[17px]" inputMode="numeric" value={box} onChange={(e) => setBox(e.target.value)} placeholder="e.g. 5000" />
          </label>
          <p className="text-caption text-ink-muted">
            {kind === "booking" ? `Your time is kept once ${businessName} gets the whole deposit. If it's less, you can send the rest after.` : `${businessName} checks what came in.`}
          </p>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              disabled={busy}
              className="btn min-h-12"
              onClick={() => {
                const k = amountFromBox(box, kobo);
                if (k === null) return setError("Type the amount you sent, like 5000.");
                sent(k);
              }}
            >
              Tell {businessName}
            </button>
            <button type="button" className="btn btn-secondary min-h-12" onClick={() => (setOther(false), setError(""))}>
              Back
            </button>
          </div>
        </div>
      ) : (
        <button type="button" className="text-label min-h-11 justify-self-start text-ink-muted underline underline-offset-4" onClick={() => setOther(true)}>
          I sent a different amount
        </button>
      )}
      <p className="text-caption text-ink-muted">Tap this once the transfer has gone from your bank, so {businessName} knows to check. Don&apos;t send a screenshot: they check their bank.</p>

      {cardToo && !card && (
        <button type="button" className="text-label min-h-11 justify-self-start text-ink-muted underline underline-offset-4" onClick={() => setCard(true)}>
          Pay by card instead
        </button>
      )}
      {cardToo && card && (
        <div className="grid gap-2 rounded-md border border-line px-3 py-3">
          <label className="grid gap-1">
            <span className="text-label">Email, for your card receipt</span>
            <input className="input" type="email" inputMode="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" />
          </label>
          <button type="button" disabled={busy} className="btn min-h-12" onClick={payByCard}>
            Pay by card
          </button>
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

/** What they're paying for: the service and what was picked, when, and the money. */
export interface PaySummary {
  what: string;
  /** "5 pictures · Extra retouching" */
  detail?: string;
  /** "Tue 17 Dec, 2:00pm" */
  when?: string;
  /** The full price, when the business set one. */
  totalKobo?: number | null;
  /** The deposit (or the payment link's amount). */
  depositKobo: number;
  /** What's left to pay at the appointment after the deposit, when it's known. */
  leftAfterKobo?: number | null;
  /** The pass code or link reference. */
  reference: string;
}

function Summary({ s, receivedKobo }: { s: PaySummary; receivedKobo: number }) {
  const row = (label: string, value: string, strong = false) => (
    <div className="flex items-baseline justify-between gap-3">
      <dt className="text-caption text-ink-muted">{label}</dt>
      <dd className={`text-body text-right ${strong ? "font-semibold" : ""}`}>{value}</dd>
    </div>
  );
  return (
    <div className="grid gap-1.5 rounded-md border border-line px-4 py-3" aria-label="What you're paying for">
      <p className="text-label text-ink-muted">What you&apos;re paying for</p>
      <p className="text-body font-semibold">
        {s.what}
        {s.detail ? <span className="block font-normal text-ink-muted">{s.detail}</span> : null}
      </p>
      <dl className="grid gap-1">
        {s.when && row("When", s.when)}
        {s.totalKobo ? row("Total", naira(s.totalKobo / 100)) : null}
        {row(s.leftAfterKobo === undefined ? "Amount" : "Deposit now", naira(s.depositKobo / 100), true)}
        {receivedKobo > 0 && row("Received so far", naira(receivedKobo / 100))}
        {s.leftAfterKobo ? row("Left to pay at your appointment", naira(s.leftAfterKobo / 100)) : null}
        {row("Ref", s.reference)}
      </dl>
    </div>
  );
}
