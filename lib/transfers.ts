// Paying the business directly by bank transfer (docs/DIRECT_TRANSFERS.md). Pure wording and rules,
// shared by the pass, the payment-link page, the owner's "Check these payments" and the alerts.
// Pinned by lib/transfers.test.ts.

import { naira } from "./format";

/** What a customer is shown to pay into. */
export interface TransferAccount {
  bankName: string;
  accountNumber: string;
  accountName: string;
}

/** Where the owner confirms transfers (the alert's tap, Today's card). */
export const CHECK_PAYMENTS_URL = "/app/check-payments";

/** Account numbers stay 10 plain digits: that is how banks and customers read them. */
export function accountDigits(n: string): string {
  return n.replace(/\D/g, "").slice(0, 10);
}

/** "₦10,000 from Ada?" · "Ada says they sent ₦10,000 for Full glam. Check your bank app, then tap Got it." */
export function transferAlertText(a: { businessName: string; firstName: string; kobo: number; what: string | null; reminder?: boolean }): { title: string; body: string } {
  const who = a.firstName.trim() || "A customer";
  const amount = naira(a.kobo / 100);
  const what = a.what?.trim() ? ` for ${a.what.trim()}` : "";
  return a.reminder
    ? { title: `Still to check: ${amount} from ${who}`, body: `${who} is waiting to hear if you got ${amount}${what}. Check your bank app, then tap Got it or Not received.` }
    : { title: `${amount} from ${who}? · ${a.businessName}`, body: `${who} says they sent ${amount}${what}. Check your bank app, then tap Got it.` };
}

/** How long ago they said they sent it: "just now", "12 min ago", "3 hours ago", "yesterday". */
export function sentAgo(sentAt: string, now: Date = new Date()): string {
  const mins = Math.max(0, Math.round((now.getTime() - new Date(sentAt).getTime()) / 60_000));
  if (mins < 2) return "just now";
  if (mins < 60) return `${mins} min ago`;
  const hours = Math.round(mins / 60);
  if (hours < 24) return `${hours} hour${hours === 1 ? "" : "s"} ago`;
  const days = Math.round(hours / 24);
  return days === 1 ? "yesterday" : `${days} days ago`;
}

/** "Got ₦6,000 instead of ₦10,000": what they really sent, in naira from the owner's box. Null when it isn't a sum. */
export function amountFromBox(text: string, maxKobo: number): number | null {
  const n = Number(String(text).replace(/[₦,\s]/g, ""));
  if (!Number.isFinite(n) || n < 1) return null;
  const kobo = Math.round(n * 100);
  return kobo > maxKobo * 10 ? null : kobo;
}
