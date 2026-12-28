"use client";

// Today made simple (28 Nov 2026): every customer today, booked or walk-in, is one card with one of a
// few plain states and one main button that always does the right next thing. Taking money is one
// sheet ("Bisi has ₦6,000 left to pay": Cash, Transfer, Send payment link), and anything they ask for
// on the day goes on their bill ("Add to bill"), so "Paid in full" becomes "₦5,000 left to pay".

import { Banknote, Cake, CalendarPlus, Car, Check, CircleCheck, Gift, Images, Link2, Loader2, MapPin, Plus, Send, Smartphone, Star, UserCheck } from "lucide-react";
import Link from "next/link";
import { reviewAskMessage } from "@/lib/bookings";
import { looksLikePayment } from "@/lib/bill";
import { whatsappLink } from "@/lib/booking";
import { useState, useTransition, type ReactNode } from "react";
import { setBookingFreeAction } from "@/app/app/bookings-actions";
import { addToBookingAction, addToSaleAction, arrivedAction, attachSaleAction, paidAction, payBalanceAction, payLinkTodayAction, removeSaleAction, setSaleTotalAction } from "@/app/app/today-actions";
import { gaveBirthdayAction } from "@/app/app/birthday-actions";
import { countPackageVisitAction } from "@/app/app/package-actions";
import { PayLinkReady, payLinkMessage } from "@/components/payments/PayLinkSheet";
import { SamePayment, type PaidLink } from "@/components/payments/SamePayment";
import { ReceiptButton } from "@/components/payments/ReceiptButton";
import type { PayMethod } from "@/lib/ledger";
import { rewardsOff, type LoyaltyReward, type LoyaltySlot } from "@/lib/loyalty";
import { ClientPhoto } from "@/components/clients/ClientPhoto";
import { Chip, NairaInput, Sheet } from "./Sheet";

export type DayState = "coming" | "left" | "noprice" | "paidfull" | "done" | "noshow";

/** A loyalty reward waiting for this customer (lib/loyalty.ts ReadyReward, as Today needs it). */
export interface LoyaltyOffer {
  slot: LoyaltySlot;
  card?: number;
  referralId?: string;
  label: string;
  reward: LoyaltyReward;
  friendName?: string;
}

/** One customer today (or someone who owes): what Today needs to show and act on. */
export interface DayItem {
  key: string;
  kind: "booking" | "walkin";
  /** For sorting: when the booking starts, or when the sale was made. */
  at: string;
  time: string;
  name: string;
  phone?: string;
  /** Their picture in the gallery, when the owner picked one. */
  photo?: string;
  what: string;
  homeArea?: string;
  bookingId?: string;
  /** Marked paid or a walk-in: its sale (payments go on it). */
  saleId?: string;
  state: DayState;
  totalKobo: number | null;
  paidKobo: number;
  leftKobo: number;
  /** A payment link out for this much, not paid yet. */
  linkKobo?: number;
  depositKobo: number;
  depositCounts: boolean;
  /** A booking's pass: once they're done, "Ask for a review" links them to it. */
  viewToken?: string;
  /** Money off from their Tikka, already taken off the total. */
  tikkaOffKobo?: number;
  /** Covered by their free reward: nothing to pay, done in one tap (lib/bill.ts freeWithTikka()). */
  free?: boolean;
  /** Booked with a Tikka whose reward may be the whole visit: Take payment offers "Nothing to pay". */
  maybeFree?: boolean;
  /** Free with a Tikka whose code hasn't been checked: until it is, the reward still looks unused. */
  codeToCheck?: boolean;
  /** An earlier day's visit not closed yet: one button, Close this visit (no money taken as today's). */
  earlier?: boolean;
  /** How what's paid so far came in: "by payment link on 22 Nov". */
  paidNote?: string;
  /** Their prepaid package that covers this visit, not used on it yet (lib/packages.ts). */
  package?: { id: string; left: number; visits: number; dueKobo: number } | null;
  /** A package visit is counted on it. */
  packageUsed?: boolean;
  /** Paid today but saved apart from this booking (a payment link made as "something else"): Today asks if it's for it. */
  stray?: { saleId: string; kobo: number; method: PayMethod; item: string };
}

const naira = (kobo: number) => "₦" + Math.round(kobo / 100).toLocaleString("en-NG");
const BTN = "inline-flex min-h-11 items-center gap-1.5 rounded-pill border px-4 text-sm font-semibold disabled:opacity-50";
const MAIN = `${BTN} border-brand bg-brand text-on-brand`;
const SECOND = `${BTN} border-line bg-surface text-ink`;
const first = (name: string) => name.trim().split(/\s+/)[0] || name;
const HOW: Partial<Record<PayMethod, string>> = { cash: "in cash", transfer: "by transfer", card: "by card", pay_link: "by payment link" };

