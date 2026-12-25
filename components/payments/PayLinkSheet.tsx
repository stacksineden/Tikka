"use client";

import { FEE_SHEET_LINE } from "@/lib/fees";
import { PHONE_HINT } from "@/lib/phone";

// NEW DIRECTION: "Send a pay link" on Money and on a customer's page. From a customer it first asks
// what it's for, as Leads did for a Tikka: a balance they owe, a Tikka they haven't used, or something
// else. Then the amount and what it's for (filled in), then the link to send from the owner's own
// WhatsApp. Real businesses keep SendPayLink; this sheet only shows for businesses from the new setup.

import { useOneName, type KnownCustomer } from "@/components/clients/OneName";
import { Banknote, CalendarCheck, Check, ChevronRight, Copy, Gift, Loader2, PenLine, Receipt } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import { depositLinkAction } from "@/app/app/bookings-actions";
import { createPayLinkAction, takesTransfersAction } from "@/app/app/paylink-actions";
import { payLinkTodayAction } from "@/app/app/today-actions";
import { Sheet } from "@/components/today/Sheet";
import { ActionIcon } from "@/components/tikka/ActionIcon";
import { payReasonNote, phoneKey, type PayReason } from "@/lib/clients";
import { waLink } from "@/lib/ledger";
import { TRANSFER_REPLY_LABEL, transferReply } from "@/lib/transfer-reply";

const naira = (kobo: number) => "₦" + Math.round(kobo / 100).toLocaleString("en-NG");
const day = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "Africa/Lagos" });

const PROBLEM: Record<string, string> = {
  too_small: "The smallest payment link is ₦100.",
  bad_phone: "Type their WhatsApp number, like 0803 123 4567.",
  bad_note: "Say what it's for, e.g. \"Braids balance\".",
  no_account: "Add your bank account in Settings → Get paid first.",
  account_again: "Add your bank account again in Settings → Get paid.",
  account_check: "We're checking your new bank account. Try again once we have, usually the same day.",
  not_enabled: "Getting paid online isn't open for your business yet.",
  not_verified: "Getting paid online needs the Verified badge.",
  not_found: "That Tikka isn't there any more.",
  needs_id: "Add your ID in Settings → Get paid first.",
  has_deposit: "That booking already has a deposit.",
  settled: "That booking is already marked paid.",
  cancelled: "That booking is cancelled.",
};

