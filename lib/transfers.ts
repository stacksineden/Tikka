// Paying the business directly by bank transfer (docs/DIRECT_TRANSFERS.md). Pure wording and rules,
// shared by the pass, the payment-link page, the owner's "Check these payments" and the alerts.
// Pinned by lib/transfers.test.ts.

import { FEE_HEADLINE, FEE_HOW, TIKKA_FEE_LINE } from "./fees";
import { timeLabel, whenLabel } from "./bookings";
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

/** "₦10,000 from Ada?" · "Ada says they sent ₦10,000 for Full glam. Check your bank app, then say if it came in." */
export function transferAlertText(a: { businessName: string; firstName: string; kobo: number; what: string | null; reminder?: boolean }): { title: string; body: string } {
  const who = a.firstName.trim() || "A customer";
  const amount = naira(a.kobo / 100);
  const what = a.what?.trim() ? ` for ${a.what.trim()}` : "";
  return a.reminder
    ? { title: `Still to check: ${amount} from ${who}`, body: `${who} is waiting to hear if you got ${amount}${what}. Check your bank app, then say if it came in.` }
    : { title: `${amount} from ${who}? · ${a.businessName}`, body: `${who} says they sent ${amount}${what}. Check your bank app, then say if it came in.` };
}

/** They copied the account number but never tapped "I've sent it": "Did ₦20,000 come in from Bisi?" */
export function transferNudgeText(a: { firstName: string; kobo: number }): { title: string; body: string } {
  const who = a.firstName.trim() || "A customer";
  const amount = naira(a.kobo / 100);
  return {
    title: `Did ${amount} come in from ${who}?`,
    body: `${who} copied your account number over 10 minutes ago but hasn't said they sent it. Check your bank app. If it's there, tap They paid me.`,
  };
}