/** The status line, in owners' words. */
export function stateLine(x: DayItem): string {
  if (x.package && x.state !== "noshow" && x.state !== "done") return `Has prepaid visits · ${x.package.left} of ${x.package.visits} left${x.package.dueKobo > 0 ? ` · ${naira(x.package.dueKobo)} to pay for extras` : ""}`;
  if (x.packageUsed && x.state === "done") return x.paidKobo > 0 ? `Done · prepaid visit, and ${naira(x.paidKobo)} for extras` : "Done · prepaid visit";
  if (x.packageUsed && x.state === "left") return `${naira(x.leftKobo)} left to pay for extras`;
  if (x.free && x.state !== "noshow") return x.state === "done" ? "Done · free with their reward" : "Free with their reward · nothing to pay";
  if (x.earlier) return x.paidKobo ? `${naira(x.paidKobo)} paid ${x.paidNote ?? ""} · not closed`.replace("  ", " ") : "Nothing recorded as paid · not closed";
  switch (x.state) {
    case "coming":
      return x.totalKobo === null
        ? x.paidKobo
          ? `${naira(x.paidKobo)} deposit paid · no price yet`
          : "No price yet"
        : x.leftKobo > 0
          ? `${naira(x.leftKobo)} to pay when they come${x.paidKobo ? ` · ${naira(x.paidKobo)} paid` : ""}`
          : `Paid in full · ${naira(x.paidKobo)}`;
    case "left":
      return `${naira(x.leftKobo)} left to pay${x.paidKobo ? ` · ${naira(x.paidKobo)} paid` : ""}`;
    case "noprice":
      return x.paidKobo ? `${naira(x.paidKobo)} deposit paid · no price yet` : "No price yet";
    case "paidfull":
      return `Paid in full · ${naira(x.paidKobo)}`;
    case "done":
      return `Done · paid ${naira(x.paidKobo)}`;
    case "noshow":
      return x.packageUsed ? "Didn't come · counted as a prepaid visit" : "Didn't come";
  }
}

