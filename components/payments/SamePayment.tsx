"use client";

// "Is this the same money?" (24 Dec 2026): the owner is typing money a customer paid, and that customer
// has already paid by a payment link that isn't on any booking yet. Without
// this the same money goes in twice. Yes puts the link's payment on the booking, so it's counted once; No saves what was typed.

import { Loader2 } from "lucide-react";
import { useState, useTransition } from "react";
import { payLinkDepositAction } from "@/app/app/bookings-actions";

export type PaidLink = { id: string; kobo: number; note: string; paidAt: string };

const naira = (kobo: number) => "₦" + Math.round(kobo / 100).toLocaleString("en-NG");
const day = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "Africa/Lagos" });

export function SamePayment({
  bookingId,
  first,
  link,
  typedKobo,
  full = false,
  pending = false,
  onSame,
  onAnother,
}: {
  bookingId: string;
  first: string;
  link: PaidLink;
  /** What the owner typed. */
  typedKobo: number;
  /** They said that's everything: nothing stays owed once it's the same money. */
  full?: boolean;
  pending?: boolean;
  onSame: (message: string) => void;
  onAnother: () => void;
}) {
  const [busy, start] = useTransition();
  const [error, setError] = useState("");
  const same = () =>
    start(async () => {
      setError("");
      const r = await payLinkDepositAction(bookingId, link.id, full && typedKobo <= link.kobo).catch(() => ({ kind: "error" }));
      if (r.kind !== "saved") return setError("That didn't work. Try again.");
      onSame(`Saved. ${first}'s ${naira(link.kobo)} payment link is on this booking, counted once.`);
    });
  return (
    <div role="group" aria-label="Is this the same money" className="grid gap-3">
      <div className="grid gap-1 rounded-md bg-gold-soft px-4 py-3">
        <b className="text-[17px]">
          {first} already paid you {naira(link.kobo)} by payment link
        </b>
        <span className="text-body text-ink-muted">
          On {day(link.paidAt)}
          {link.note ? `, for “${link.note}”` : ""}. Is the {naira(typedKobo)} you typed the same money?
        </span>
      </div>
      <button type="button" className="btn btn-lg w-full rounded-pill" disabled={busy || pending} onClick={same}>
        {busy && <Loader2 className="animate-spin" aria-hidden="true" />} Yes, it&apos;s the same money
      </button>
      <button type="button" className="btn btn-secondary btn-lg w-full rounded-pill" disabled={busy || pending} onClick={onAnother}>
        No, {first} paid me another {naira(typedKobo)}
      </button>
      {error && (
        <p role="alert" className="text-caption text-danger">
          {error}
        </p>
      )}
    </div>
  );
}