export function PayLinkSheet({
  businessName,
  maxKobo,
  customer,
  customers,
  reasons = [{ kind: "other" }],
  label = "Send a payment link",
  className = "btn btn-lg rounded-pill",
}: {
  businessName: string;
  maxKobo: number;
  /** From a customer's page: who it goes to. */
  customer?: { name: string; phone?: string };
  /** From Money: every customer with a number, for "is saved as …" when a known number gets another name. */
  customers?: KnownCustomer[];
  reasons?: PayReason[];
  label?: string;
  className?: string;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState<PayReason | null>(null);
  const [amount, setAmount] = useState(0);
  const [note, setNote] = useState("");
  const [name, setName] = useState("");
  // Every customer has a WhatsApp number: a link from Money asks for it, a customer's page brings it.
  const [phone, setPhone] = useState("");
  const [url, setUrl] = useState<string | null>(null);
  const [error, setError] = useState("");
  // "Is this for Lois's 11:00 booking?": their booking today with money left (createPayLinkAction asks).
  const [forBooking, setForBooking] = useState<{ bookingId: string; name: string; service: string; time: string; leftKobo: number } | null>(null);
  const [pending, start] = useTransition();
  const oneName = useOneName(customer ? [] : customers, name, phone, setName);
  const first = (customer?.name ?? name).trim().split(/\s+/)[0] ?? "";
  const choose = reasons.length > 1;

  function pick(r: PayReason) {
    setReason(r);
    setAmount(r.kind === "balance" ? Math.round(r.kobo / 100) : 0);
    setNote(payReasonNote(r));
    setError("");
  }

  function openSheet() {
    setOpen(true);
    setUrl(null);
    setError("");
    setName("");
    setPhone("");
    setForBooking(null);
    if (choose) setReason(null);
    else pick(reasons[0] ?? { kind: "other" });
  }

  function create(notForBooking = false) {
    if (!reason) return;
    setError("");
    start(async () => {
      // A booking's deposit: made from the booking, so paying it marks the deposit on it.
      const r = reason.kind === "deposit" ? await depositLinkAction(reason.bookingId, amount) : await createPayLinkAction({
        naira: amount,
        note,
        name: customer?.name ?? name,
        phone: customer?.phone ?? phone,
        saleId: reason.kind === "balance" ? reason.saleId : undefined,
        claimId: reason.kind === "tikka" ? reason.claimId : undefined,
        notForBooking,
      });
      if (r.kind === "open_booking" && "booking" in r) {
        setForBooking(r.booking);
        return;
      }
      if (r.kind !== "created" || !("url" in r)) {
        setError(r.kind === "too_big" ? `For now, one payment can be up to ${naira(r.maxKobo ?? maxKobo)}.` : (PROBLEM[r.kind] ?? "That didn't work. Try again."));
        return;
      }
      setUrl(r.url);
      if ("note" in r && typeof r.note === "string" && r.note) setNote(r.note);
      router.refresh();
    });
  }

  /** Yes, it's for their booking: the link goes on it, like Take ₦X → Send payment link on Today. */
  function createForBooking() {
    if (!forBooking) return;
    setError("");
    start(async () => {
      const r = await payLinkTodayAction({
        booking: { bookingId: forBooking.bookingId, name: customer?.name ?? name, item: forBooking.service, totalNaira: Math.round(forBooking.leftKobo / 100), phone: customer?.phone ?? phoneKey(phone) ?? undefined },
        linkNaira: amount,
        note,
      });
      if (!r.ok) return setError(r.error);
      setForBooking(null);
      setUrl(r.url);
      router.refresh();
    });
  }

  const message = url ? payLinkMessage(first, amount * 100, businessName, note, url) : "";
  const title = url ? "Your payment link is ready" : first && customer ? `Payment link for ${first}` : "Send a payment link";

  return (
    <>
      <button type="button" className={className} onClick={openSheet}>
        <Banknote aria-hidden="true" /> {label}
      </button>
      {open && (
        <Sheet title={title} onClose={() => setOpen(false)}>
          {url ? (
            <PayLinkReady url={url} message={message} amountKobo={amount * 100} note={note} first={first} phone={customer?.phone ?? (phoneKey(phone) ?? undefined)} after={reason?.kind === "deposit" ? "When they pay, it shows as the deposit on their booking." : undefined} />
          ) : forBooking ? (
            <div className="grid gap-3">
              <p className="text-title">
                Is this for {forBooking.name}&apos;s {forBooking.time} booking?
              </p>
              <p className="text-body text-ink-muted">
                {forBooking.service} today · {naira(forBooking.leftKobo)} left to pay. If it is, the payment goes on that booking, so it isn&apos;t counted as a separate visit.
              </p>
              <button type="button" className="btn btn-lg rounded-pill" disabled={pending} onClick={createForBooking}>
                {pending ? <Loader2 className="animate-spin" aria-hidden="true" /> : <CalendarCheck aria-hidden="true" />} Yes, it&apos;s for that booking
              </button>
              <button type="button" className="btn btn-secondary btn-lg rounded-pill" disabled={pending} onClick={() => (setForBooking(null), create(true))}>
                No, it&apos;s for something else
              </button>
              {error && (
                <p role="alert" className="text-caption text-danger">
                  {error}
                </p>
              )}
            </div>
          ) : !reason ? (
            <div className="grid gap-2">
              <p className="text-body text-ink-muted">What&apos;s it for?</p>
              {reasons.map((r, i) => (
                <button key={i} type="button" onClick={() => pick(r)} className="flex min-h-16 items-center gap-3 rounded-md border border-line bg-surface-raised px-4 text-left">
                  {r.kind === "balance" ? <Receipt size={20} className="shrink-0 text-ink-muted" aria-hidden="true" /> : r.kind === "deposit" ? <CalendarCheck size={20} className="shrink-0 text-ink-muted" aria-hidden="true" /> : r.kind === "tikka" ? <Gift size={20} className="shrink-0 text-ink-muted" aria-hidden="true" /> : <PenLine size={20} className="shrink-0 text-ink-muted" aria-hidden="true" />}
                  <span className="min-w-0 flex-1">
                    <b className="block">{r.kind === "balance" ? `What they owe: ${naira(r.kobo)}` : r.kind === "deposit" ? `Deposit for their booking` : r.kind === "tikka" ? `Their Tikka: ${r.reward}` : "Something else"}</b>
                    <span className="text-caption text-ink-muted">
                      {r.kind === "balance" ? `${r.title} · ${day(r.at)}` : r.kind === "deposit" ? `${r.title} · ${day(r.at)} · shows as paid on the booking` : r.kind === "tikka" ? `Claimed ${day(r.at)} · they pay before they come` : "A custom job, a product, paying ahead"}
                    </span>
                  </span>
                  <ChevronRight size={18} className="shrink-0 text-ink-muted" aria-hidden="true" />
                </button>
              ))}
            </div>
          ) : (
            <form
              className="grid gap-3"
              onSubmit={(e) => {
                e.preventDefault();
                if (!oneName.waiting) create();
              }}
            >
              {choose && (
                <button type="button" className="text-label justify-self-start text-ink-muted underline underline-offset-4" onClick={() => setReason(null)}>
                  Change what it&apos;s for
                </button>
              )}
              <label className="grid gap-1">
                <span className="text-label">Amount</span>
                <span className="flex h-13 items-center rounded-md border border-line-strong bg-surface-raised pl-4 focus-within:outline-2 focus-within:outline-brand">
                  <span className="text-ink-muted">₦</span>
                  <input
                    className="text-code h-full min-w-0 flex-1 bg-transparent pr-3 pl-1 text-[20px] outline-none"
                    inputMode="numeric"
                    value={amount ? amount.toLocaleString("en-NG") : ""}
                    onChange={(e) => setAmount(Number(e.target.value.replace(/\D/g, "").slice(0, 9)) || 0)}
                    placeholder="16,000"
                    required
                  />
                </span>
                <span className="text-caption text-ink-muted">
                  {reason.kind === "balance" ? `They owe ${naira(reason.kobo)}. Ask for less to take part of it.` : `Up to ${naira(maxKobo)} for now.`} {FEE_SHEET_LINE}
                </span>
              </label>
              {reason.kind === "deposit" ? (
                <p className="text-caption text-ink-muted">When they pay, it shows as the deposit on their booking, and Today takes it off what&apos;s left to pay.</p>
              ) : (
                <label className="grid gap-1">
                  <span className="text-label">What it&apos;s for</span>
                  <input className="input" value={note} onChange={(e) => setNote(e.target.value.slice(0, 80))} placeholder="e.g. Braids balance" required />
                </label>
              )}
              {!customer && (
                <>
                  <label className="grid gap-1">
                    <span className="text-label">Their name</span>
                    <input className="input" value={name} onChange={(e) => setName(e.target.value.slice(0, 30))} autoComplete="off" required />
                  </label>
                  <label className="grid gap-1">
                    <span className="text-label">Their WhatsApp number</span>
                    <input className="input font-mono" value={phone} onChange={(e) => (setPhone(e.target.value), oneName.fillFrom(e.target.value))} inputMode="tel" placeholder="0803 123 4567" autoComplete="off" required />
                    {phone.trim() && !phoneKey(phone) && <span className="text-caption text-ink-muted">{PHONE_HINT}</span>}
                  </label>
                  {oneName.ui}
                </>
              )}
              <button type="submit" className="btn btn-lg rounded-pill" disabled={pending || !amount || note.trim().length < 2 || (!customer && (name.trim().length < 2 || !phoneKey(phone) || oneName.waiting))}>
                {pending ? <Loader2 className="animate-spin" aria-hidden="true" /> : null}
                {pending ? "Making the link…" : amount ? `Make a ${naira(amount * 100)} payment link` : "Make the link"}
              </button>
              {error && (
                <p role="alert" className="text-caption text-danger">
                  {error}
                </p>
              )}
            </form>
          )}
        </Sheet>
      )}
    </>
  );
}

/** The link is made: send it from the owner's own WhatsApp (to the customer's number when there is one) or copy it. */
export function PayLinkReady({ url, message, amountKobo, note, first, phone, after = "When they pay, it shows on Money and clears what they owe." }: { url: string; message: string; amountKobo: number; note: string; first: string; phone?: string; after?: string }) {
  const [copied, setCopied] = useState(false);
  const send = waLink(phone, message) ?? `https://wa.me/?text=${encodeURIComponent(message)}`;
  return (
    <div className="grid gap-3">
      <p className="text-body text-ink-muted">
        {naira(amountKobo)} · {note.trim()}
      </p>
      <a className="btn btn-lg rounded-pill" target="_blank" rel="noopener noreferrer" href={send}>
        <ActionIcon kind="whatsapp" />
        {phone && first ? `Send to ${first} on WhatsApp` : "Send on WhatsApp"}
      </a>
      <button
        type="button"
        className="btn btn-secondary btn-lg rounded-pill"
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(url);
            setCopied(true);
          } catch {}
        }}
      >
        {copied ? <Check aria-hidden="true" /> : <Copy aria-hidden="true" />}
        {copied ? "Copied" : "Copy link"}
      </button>
      <p className="text-caption break-all text-ink-muted">{url}</p>
      <p className="text-caption text-ink-muted">{after}</p>
      <TransferReply first={first} phone={phone} url={url} />
    </div>
  );
}