export function DayRow({
  x,
  rewards,
  businessName,
  onTake,
  onAdd,
  onRemind,
  onDone,
  onFinished,
  onKeepApart,
  nextVisit,
  who,
  onFiles,
  resendFiles,
  files,
  birthday,
  onAskBirthday,
  look,
}: {
  /** The picture of the look they sent when booking (LookPhoto). */
  look?: ReactNode;
  /** Their birthday reward, not used yet, on a visit already paid for: "They got it" (lib/birthdays.ts). */
  birthday?: LoyaltyOffer;
  /** Done, and no birthday saved for them yet. */
  onAskBirthday?: () => void;
  /** "With Bisi" or "Who's doing it?" (staff calendars), on bookings. */
  who?: ReactNode;
  /** Done: send their finished photos and videos (docs/FILE_DELIVERY.md). Unset once they have a link. */
  onFiles?: () => void;
  /** They have a link but haven't saved the files: opens the owner's WhatsApp with it again. */
  resendFiles?: string;
  /** How the files they were sent are doing (FilesLine). */
  files?: ReactNode;
  x: DayItem;
  /** Loyalty rewards waiting for them: shown on the card, offered at Take payment. */
  rewards?: LoyaltyOffer[];
  businessName: string;
  onTake: () => void;
  onAdd: () => void;
  onRemind: () => void;
  onDone: (message: string) => void;
  /** After Finish: Today offers "Book their next visit". */
  onFinished?: (message: string) => void;
  /** "No, it's something else" on a payment saved apart: it shows as its own visit again. */
  onKeepApart?: (saleId: string) => void;
  /** Done, with a number and nothing booked later: "Book next visit" (Add a booking, suggested day). */
  nextVisit?: string;
}) {
  const [pending, start] = useTransition();
  const dim = x.state === "done" || x.state === "noshow";
  const tone =
    x.state === "done" || x.state === "paidfull" || (x.package && x.state !== "noshow") || (x.state === "coming" && x.totalKobo !== null && x.leftKobo <= 0)
      ? "text-success"
      : x.state === "noshow"
        ? "text-danger"
        : x.state === "left"
          ? "text-gold-text"
          : "text-ink";
  const here = () =>
    start(async () => {
      if (!x.bookingId) return;
      const r = await arrivedAction(x.bookingId);
      // Already paid in full: Arrived finished it too (one visit, one bill, with a receipt).
      if (r.ok && r.finished) (onFinished ?? onDone)(`${first(x.name)} is here and done. ${x.free ? "Free with their reward." : "Paid in full."}${r.loyalty ? ` ${r.loyalty}` : ""}`);
      else onDone(`${first(x.name)} is here.`);
    });
  // Paid in full already: one tap, no money questions.
  const finish = () =>
    start(async () => {
      if (!x.bookingId) return;
      const r = await paidAction({ bookingId: x.bookingId, name: x.name, item: x.what, totalNaira: 0, paidNaira: 0, method: "cash", phone: x.phone });
      (onFinished ?? onDone)(r.ok ? `${first(x.name)} is done. ${x.free ? "Free with their reward." : "Paid in full."}${r.loyalty ? ` ${r.loyalty}` : ""}` : "That didn't work. Try again.");
    });
  // One of the visits they've already paid for (on a no-show, only if the owner says so).
  const countVisit = (missed: boolean) =>
    start(async () => {
      if (!x.package || !x.bookingId) return;
      const r = await countPackageVisitAction(x.package.id, { name: x.name, phone: x.phone, bookingId: x.bookingId, missed }).catch(() => ({ ok: false as const, error: "That didn't work. Try again." }));
      if (!r.ok) onDone(r.error);
      else if (missed || (x.package.dueKobo ?? 0) > 0) onDone(r.message);
      else (onFinished ?? onDone)(r.message);
    });
  const gaveBirthday = () =>
    start(async () => {
      if (!birthday || !x.phone) return;
      const r = await gaveBirthdayAction(x.phone, birthday.card ?? 0, x.bookingId);
      onDone(r.ok ? `Saved. ${first(x.name)} got their birthday reward.` : r.error);
    });
  const attach = () =>
    start(async () => {
      if (!x.stray || !x.bookingId) return;
      const r = await attachSaleAction(x.stray.saleId, x.bookingId);
      const rest = Math.max(0, x.leftKobo - x.stray.kobo);
      onDone(r.ok ? `Done. ${first(x.name)}'s ${naira(x.stray.kobo)} is on this booking.${rest > 0 ? ` ${naira(rest)} still to pay.` : " Paid in full."}` : r.error);
    });
  return (
    <div className="grid gap-2.5 rounded-card border border-line bg-surface-raised px-4 py-3.5">
      <div className={`flex gap-3 ${dim ? "opacity-75" : ""}`}>
        <span className="text-code w-17 shrink-0 pt-0.5">{x.time}</span>
        <div className="grid min-w-0 flex-1 gap-0.5">
          <b className="text-[17px]">
            {x.photo && <ClientPhoto id={x.photo} name={x.name} className="mr-2 inline-grid size-9 align-middle text-xs" />}
            {x.name}
            {x.kind === "walkin" && <span className="text-caption ml-1.5 font-normal text-ink-muted">walk-in</span>}
          </b>
          <span className="text-caption text-ink-muted">{x.what}</span>
          {who}
          {x.homeArea && (
            <span className="text-caption inline-flex items-center gap-1 text-brand">
              <Car size={12} aria-hidden="true" /> Home visit · {x.homeArea}
            </span>
          )}
          {look}
          <span className={`text-body mt-1 font-semibold ${tone}`}>
            {x.state === "done" && <CircleCheck size={16} className="mr-1 inline align-[-3px]" aria-hidden="true" />}
            {stateLine(x)}
          </span>
          {x.codeToCheck && (
            <Link href="/app/redeem" className="text-caption inline-flex min-h-11 w-fit items-center gap-1 font-semibold text-brand underline underline-offset-4">
              Check their code, so the reward is marked used
            </Link>
          )}
          {x.tikkaOffKobo && !x.free ? (
            <span className="text-caption inline-flex items-center gap-1 font-semibold text-gold-text">
              <Gift size={12} aria-hidden="true" /> {naira(x.tikkaOffKobo)} off with their Tikka, already taken off
            </span>
          ) : null}
          {rewards?.length && x.state !== "done" ? (
            <span className="text-caption mt-0.5 inline-flex w-fit items-center gap-1 rounded-pill bg-gold-soft px-2.5 py-0.5 font-semibold text-gold-text">
              <Gift size={12} aria-hidden="true" /> {rewards.length === 1 ? (rewards[0].slot === "birthday" ? `Birthday reward: ${rewards[0].label}` : `${rewards[0].label} ready`) : `${rewards.length} rewards ready`}
            </span>
          ) : null}
          {birthday && (
            <span className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1">
              <span className="text-caption inline-flex items-center gap-1 rounded-pill bg-gold-soft px-2.5 py-0.5 font-semibold text-gold-text">
                <Cake size={12} className="shrink-0" aria-hidden="true" /> Birthday reward: {birthday.label}
              </span>
              <button type="button" className="text-caption min-h-11 font-semibold text-brand underline underline-offset-4" disabled={pending} onClick={gaveBirthday}>
                They got it
              </button>
            </span>
          )}
          {x.linkKobo ? (
            <span className="text-caption inline-flex items-center gap-1 font-semibold text-gold-text">
              <Link2 size={12} aria-hidden="true" /> Payment link sent · {naira(x.linkKobo)} · waiting for them to pay
            </span>
          ) : null}
        </div>
      </div>
      {files}
      {x.stray && (
        <div className="grid gap-2 rounded-md bg-gold-soft px-3.5 py-3">
          <p className="text-body">
            <b>{first(x.name)} also paid {naira(x.stray.kobo)} today</b> {HOW[x.stray.method] ?? ""}
            {x.stray.item ? ` (“${x.stray.item}”)` : ""}, saved apart from this booking. Is it for this booking?
          </p>
          <div className="flex flex-wrap gap-2">
            <button type="button" className={MAIN} disabled={pending} onClick={attach}>
              {pending ? <Loader2 size={16} className="animate-spin" aria-hidden="true" /> : <Check size={16} aria-hidden="true" />} Yes, put it on this booking
            </button>
            <button type="button" className={SECOND} disabled={pending} onClick={() => onKeepApart?.(x.stray!.saleId)}>
              No, it&apos;s something else
            </button>
          </div>
        </div>
      )}
      {x.state === "noshow" && x.package && (
        <div className="flex flex-wrap gap-2">
          <button type="button" className={SECOND} disabled={pending} onClick={() => countVisit(true)}>
            {pending && <Loader2 size={16} className="animate-spin" aria-hidden="true" />} Count it as a prepaid visit
          </button>
        </div>
      )}
      {x.earlier && x.free && (
        <div className="flex flex-wrap gap-2">
          <button type="button" className={MAIN} disabled={pending} onClick={finish}>
            {pending ? <Loader2 size={16} className="animate-spin" aria-hidden="true" /> : <Check size={16} aria-hidden="true" />} Finish
          </button>
        </div>
      )}
      {x.earlier && !x.free && (
        <div className="flex flex-wrap gap-2">
          {x.package && (
            <button type="button" className={MAIN} disabled={pending} onClick={() => countVisit(false)}>
              {pending ? <Loader2 size={16} className="animate-spin" aria-hidden="true" /> : <Check size={16} aria-hidden="true" />} Use a prepaid visit
            </button>
          )}
          <button type="button" className={x.package ? SECOND : MAIN} onClick={onTake}>
            <Check size={16} aria-hidden="true" /> Close this visit
          </button>
        </div>
      )}
      {/* A payment saved apart is answered first, so it isn't taken twice. */}
      {x.state !== "noshow" && !x.earlier && !x.stray && (
        <div className="flex flex-wrap gap-2">
          {x.state === "coming" && (
            <button type="button" className={MAIN} disabled={pending} onClick={here}>
              {pending ? <Loader2 size={16} className="animate-spin" aria-hidden="true" /> : <UserCheck size={16} aria-hidden="true" />} They&apos;re here
            </button>
          )}
          {x.package && (x.state === "left" || x.state === "noprice" || x.state === "paidfull") && (
            <button type="button" className={MAIN} disabled={pending} onClick={() => countVisit(false)}>
              {pending ? <Loader2 size={16} className="animate-spin" aria-hidden="true" /> : <Check size={16} aria-hidden="true" />} Use a prepaid visit
            </button>
          )}
          {x.state === "left" && (
            <button type="button" className={x.package ? SECOND : MAIN} onClick={onTake}>
              <Banknote size={16} aria-hidden="true" /> Take {naira(x.leftKobo)}
            </button>
          )}
          {x.state === "noprice" && (
            <button type="button" className={x.package ? SECOND : MAIN} onClick={onTake}>
              <Banknote size={16} aria-hidden="true" /> Take payment
            </button>
          )}
          {x.state === "paidfull" && (
            <button type="button" className={x.package ? SECOND : MAIN} disabled={pending} onClick={finish}>
              {pending ? <Loader2 size={16} className="animate-spin" aria-hidden="true" /> : <Check size={16} aria-hidden="true" />} Finish
            </button>
          )}
          {x.state !== "done" && (
            <button type="button" className={SECOND} onClick={onAdd}>
              <Plus size={16} aria-hidden="true" /> Add to bill
            </button>
          )}
          {x.state === "coming" && x.phone && (
            <button type="button" className={SECOND} onClick={onRemind}>
              <Send size={16} aria-hidden="true" /> Remind
            </button>
          )}
          {x.homeArea && x.state !== "done" && (
            <a className={SECOND} href={`https://www.google.com/maps/search/${encodeURIComponent(x.homeArea)}`} target="_blank" rel="noreferrer">
              <MapPin size={16} aria-hidden="true" /> Directions
            </a>
          )}
          {x.state === "done" && x.kind === "booking" && x.phone && x.viewToken && (
            // Tikka messages customers nothing: the owner asks from their own WhatsApp; the pass has the review box.
            <a className={SECOND} href={whatsappLink(x.phone, reviewAskMessage(businessName, { firstName: first(x.name), service: x.what }, x.viewToken))} target="_blank" rel="noopener noreferrer">
              <Star size={16} aria-hidden="true" /> Ask for a review
            </a>
          )}
          {x.state === "done" && onFiles && (
            <button type="button" className={SECOND} onClick={onFiles}>
              <Images size={16} aria-hidden="true" /> Send files
            </button>
          )}
          {x.state === "done" && resendFiles && (
            <a className={SECOND} href={resendFiles} target="_blank" rel="noopener noreferrer">
              <Images size={16} aria-hidden="true" /> Send link again
            </a>
          )}
          {x.state === "done" && nextVisit && (
            <Link className={SECOND} href={nextVisit}>
              <CalendarPlus size={16} aria-hidden="true" /> Book next visit
            </Link>
          )}
          {x.state === "done" && x.saleId && x.paidKobo > 0 && <ReceiptButton saleId={x.saleId} name={x.name} phone={x.phone} item={x.what} businessName={businessName} />}
          {x.state === "done" && onAskBirthday && (
            <button type="button" className={SECOND} onClick={onAskBirthday}>
              <Cake size={16} aria-hidden="true" /> Ask their birthday
            </button>
          )}
          {x.state === "done" && (
            // Something extra after they've paid (two more edited photos): on the same bill, kept quiet.
            <button type="button" className="inline-flex min-h-11 items-center gap-1.5 px-2 text-sm font-semibold text-brand" onClick={onAdd}>
              <Plus size={16} aria-hidden="true" /> Add to bill
            </button>
          )}
        </div>
      )}
    </div>
  );
}