/** Transfers worth a look now: copied at least 10 minutes ago, so they probably paid. */
export function probablyPaid<T extends { copiedAt: string | null; notReceived?: boolean }>(rows: T[], now: Date = new Date()): T[] {
  return rows.filter((r) => r.copiedAt && !r.notReceived && now.getTime() - new Date(r.copiedAt).getTime() >= 10 * 60_000);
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

/**
 * How Tikka describes getting paid, on the public pages and the dashboard: Paystack's words while
 * direct transfers are off, transfer words once Tikka admin switches them on (dbTransfersPublic()).
 */
export interface PayWords {
  /** For businesses hero: the chip under the subheading, and the third tick. */
  heroChip: string;
  heroTick: string;
  /** The pricing banner. */
  bannerTitle: string;
  /** The hero demo and the deposit picture: under "₦4,500 to your bank". */
  arrives: string;
  /** For businesses → No-show protection. */
  depositBody: string;
  depositLead: string;
  depositSmall: string;
  /** FAQ: "How do I get paid?" */
  faqHow: string;
  /** FAQ: "Do I pay anything when customers pay me online?" */
  faqFee: string;
  /** Pricing: the line under the two cards, and the cost sentence in "What does it cost?" */
  pricingLine: string;
  costLine: string;
  /** The dashboard Home card and Money. */
  teaser: string;
  teaserBold: string;
  moneyIntro: string;
  moneyFoot: string;
}

export function payWords(transfers: boolean): PayWords {
  if (transfers)
    return {
      heroChip: "0% fees on bank transfers",
      heroTick: "Deposits straight to your account, 0% fees",
      bannerTitle: "0% on bank transfers. Every naira is yours.",
      arrives: "Straight to your account · 0% fees",
      depositBody:
        "Customers pay a small deposit to hold their time, by bank transfer straight into your account. Tikka takes 0%. You check your bank app and confirm it came in. If they don't come, the deposit is already yours.",
      depositLead: "0% fees. Every naira goes straight to your account.",
      depositSmall: `Cards are optional, with a fee of ${TIKKA_FEE_LINE}. We check your ID before payments switch on.`,
      faqHow:
        "Add your ID and bank account in Get paid. Once we've checked them, customers pay deposits and payment links by bank transfer straight to your account, and you confirm when it's in. Tikka never holds your money.",
      faqFee: `No. Tikka takes 0% on bank transfers: the money goes straight into your account and every naira is yours. Cards are optional; a card payment has a fee of ${TIKKA_FEE_LINE}, and you choose who pays it.`,
      pricingLine: `Bank transfers: 0%. Customers pay straight into your account. Cards are optional, with a fee of ${TIKKA_FEE_LINE}.`,
      costLine: `Tikka takes 0% on bank transfers. Cards are optional, with a fee of ${TIKKA_FEE_LINE}.`,
      teaser: "Add your bank account and customers pay deposits by transfer straight into it.",
      teaserBold: "0% fees: every naira is yours.",
      moneyIntro: "Payment links, booking deposits and what came in. Transfers go straight to your account.",
      moneyFoot:
        "Bank transfers go straight to your account; card payments, if you take them, go through Paystack to your bank. Tikka never holds your money and doesn't refund payments: if you agree a refund with a customer, send it from your bank.",
    };
  return {
    heroChip: "You choose who pays the fee",
    heroTick: "Deposits go straight to your bank",
    bannerTitle: FEE_HEADLINE,
    arrives: "In your bank the next working day",
    depositBody: "Customers pay a small deposit to hold their time. It goes straight to your bank the next working day. If they don't come, the deposit is already yours.",
    depositLead: FEE_HEADLINE,
    depositSmall: `${FEE_HOW} We check your ID before payments switch on.`,
    faqHow:
      "Add your ID and bank account in Get paid. Once we've checked your ID, deposits and payment links go straight to your bank the next working day. Tikka never holds your money.",
    faqFee: `${FEE_HOW} If your customer pays it, they see it before they pay.`,
    pricingLine: `When customers pay you online, the money goes straight to your bank. Tikka's fee is ${TIKKA_FEE_LINE}, and you choose who pays it.`,
    costLine: `When customers pay you online, Tikka's fee is ${TIKKA_FEE_LINE}, and you choose who pays it.`,
    teaser: "Add your bank account and the money goes there the next working day.",
    teaserBold: "Tikka's fee is 3%, and you choose who pays it.",
    moneyIntro: "Payment links, booking deposits and what came in. It goes to your bank the next working day.",
    moneyFoot:
      "Payments go through Paystack straight to your bank. Tikka never holds your money and doesn't refund payments: if you agree a refund with a customer, send it from your bank.",
  };
}

/**
 * Part-paid transfers (15 Dec 2026): the owner's WhatsApp asking for the rest of a deposit, in their
 * own voice, with the customer's page last so they can see the account and tap "I've sent the rest".
 */
export function partAskMessage(p: { firstName: string; businessName: string; paidKobo: number; depositKobo: number; passUrl: string }): string {
  const left = Math.max(p.depositKobo - p.paidKobo, 0);
  return `Hi ${p.firstName}, it's ${p.businessName}. I got ${naira(p.paidKobo / 100)} of the ${naira(p.depositKobo / 100)} deposit, thank you. Please send the other ${naira(left / 100)} to the same account so I can keep your time. Everything's here: ${p.passUrl}`;
}

/** The owner's WhatsApp before sending money back: the time wasn't kept, or they paid over the price. */
export function refundMessage(p: { firstName: string; businessName: string; kobo: number; overPrice: boolean; what?: string | null }): string {
  const why = p.overPrice
    ? `You paid ${naira(p.kobo / 100)} more than the price${p.what ? ` of your ${p.what}` : ""}, so I'm sending it back.`
    : `I couldn't keep your time because the full deposit didn't come in, so I'm sending back your ${naira(p.kobo / 100)}.`;
  return `Hi ${p.firstName}, it's ${p.businessName}. ${why} Is the account you sent it from the right one to send it to?`;
}

/** A customer's booking pass, from the owner's screens (their WhatsApp messages link to it). The
 *  site address comes from NEXT_PUBLIC_SITE_URL, so the server and the browser agree. */
export function passUrl(token: string): string {
  const origin = (process.env.NEXT_PUBLIC_SITE_URL ?? "https://usetikka.com").replace(/\/$/, "");
  return `${origin}/bk/${token}`;
}

/** "3:00pm" when it's today (WAT), else "Wed 16 Dec, 3:00pm". */
export function untilWords(iso: string, now: Date = new Date()): string {
  const day = (d: string | Date) => new Date(d).toLocaleDateString("en-CA", { timeZone: "Africa/Lagos" });
  return day(iso) === day(now) ? timeLabel(iso) : whenLabel(iso);
}
