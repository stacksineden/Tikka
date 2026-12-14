// Today's "Take deposits" card (14 Dec 2026): an owner can skip the deposit and the ID in setup (no
// ID to hand, or not ready), and nothing brought them back to it. Until deposits actually work, one
// card at the top of Today says the one thing they need next and opens the screen that does it.
// Pure rules; TodayPage reads the state (dbPayoutState(), the booking settings' deposit).

import type { KycStatus } from "./kyc";

export type TakeDeposits =
  | { kind: "id"; deposit: string | null }
  | { kind: "checking"; deposit: string | null }
  | { kind: "again"; note: string | null }
  | { kind: "bank"; deposit: string | null }
  | { kind: "turn_on" };

export function takeDeposits(a: {
  kyc: { status: KycStatus; note?: string } | null;
  /** A bank account customers can pay into (a Paystack account of the site's mode, or a checked transfer account). */
  hasBank: boolean;
  /** The deposit they picked ("30%", "₦5,000"), or null for no deposit. */
  deposit: string | null;
}): TakeDeposits | null {
  if (!a.kyc) return { kind: "id", deposit: a.deposit };
  if (a.kyc.status === "submitted") return { kind: "checking", deposit: a.deposit };
  if (a.kyc.status === "again") return { kind: "again", note: a.kyc.note?.trim() || null };
  if (!a.hasBank) return { kind: "bank", deposit: a.deposit };
  return a.deposit ? null : { kind: "turn_on" };
}

/** Where tapping the card goes: Get paid (ID and bank) or the deposit in Booking settings. */
export const TAKE_DEPOSITS_HREF = { getPaid: "/app/settings/get-paid", deposit: "/app/bookings?edit=1" } as const;

/** The card's words, plain, one thing at a time. */
export function takeDepositsText(c: TakeDeposits): { title: string; body: string; action: string | null; href: string | null } {
  switch (c.kind) {
    case "id":
      return {
        title: "Take deposits",
        body: c.deposit
          ? `Add your ID (2 minutes). Your ${c.deposit} deposit starts once we check it.`
          : "Customers pay a small deposit when they book, so they turn up. Add your ID to start (2 minutes).",
        action: "Add my ID",
        href: TAKE_DEPOSITS_HREF.getPaid,
      };
    case "checking":
      return {
        title: "We're checking your ID",
        body: `Usually the same day. We'll tell you on WhatsApp${c.deposit ? `, and your ${c.deposit} deposit starts by itself` : ""}.`,
        action: null,
        href: null,
      };
    case "again":
      return {
        title: "Your ID needs another look",
        body: c.note ? `${c.note} Send it again to take deposits.` : "Send it again to take deposits.",
        action: "Send it again",
        href: TAKE_DEPOSITS_HREF.getPaid,
      };
    case "bank":
      return {
        title: "Add your bank account",
        body: c.deposit ? `Your ID is approved. Your ${c.deposit} deposit starts the moment it's in.` : "Your ID is approved. Then customers can pay a deposit when they book.",
        action: "Add my bank",
        href: TAKE_DEPOSITS_HREF.getPaid,
      };
    case "turn_on":
      return {
        title: "Turn on deposits",
        body: "You're approved. Customers can pay a deposit when they book, so they turn up.",
        action: "Turn on",
        href: TAKE_DEPOSITS_HREF.deposit,
      };
  }
}