/**
 * Taking money: "Bisi has ₦6,000 left to pay" with Cash, Transfer and Send payment link. "They paid a
 * different amount" asks how much and whether that's everything (an agreed price) or they'll pay the
 * rest later (a part payment). A booking without a price asks what it cost first.
 */
export function TakeSheet({
  x,
  rewards,
  businessName,
  payLinks,
  onClose,
  onDone,
  onLater,
}: {
  x: DayItem;
  /** Loyalty rewards waiting (a booked visit not marked paid yet): ticked ones come off the bill. */
  rewards?: LoyaltyOffer[];
  businessName: string;
  payLinks: boolean;
  onClose: () => void;
  onDone: (message: string) => void;
  /** Right after Add to bill: "They'll pay later" leaves it under People who owe you. */
  onLater?: () => void;
}) {
  const [pending, start] = useTransition();
  const [error, setError] = useState("");
  const [link, setLink] = useState<{ url: string; kobo: number } | null>(null);
  const noPrice = !x.saleId && x.totalKobo === null;
  const counted = x.depositCounts ? x.depositKobo / 100 : 0;
  const [price, setPrice] = useState(0);
  const [other, setOther] = useState(false);
  const [amount, setAmount] = useState(Math.round(x.leftKobo / 100));
  const [everything, setEverything] = useState<boolean | null>(null);
  const [ticked, setTicked] = useState<string[]>([]);
  const offerKey = (r: LoyaltyOffer) => `${r.slot}:${r.card ?? r.referralId}`;
  const usable = !noPrice && !x.saleId && x.bookingId ? (rewards ?? []) : [];
  const picked = usable.filter((r) => ticked.includes(offerKey(r)));
  const billNaira = Math.round(x.leftKobo / 100);
  const offNaira = Math.round(rewardsOff(picked.map((r) => r.reward), billNaira * 100) / 100);
  const leftNaira = noPrice ? Math.max(0, price - counted) : billNaira - offNaira;
  const payNow = other ? amount : leftNaira;
  const name = first(x.name);
  const note = x.what.slice(0, 80);

  // They've already paid by a payment link that's on no booking: is it the same money?
  const [paidLink, setPaidLink] = useState<{ link: PaidLink; method: PayMethod } | null>(null);

  const take = (method: PayMethod, another = false) =>
    start(async () => {
      setError("");
      if (noPrice && !(price > 0)) return setError(`Say how much ${x.what.toLowerCase()} was.`);
      if (noPrice && price < counted) return setError(`It can't be less than the ${naira(counted * 100)} deposit they paid.`);
      if (other && !(amount > 0) && everything !== true) return setError("Say how much they paid.");
      if (other && everything === null) return setError("Say whether that's everything, or they'll pay the rest later.");
      // What the bill comes to now: as it was, or what they paid if that's everything.
      const settles = other && everything === true;
      let loyaltyLine = "";
      if (x.saleId) {
        // A sale already: payments go on it; "that's everything" sets its total to what's paid.
        if (settles) {
          const r = await setSaleTotalAction(x.saleId, Math.round(x.paidKobo / 100) + amount - (x.kind === "booking" ? counted : 0));
          if (!r.ok) return setError(r.error);
        }
        if (method === "pay_link") {
          const r = await payLinkTodayAction({ saleId: x.saleId, linkNaira: payNow, note });
          if (!r.ok) return setError(r.error);
          setLink({ url: r.url, kobo: payNow * 100 });
          return;
        }
        if (payNow > 0) await payBalanceAction(x.saleId, payNow, method);
      } else if (x.bookingId) {
        // The server takes the ticked rewards off what the bill was (it checks them again).
        const total = settles ? amount + offNaira : billNaira;
        const picks = picked.map((r) => ({ slot: r.slot, card: r.card, referralId: r.referralId }));
        if (method === "pay_link") {
          const r = await payLinkTodayAction({ booking: { bookingId: x.bookingId, name: x.name, item: x.what, totalNaira: noPrice ? leftNaira : total, phone: x.phone, rewards: picks }, linkNaira: payNow, note });
          if (!r.ok) return setError(r.error);
          setLink({ url: r.url, kobo: payNow * 100 });
          return;
        }
        const r = await paidAction({ bookingId: x.bookingId, name: x.name, item: x.what, totalNaira: noPrice ? leftNaira : total, paidNaira: payNow, method, phone: x.phone, rewards: picks, another });
        if (!r.ok && r.link) return setPaidLink({ link: r.link, method });
        setPaidLink(null);
        if (!r.ok) return setError("That didn't work. Try again.");
        loyaltyLine = [picked.length ? `${name} used ${picked.map((p) => p.label.toLowerCase()).join(" and ")}.` : "", r.loyalty ?? ""].filter(Boolean).join(" ");
      }
      const rest = settles ? 0 : leftNaira - payNow;
      onDone(`Saved. ${name} paid ${naira(payNow * 100)} by ${method === "transfer" ? "transfer" : method === "card" ? "card" : "cash"}.${rest > 0 ? ` ${naira(rest * 100)} still to pay.` : " Paid in full."}${loyaltyLine ? ` ${loyaltyLine}` : ""}`);
    });

  if (link)
    return (
      <Sheet title="Your payment link is ready" onClose={() => (onClose(), onDone(`Payment link for ${naira(link.kobo)} made. ${name} shows as waiting until they pay.`))}>
        <PayLinkReady url={link.url} message={payLinkMessage(name, link.kobo, businessName, note, link.url)} amountKobo={link.kobo} note={note} first={name} phone={x.phone} />
      </Sheet>
    );

  if (paidLink && x.bookingId)
    return (
      <Sheet title="Is this the same money?" onClose={onClose}>
        <SamePayment bookingId={x.bookingId} first={name} link={paidLink.link} typedKobo={payNow * 100} pending={pending} onSame={onDone} onAnother={() => take(paidLink.method, true)} />
        {error && (
          <p role="alert" className="text-caption text-danger">
            {error}
          </p>
        )}
      </Sheet>
    );

  return (
    <Sheet title={noPrice ? `How much was it?` : `${name} has ${naira(x.leftKobo)} left to pay`} onClose={onClose}>
      <p className="text-body rounded-md bg-surface-sunken px-4 py-3">
        {x.what}
        {x.totalKobo !== null && (
          <span className="text-caption mt-1 block text-ink-muted">
            Total {naira(x.totalKobo)} · paid {naira(x.paidKobo)} · left {naira(x.leftKobo)}
          </span>
        )}
      </p>
      {noPrice && (
        <div className="grid gap-1.5">
          <label htmlFor="t-price" className="text-label">
            The full price for {name}
          </label>
          <NairaInput id="t-price" value={price} onChange={setPrice} label="Full price" />
          <span className="text-caption text-ink-muted">{counted ? `${naira(counted * 100)} deposit already paid, so ${naira(Math.max(0, price - counted) * 100)} left.` : "Before any deposit."}</span>
        </div>
      )}
      {other && (
        <div className="grid gap-2.5 rounded-card border border-line bg-surface-raised p-3.5">
          <label htmlFor="t-amount" className="text-label">
            How much did they pay now?
          </label>
          <NairaInput id="t-amount" value={amount} onChange={setAmount} label="Amount paid now" />
          <span className="text-label mt-1">Is that everything?</span>
          <div className="flex flex-wrap gap-2" role="group" aria-label="Is that everything">
            <Chip on={everything === true} onClick={() => setEverything(true)}>
              Yes, that&apos;s everything
            </Chip>
            <Chip on={everything === false} onClick={() => setEverything(false)}>
              No, they&apos;ll pay the rest later
            </Chip>
          </div>
          <span className="text-caption text-ink-muted">
            {everything === true
              ? "You agreed this price. Nothing stays owed."
              : everything === false
                ? `${naira(Math.max(0, leftNaira - amount) * 100)} will show under People who owe you.`
                : "Pick one."}
          </span>
        </div>
      )}
      {usable.length > 0 && (
        <div className="grid gap-2">
          <span className="text-label">Rewards waiting</span>
          {usable.map((r) => {
            const k = offerKey(r);
            const on = ticked.includes(k);
            return (
              <label key={k} className={`flex min-h-14 items-center gap-3 rounded-card border-2 px-4 py-3 ${on ? "border-gold bg-gold-soft" : "border-line bg-surface-raised"}`}>
                <input type="checkbox" className="size-6 shrink-0 accent-brand" checked={on} onChange={() => setTicked(on ? ticked.filter((t) => t !== k) : [...ticked, k])} />
                <span className="grid gap-0.5">
                  <b>{r.slot === "birthday" ? `Birthday reward: ${r.label}` : `Use their ${r.label.toLowerCase()}`}</b>
                  <span className="text-caption text-ink-muted">{r.slot === "friend" ? `Thank-you for bringing ${r.friendName ?? "a friend"}` : r.slot === "welcome" ? "Their reward from the friend who sent them" : r.slot === "birthday" ? "Once a year, for their birthday" : r.slot === "half" ? "Halfway reward on their loyalty card" : "Their full loyalty card"}
                    {r.reward?.kind === "own" ? ". Give it to them: nothing comes off the bill." : ""}</span>
                </span>
              </label>
            );
          })}
          {offNaira > 0 && (
            <p className="text-body flex items-center justify-between rounded-md bg-surface-sunken px-4 py-2.5">
              <span className="text-ink-muted">Left to pay now</span>
              <b className="text-[19px]">{naira(leftNaira * 100)}</b>
            </p>
          )}
        </div>
      )}
      <p className="text-label">{other ? `How did they pay the ${naira(amount * 100)}?` : `How did they pay${noPrice ? "" : ` the ${naira(leftNaira * 100)}`}?`}</p>
      <div className="grid gap-2.5">
        {(
          [
            ["cash", "Cash", Banknote],
            ["transfer", "Transfer", Smartphone],
            ...(payLinks ? [["pay_link", "Send payment link", Link2] as const] : []),
          ] as const
        ).map(([m, label, Icon]) => (
          <button key={m} type="button" disabled={pending} onClick={() => take(m)} className="flex min-h-15 items-center gap-3.5 rounded-card border-2 border-line bg-surface-raised px-4 py-3 text-left">
            <span className="grid size-11 place-items-center rounded-pill bg-surface-sunken text-ink-muted">
              {pending ? <Loader2 size={22} className="animate-spin" aria-hidden="true" /> : <Icon size={22} aria-hidden="true" />}
            </span>
            <span>
              <b className="block text-[17px]">{label}</b>
              {m === "pay_link" && <span className="text-caption text-ink-muted">They pay on their phone. You&apos;ll get a notification.</span>}
            </span>
          </button>
        ))}
      </div>
      {error && (
        <p role="alert" className="text-caption font-semibold text-danger">
          {error}
        </p>
      )}
      {!other && !noPrice && (
        <button type="button" className="text-label min-h-11 justify-self-start text-brand underline underline-offset-4" onClick={() => (setOther(true), setAmount(Math.round(x.leftKobo / 100)))}>
          They paid a different amount
        </button>
      )}
      {x.maybeFree && !onLater && (
        <button
          type="button"
          className="text-label min-h-11 justify-self-start text-brand underline underline-offset-4"
          disabled={pending}
          onClick={() =>
            start(async () => {
              setError("");
              const r = await setBookingFreeAction(x.bookingId!, true);
              if (r.kind !== "saved") return setError("That didn't work. Try again.");
              onDone(`${name} is done. Free with their reward.`);
            })
          }
        >
          Nothing to pay, it&apos;s their free reward
        </button>
      )}
      {onLater && (
        <button type="button" className="btn btn-secondary min-h-12 w-full rounded-pill" disabled={pending} onClick={onLater}>
          They&apos;ll pay later
        </button>
      )}
      {x.saleId && !onLater && <FixBill x={x} onDone={onDone} />}
    </Sheet>
  );
}