/** For a customer who asks to pay by transfer instead: the owner's reply, from their own WhatsApp. */
export function TransferReply({ first, phone, url }: { first: string; phone?: string; url: string }) {
  const transfers = useTakesTransfers();
  const message = transferReply(first, url);
  if (transfers !== false) return null;
  return (
    <a className="btn btn-ghost min-h-11" target="_blank" rel="noopener noreferrer" href={waLink(phone, message) ?? `https://wa.me/?text=${encodeURIComponent(message)}`}>
      {TRANSFER_REPLY_LABEL}
    </a>
  );
}

/**
 * null while asking, then whether this business is paid by transfer. The reply only makes sense when
 * the link goes through Paystack; with direct transfers the link already shows the account.
 */
export function useTakesTransfers(): boolean | null {
  const [on, setOn] = useState<boolean | null>(null);
  useEffect(() => {
    let live = true;
    takesTransfersAction()
      .then((v) => live && setOn(v))
      .catch(() => live && setOn(false));
    return () => {
      live = false;
    };
  }, []);
  return on;
}

/** The WhatsApp message that goes with a pay link. */
export const payLinkMessage = (first: string, amountKobo: number, businessName: string, note: string, url: string) =>
  `Hi${first ? ` ${first}` : ""}, here's the link to pay ${naira(amountKobo)} to ${businessName} for ${note.trim()}: ${url}`;