/** "Something wrong?": change what the bill comes to, or remove it when nothing was paid. */
function FixBill({ x, onDone }: { x: DayItem; onDone: (message: string) => void }) {
  const [pending, start] = useTransition();
  const [open, setOpen] = useState(false);
  const [error, setError] = useState("");
  // The sale's own total (a booking's deposit is counted on the booking, not the sale).
  const counted = x.kind === "booking" && x.depositCounts ? x.depositKobo / 100 : 0;
  const [total, setTotal] = useState(Math.round((x.totalKobo ?? 0) / 100));
  const save = () =>
    start(async () => {
      setError("");
      const r = await setSaleTotalAction(x.saleId!, total - counted);
      if (!r.ok) return setError(r.error);
      const left = Math.max(0, total - x.paidKobo / 100);
      onDone(`Total changed to ${naira(total * 100)}. ${left > 0 ? `${naira(left * 100)} left to pay.` : "Paid in full."}`);
    });
  const remove = () =>
    start(async () => {
      setError("");
      const r = await removeSaleAction(x.saleId!);
      if (!r.ok) return setError(r.error);
      onDone(`Removed ${first(x.name)}'s ${x.what}.`);
    });
  return (
    <div className="grid gap-2 border-t border-line pt-3">
      <span className="text-label">Something wrong?</span>
      {open ? (
        <div className="grid gap-2 rounded-md bg-surface-sunken p-3">
          <NairaInput id="t-total" value={total} onChange={setTotal} label="New total" />
          <p className="text-caption text-ink-muted">What it really comes to, e.g. with a discount. At least the {naira(x.paidKobo)} they&apos;ve paid.</p>
          <button type="button" className="btn rounded-pill" disabled={pending} onClick={save}>
            Save {naira(total * 100)} total
          </button>
        </div>
      ) : (
        <div className="flex flex-wrap gap-2">
          <button type="button" className="btn btn-secondary rounded-pill" disabled={pending} onClick={() => setOpen(true)}>
            Change total
          </button>
          {x.paidKobo === 0 && (
            <button type="button" className="btn btn-ghost rounded-pill text-danger" disabled={pending} onClick={remove}>
              Remove
            </button>
          )}
        </div>
      )}
      {error && (
        <p role="alert" className="text-caption font-semibold text-danger">
          {error}
        </p>
      )}
    </div>
  );
}

/** Whose bill "Add to bill" adds to: a booking not marked paid yet, or a sale (today's or an older one). */
export type BillTarget = Pick<DayItem, "name" | "saleId" | "bookingId" | "leftKobo"> & { state?: DayState };

/**
 * "Add to bill": something extra they asked for, from the price list or anything else. On Today, and
 * on past bookings (Calendar's More, a customer's visits), so two extra photos after the shoot go on
 * the same job: "Paid in full" becomes "₦2,000 left to pay" and they show under People who owe you.
 */
export function AddSheet({
  x,
  services,
  onClose,
  onDone,
  onTake,
}: {
  x: BillTarget;
  services: { label: string; naira: number }[];
  onClose: () => void;
  onDone: (message: string, addedKobo: number, what: string) => void;
  /** "Recording money they paid?": opens Take payment for this bill instead (Today). */
  onTake?: () => void;
}) {
  const [pending, start] = useTransition();
  const [error, setError] = useState("");
  const [other, setOther] = useState(false);
  const [label, setLabel] = useState("");
  const [price, setPrice] = useState(0);
  // "Balance ₦10,000" typed here put the price up (Maril kay, 21 Dec 2026): payment words stop first.
  const [payWords, setPayWords] = useState(false);
  const name = first(x.name);
  const add = (what: string, naira0: number, extraSure = false) =>
    start(async () => {
      setError("");
      if (!what.trim() || !(naira0 > 0)) return setError("Say what it is and how much.");
      if (!extraSure && looksLikePayment(what)) return setPayWords(true);
      const r = x.saleId ? await addToSaleAction(x.saleId, what, naira0) : x.bookingId ? await addToBookingAction(x.bookingId, what, naira0) : { ok: false as const, error: "That didn't work." };
      if (!r.ok) return setError(r.error);
      onDone(`${what} added. ${name} now has ${naira((x.leftKobo + naira0 * 100))} left to pay.`, naira0 * 100, what.trim());
    });
  return (
    <Sheet title={`Add to ${name}'s bill`} onClose={onClose}>
      <p className="text-caption text-ink-muted">Something extra they asked for. It goes on the same bill{x.state === "paidfull" || x.state === "done" ? `, so they'll have it left to pay` : ""}.</p>
      {payWords ? (
        <div className="grid gap-3 rounded-card border border-gold bg-gold-soft p-4">
          <b className="text-title">Recording money {name} paid?</b>
          <p className="text-body">
            Don&apos;t add it here: Add to bill is for something extra they had, and it makes the bill bigger.
            {x.leftKobo > 0 ? ` To record what they paid, take it from the ${naira(x.leftKobo)} they have left.` : " To record what they paid, use Take payment."}
          </p>
          {onTake ? (
            <button type="button" className="btn btn-lg w-full rounded-pill" onClick={onTake}>
              <Banknote aria-hidden="true" /> {x.leftKobo > 0 ? `Take ${naira(x.leftKobo)} instead` : "Take payment instead"}
            </button>
          ) : (
            <button type="button" className="btn btn-lg w-full rounded-pill" onClick={onClose}>
              OK, I&apos;ll use Take payment
            </button>
          )}
          <button type="button" className="text-label justify-self-start text-ink-muted underline underline-offset-4" disabled={pending} onClick={() => (setPayWords(false), add(label, price, true))}>
            No, it&apos;s something extra they had
          </button>
        </div>
      ) : other ? (
        <div className="grid gap-2.5">
          <label className="grid gap-1.5">
            <span className="text-label">What is it?</span>
            <input className="input" value={label} maxLength={60} placeholder="e.g. Lashes, Nail art" onChange={(e) => setLabel(e.target.value)} autoComplete="off" />
          </label>
          <div className="grid gap-1.5">
            <label htmlFor="a-price" className="text-label">
              How much?
            </label>
            <NairaInput id="a-price" value={price} onChange={setPrice} label="Price" />
          </div>
          <button type="button" className="btn btn-lg w-full rounded-pill" disabled={pending} onClick={() => add(label, price)}>
            {pending ? <Loader2 className="animate-spin" aria-hidden="true" /> : <Plus aria-hidden="true" />} Add {price > 0 ? naira(price * 100) : ""}
          </button>
          <button type="button" className="text-label justify-self-start text-ink-muted underline underline-offset-4" onClick={() => setOther(false)}>
            Back to your services
          </button>
        </div>
      ) : (
        <div className="divide-y divide-line rounded-card border border-line bg-surface-raised">
          {services.map((s) => (
            <button key={s.label} type="button" disabled={pending} className="flex min-h-14 w-full items-center justify-between gap-3 px-4 text-left active:bg-surface-sunken" onClick={() => add(s.label, s.naira)}>
              <span className="font-semibold">{s.label}</span>
              <b className="text-code">{naira(s.naira * 100)}</b>
            </button>
          ))}
          <button type="button" className="flex min-h-14 w-full items-center gap-3 px-4 text-left active:bg-surface-sunken" onClick={() => setOther(true)}>
            <Plus size={18} className="text-ink-muted" aria-hidden="true" />
            <span>
              <span className="block font-semibold">Something else</span>
              <span className="text-caption text-ink-muted">Anything not on the list, with its price</span>
            </span>
          </button>
        </div>
      )}
      {error && (
        <p role="alert" className="text-caption font-semibold text-danger">
          {error}
        </p>
      )}
    </Sheet>
  );
}

/**
 * An older sale someone still owes on (a past visit, or one that just had something added), as Take
 * payment needs it: the sale's own numbers, the same way People who owe you builds it on Today.
 */
export function owedSaleItem(o: { saleId: string; name: string; phone?: string; what: string; totalKobo: number; paidKobo: number; leftKobo: number }): DayItem {
  return { key: o.saleId, kind: "walkin", at: "", time: "", name: o.name, phone: o.phone, what: o.what, saleId: o.saleId, state: "left", totalKobo: o.totalKobo, paidKobo: o.paidKobo, leftKobo: o.leftKobo, depositKobo: 0, depositCounts: true };
}
