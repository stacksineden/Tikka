"use client";

import { ClientPhoto } from "@/components/clients/ClientPhoto";
import { asDelivery, FilesLine } from "@/components/files/FilesLine";
import { fileLink, SendFiles, type FilesBusiness } from "@/components/files/SendFiles";
import { deliveryMessage, deliveryState } from "@/lib/client-files";
import type { StoredDelivery } from "@/lib/client-files-data";
import { filesApi } from "@/lib/file-upload";
import { Cake, Ban, CalendarPlus, Check, Clock, Download, Gift, Images, MoreHorizontal, MoveRight, Pencil, Plus, Star, Trash2, Undo2, UserX, UsersRound, Wallet } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState, useTransition } from "react";
import {
  addBookingAction,
  depositLinkOptionsAction,
  setBookingFreeAction,
  setBookingPriceAction,
  addBookingTravelAction,
  addBookingPaymentAction,
  removeBookingPaymentAction,
  payLinkDepositAction,
  blockTimeAction,
  depositLinkAction,
  bookingDepositAction,
  type DepositMethodIn,
  cancelBookingAction,
  markBookingAction,
  moveBookingAction,
  removeBlockAction,
} from "@/app/app/bookings-actions";
import { ActionIcon } from "@/components/tikka/ActionIcon";
import { naira } from "@/lib/format";
import { PHONE_HINT, typedPhone } from "@/lib/phone";
import { slotLabel, whatsappLink } from "@/lib/booking";
import {
  byDay,
  cancelledMessage,
  canMark,
  dayLabel,
  hiMessage,
  passMessage,
  reviewAskMessage,
  gapLabel,
  bookingLength,
  lengthLabel,
  movedMessage,
  needsMarking,
  PROBLEM_TEXT,
  timeLabel,
  todayKey,
  watInstant,
  watParts,
  whenLabel,
  type Booking,
  type BookingBlock,
  type BookingRules,
} from "@/lib/bookings";
import { REVIEW_WINDOW_DAYS } from "@/lib/redeem";
import { Chip, NairaInput } from "@/components/today/Sheet";
import { SamePayment, type PaidLink } from "@/components/payments/SamePayment";
import { PayLinkReady, payLinkMessage } from "@/components/payments/PayLinkSheet";
import Link from "next/link";
import { Sheet } from "./Sheet";
import { PaymentForm } from "./PaymentForm";
import { planLine, planSteps } from "@/lib/quote-parts";
import { FreeVisitQuestion } from "./FreeVisit";
import { WhenComing } from "./WhenComing";
import { TimePicker } from "./TimePicker";
import { ChoicePicker } from "./ChoicePicker";
import { needsChoice, priceBooking, type BookingChoice } from "@/lib/booking-price";
import { needsPrice, priceText } from "@/lib/page";
import { billLine, billServices, moneyOffReward, type Bill } from "@/lib/bill";
import { AddSheet, owedSaleItem, TakeSheet, type DayItem } from "@/components/today/DayRow";
import type { ServiceItem } from "@/lib/types";
import { useOneName, type KnownCustomer } from "@/components/clients/OneName";
import { WhoSentThem } from "@/components/loyalty/WhoSentThem";
import { LookPhoto } from "@/components/looks/LookPhoto";
import { PeopleField } from "./PeopleField";
import { WhoPicker, WhosDoingIt } from "./WhosDoingIt";
import type { CalendarPerson } from "@/lib/staff-calendar";

export interface BoardService {
  id: string;
  name: string;
  minutes: number;
  /** The whole service, for "which one / how many" (options, per hour, per item, per person). */
  item?: ServiceItem;
}

const SOURCE: Record<Booking["source"], string> = { page: "Booked on your page", owner: "Booked by you", tikka: "From a Tikka" };

/** Deposits the owner took themself (record_booking_deposit()). */
const DEPOSIT_METHODS: [DepositMethodIn, string][] = [
  ["transfer", "Transfer"],
  ["cash", "Cash"],
  ["card", "Card"],
];
const DEPOSIT_PROBLEM: Record<string, string> = {
  bad_deposit: "Pick how they paid the deposit.",
  bad_amount: "Check the amount.",
  paid_online: "They already paid a deposit online for this booking.",
  settled: "This booking is already marked paid, so the deposit can't change.",
  cancelled: "This booking is cancelled.",
  has_parts: "They've paid more since the deposit, so it can't change. Remove the later payments first.",
  bad_date: "Pick a day in the last 6 months, not in the future.",
};
const LINK_PROBLEM: Record<string, string> = {
  too_small: "The smallest payment link is ₦100.",
  too_big: "That's more than one payment link can be for now.",
  no_account: "Add your bank account in Settings → Get paid first.",
  account_again: "Add your bank account again in Settings → Get paid.",
  needs_id: "Add your ID in Settings → Get paid first.",
  not_enabled: "Getting paid online isn't open for your business yet.",
  not_verified: "Getting paid online needs the Verified badge.",
  has_deposit: "This booking already has a deposit.",
  settled: "This booking is already marked paid.",
  cancelled: "This booking is cancelled.",
  bad_phone: "This booking has no WhatsApp number.",
};
const depositHow = (b: Booking) =>
  b.depositMethod === "pay_link" ? "by payment link" : b.depositMethod ? `by ${b.depositMethod}` : "online";
/** The owner can add or change a deposit they took themself, until the booking is marked paid. */
const depositEditable = (b: Booking) =>
  !b.laterPayments?.length && (!b.plan || !!b.depositPaidKobo) && (b.status === "booked" || b.status === "arrived") && (!b.depositPaidKobo || (b.depositMethod && b.depositMethod !== "pay_link"));

/**
 * The owner's bookings (docs/BOOKINGS.md journeys 5–10): "Did they come?", Today, Coming up and
 * Past, with Move, Cancel, WhatsApp, Arrived and No-show; Add a booking and Block a time. Staff
 * get only today's bookings with Arrived and No-show (`staff`), never numbers.
 */
export function BookingsBoard({
  bookings,
  blocks,
  services,
  base,
  businessName,
  staff = false,
  todayOnly = false,
  gaps = {},
  payLinks = false,
  bills = {},
  prefill,
  openAdd = false,
  walkIns = false,
  customers,
  friendThanks = null,
  people = [],
  peopleLocked = false,
  passes,
  looks,
  birthdays,
  photos = {},
  files,
  ownDay = false,
}: {
  /** Owners: the people who do the work (lib/staff-calendar.ts). Locked: Tikka Plus is over, so names only show. */
  people?: CalendarPerson[];
  peopleLocked?: boolean;
  /** Jobs being passed to someone in the circle, a line each, by booking (lib/pass-job.ts). Unset: no passing. */
  passes?: Record<string, string>;
  /** Bookings with a picture of the look (lib/looks-data.ts). */
  looks?: string[];
  /** The birthday reward a booking falls on, by booking (lib/birthdays.ts). */
  birthdays?: Record<string, string>;
  /** Owners: each client's picture, by number (photosByPhone()). */
  photos?: Record<string, string>;
  /** Finished photos and videos sent to customers, by booking (lib/client-files.ts). Unset: files can't be sent. */
  files?: { sent: Record<string, StoredDelivery>; business: FilesBusiness };
  /** Staff looking at only their own bookings. */
  ownDay?: boolean;
  /** "Who sent them?": what a customer gets for sending a friend, while loyalty has one; else null. */
  friendThanks?: string | null;
  /** "Another time" from Today's Add booking: open Add a booking straight away. */
  openAdd?: boolean;
  /** Businesses with Today: Add booking first asks "When are they coming?", like Today's button. */
  walkIns?: boolean;
  /** Owners: every customer with a number and their one name, for "is saved as …" on Add a booking. */
  customers?: KnownCustomer[];
  /** "Book them in" from a customer's page: Add a booking opens with their name and number, and their Tikka. */
  prefill?: AddPrefill;
  /** Each booking's money (owners): total, paid and left, by booking id (lib/bill.ts). */
  bills?: Record<string, Bill>;
  /** Pay links can be sent (Get paid is set up): a deposit can be asked for by pay link. */
  payLinks?: boolean;
  /** NEW DIRECTION: each booking's gap after it (clean-up, travel), by booking id. */
  gaps?: Record<string, number>;
  bookings: Booking[];
  blocks: BookingBlock[];
  services: BoardService[];
  base: Omit<BookingRules, "busy" | "blocked">;
  businessName: string;
  staff?: boolean;
  todayOnly?: boolean;
}) {
  const router = useRouter();
  // A booking marked paid, as Take payment needs it: its sale's own numbers, plus anything just added.
  const owedFor = (b: Booking, extraKobo: number, extra = ""): DayItem | null => {
    const bill = bills[b.id];
    if (!bill?.saleId || !bill.sale) return null;
    return owedSaleItem({ saleId: bill.saleId, name: b.firstName, phone: b.phone ?? undefined, what: [bill.sale.item || b.service, extra].filter(Boolean).join(" + "), totalKobo: bill.sale.totalKobo + extraKobo, paidKobo: bill.sale.paidKobo, leftKobo: bill.leftKobo + extraKobo });
  };
  const [pending, start] = useTransition();
  const [error, setError] = useState("");
  const [sheet, setSheet] = useState<null | { kind: "add" } | { kind: "when" } | { kind: "block" } | { kind: "move"; b: Booking } | { kind: "cancel"; b: Booking } | { kind: "deposit"; b: Booking } | { kind: "payment"; b: Booking } | { kind: "more"; b: Booking } | { kind: "files"; b: Booking } | { kind: "unfile"; b: Booking } | { kind: "addbill"; b: Booking } | { kind: "take"; x: DayItem; later: boolean } | { kind: "total"; b: Booking } | { kind: "travel"; b: Booking } | { kind: "tell"; title: string; href: string | null; note?: string; cta?: string } | { kind: "link"; url: string; kobo: number; note: string; first: string; phone?: string; title: string }>(prefill || openAdd ? { kind: "add" } : null);
  // Pages stay alive between visits, so "Another time" from Today opens the form on every visit, not only the first.
  const [addAsked, setAddAsked] = useState(openAdd);
  if (openAdd !== addAsked) {
    setAddAsked(openAdd);
    if (openAdd) setSheet({ kind: "add" });
  }
  const now = new Date();
  const today = todayKey(now);
  // Done with the customer they came for: drop ?for= so a refresh doesn't open the form again.
  const closeAdd = () => {
    setSheet(null);
    if (prefill || openAdd) router.replace("/app/bookings", { scroll: false });
  };

  const rulesFor = (ignore?: string): BookingRules => ({
    ...base,
    busy: bookings
      .filter((b) => b.status !== "cancelled" && b.id !== ignore)
      .map((b) => [b.startsAt, gaps[b.id] ? new Date(new Date(b.endsAt).getTime() + gaps[b.id] * 60_000).toISOString() : b.endsAt]),
    blocked: blocks.map((k) => [k.startsAt, k.endsAt]),
  });

  // One person's bookings, or the ones nobody has yet. "Free times" still count everyone's.
  const [whose, setWhose] = useState<string | null>(null);
  const picked = whose === "none" || people.some((p) => p.id === whose) ? whose : null;
  const shown = picked ? bookings.filter((b) => (picked === "none" ? !b.personId : b.personId === picked)) : bookings;
  const nobody = people.length > 1 ? bookings.filter((b) => !b.personId && b.status === "booked" && watParts(b.startsAt).day >= today).length : 0;
  const live = shown.filter((b) => b.status !== "cancelled");
  const marking = staff ? [] : live.filter((b) => needsMarking(b, now) && watParts(b.startsAt).day < today);
  const todays = shown.filter((b) => watParts(b.startsAt).day === today);
  const ahead = byDay(live.filter((b) => watParts(b.startsAt).day > today && b.status === "booked"));
  const past = shown
    .filter((b) => watParts(b.startsAt).day < today && !(b.status === "booked" && needsMarking(b, now)))
    .sort((a, b) => b.startsAt.localeCompare(a.startsAt));

  // Typed money that may be a payment link they already paid: asked before it's saved.
  const [sameMoney, setSameMoney] = useState<PaidLink | null>(null);
  function act<R extends { kind: string; link?: PaidLink }>(fn: () => Promise<R>, ok: string, after?: (r: R) => void) {
    setError("");
    start(async () => {
      const r = await fn();
      if (r.kind === "same_money" && r.link) return setSameMoney(r.link);
      setSameMoney(null);
      if (r.kind !== ok) {
        setError(PROBLEM_TEXT[r.kind] ?? DEPOSIT_PROBLEM[r.kind] ?? "That didn't work. Try again.");
        return;
      }
      after?.(r);
      router.refresh();
    });
  }

  function row(b: Booking) {
    const cancelled = b.status === "cancelled";
    // One money line and one main button (simpler money, step 2); the rest under More.
    const bill = staff ? undefined : bills[b.id];
    const settled = !!bill?.saleId;
    const left = bill?.leftKobo ?? 0;
    const paidUp = settled && left <= 0;
    const nextPay = b.plan ? planLine(planSteps(b, today)) : null;
    const passHref = b.phone && b.viewToken ? whatsappLink(b.phone, passMessage(businessName, b, b.viewToken)) : null;
    return (
      <li key={b.id} className={`grid gap-2 px-4 py-3 ${cancelled ? "opacity-60" : ""}`}>
        <div className="flex items-start gap-3">
          <span className="w-16 shrink-0 font-mono text-[15px] font-semibold tabular-nums">{timeLabel(b.startsAt)}</span>
          <div className="min-w-0 flex-1">
            <p className="text-body font-semibold">
              {b.phone && photos[b.phone] && <ClientPhoto id={photos[b.phone]} name={b.firstName} className="mr-2 inline-grid size-8 align-middle text-xs" />}
              {b.firstName} <span className="font-normal text-ink-muted">· {b.service}{b.detail ? `, ${b.detail}` : ""}</span>
            </p>
            <p className="text-caption flex flex-wrap items-center gap-x-2 gap-y-1 text-ink-muted">
              <span className="inline-flex items-center gap-1">
                <Clock size={12} aria-hidden="true" />
                {bookingLength(b)}
              </span>
              {gaps[b.id] && !cancelled ? (
                <span title="Kept free after this booking, so nobody books into it">
                  then {gapLabel(gaps[b.id])} free{b.homeArea ? " to travel" : ""}
                </span>
              ) : null}
              <span>{staff ? (b.source === "owner" ? "Booked by the owner" : b.source === "tikka" ? "From a Tikka" : "Booked on the page") : SOURCE[b.source]}</span>
              {b.foundVia === "search" && <span className="tag bg-brand-soft text-brand">{b.foundNew ? "New · found you on Tikka" : "Found you on Tikka"}</span>}
              {b.moved && <span>Moved</span>}
              {b.status === "arrived" && <span className="tag tag--redeemed">Came in</span>}
              {b.status === "no_show" && <span className="tag bg-danger-soft text-danger">No-show</span>}
              {cancelled && <span className="tag bg-surface-sunken text-ink-muted">Cancelled</span>}
              {staff && b.depositPaidKobo ? <span className="tag bg-success-soft text-success">{naira(b.depositPaidKobo / 100)} deposit</span> : null}
              <span className="font-mono">{b.code}</span>
            </p>
            {!staff && !cancelled && <WhosDoingIt b={b} businessName={businessName} people={people} all={bookings} locked={peopleLocked} />}
            {staff && !ownDay && b.personName && <p className="text-caption font-semibold">With {b.personName}</p>}
            {bill && !cancelled && (
              <p className={`text-body mt-1 font-semibold ${paidUp || bill.free || (bill.package && left <= 0) || (bill.totalKobo !== null && left <= 0 && bill.paidKobo > 0) ? "text-success" : ""}`}>
                {billLine(bill)}
                {b.tikkaOffKobo && !bill.free ? <span className="text-caption ml-1 font-normal text-gold-text">· {naira(b.tikkaOffKobo / 100)} off with their Tikka</span> : null}
                {b.depositPaidKobo && !settled && !b.laterPayments?.length ? <span className="text-caption ml-1 font-normal text-ink-muted">({depositHow(b)})</span> : null}
              </p>
            )}
            {birthdays?.[b.id] && b.status === "booked" && (
              <p className="text-caption mt-1 inline-flex w-fit items-center gap-1 rounded-pill bg-gold-soft px-2.5 py-0.5 font-semibold text-gold-text">
                <Cake size={12} className="shrink-0" aria-hidden="true" /> Birthday reward: {birthdays[b.id]}
              </p>
            )}
            {!cancelled && looks?.includes(b.id) && <LookPhoto bookingId={b.id} name={b.firstName} />}
            {passes?.[b.id] && !cancelled && (
              <Link href={`/app/bookings/pass/${b.id}`} className="text-label mt-1 inline-flex min-h-11 items-center gap-1.5 text-brand underline underline-offset-4">
                <UsersRound size={16} aria-hidden="true" /> {passes[b.id]}
              </Link>
            )}
            {files?.sent[b.id] && <FilesLine d={files.sent[b.id]} name={b.firstName} what={b.service} phone={b.phone} business={businessName} now={now} onOpen={() => setSheet({ kind: "files", b })} />}
            {/* Paid in parts: the next payment and its date (lib/quote-parts.ts). */}
            {bill && !settled && b.plan && !b.paidInFull && (b.status === "booked" || b.status === "arrived") && nextPay && (
              <p className={`text-caption ${nextPay.includes(" was due ") ? "font-semibold text-danger" : "text-ink-muted"}`}>{nextPay}</p>
            )}
            {/* Travel in zones: a far trip is agreed on WhatsApp, then added to the bill here. */}
            {bill && !cancelled && !settled && b.detail?.includes("travel to agree") && (b.status === "booked" || b.status === "arrived") && (
              <div className="mt-2 grid gap-2 rounded-md bg-gold-soft p-3">
                <span className="text-body text-gold-text">
                  Travel to agree with {b.firstName}
                  {b.homeArea ? ` · ${b.homeArea}` : ""}
                </span>
                <button type="button" className="btn btn-secondary min-h-11 justify-self-start" onClick={() => setSheet({ kind: "travel", b })}>
                  Add travel to the bill
                </button>
              </div>
            )}
          </div>
        </div>
        {!cancelled && staff && (
          <div className="flex flex-wrap gap-2 pl-0 sm:pl-[76px]">
            {b.status === "booked" && canMark(b, "arrived", now) && (
              <button type="button" className="btn min-h-11" disabled={pending} onClick={() => act(() => markBookingAction(b.id, "arrived"), "arrived")}>
                <Check size={18} aria-hidden="true" />
                Arrived
              </button>
            )}
            {b.status === "booked" && canMark(b, "no_show", now) && (
              <button type="button" className="btn btn-secondary min-h-11" disabled={pending} onClick={() => act(() => markBookingAction(b.id, "no_show"), "no_show")}>
                <UserX size={18} aria-hidden="true" />
                No-show
              </button>
            )}
            {b.status !== "booked" && (
              <button type="button" className="btn btn-ghost min-h-11" disabled={pending} onClick={() => act(() => markBookingAction(b.id, "booked"), "booked")}>
                Undo
              </button>
            )}
          </div>
        )}
        {!cancelled && !staff && (
          <div className="flex flex-wrap gap-2 pl-0 sm:pl-[76px]">
            {b.status === "booked" && canMark(b, "arrived", now) ? (
              <button type="button" className="btn min-h-11" disabled={pending} onClick={() => act(() => markBookingAction(b.id, "arrived"), "arrived")}>
                <Check size={18} aria-hidden="true" />
                Arrived
              </button>
            ) : b.status === "booked" && passHref ? (
              <a className="btn btn-secondary min-h-11" href={passHref} target="_blank" rel="noopener noreferrer">
                <ActionIcon kind="whatsapp" />
                Send pass
              </a>
            ) : b.status === "arrived" && !paidUp ? (
              // Money is taken on Today (Take payment), where the day's customers are.
              <Link href="/app" className="btn min-h-11">
                <Wallet size={18} aria-hidden="true" />
                {bill?.free && !settled ? "Finish" : bill?.package && !settled ? "Use a prepaid visit" : settled ? `Take ${naira(left / 100)}` : bill && bill.leftKobo > 0 ? `Take ${naira(bill.leftKobo / 100)}` : "Take payment"} on Today
              </Link>
            ) : null}
            {b.status === "arrived" && b.phone && b.viewToken && now.getTime() - new Date(b.startsAt).getTime() < REVIEW_WINDOW_DAYS * 86_400_000 && (
              // Tikka messages customers nothing: the owner asks from their own WhatsApp; the pass has the review box.
              <a className="btn btn-secondary min-h-11" href={whatsappLink(b.phone, reviewAskMessage(businessName, b, b.viewToken))} target="_blank" rel="noopener noreferrer">
                <Star size={18} aria-hidden="true" />
                Ask for a review
              </a>
            )}
            <button type="button" className="btn btn-ghost min-h-11" onClick={() => (setError(""), setSheet({ kind: "more", b }))} aria-label={`More for ${b.firstName}'s booking`}>
              <MoreHorizontal size={18} aria-hidden="true" />
              More
            </button>
          </div>
        )}
      </li>
    );
  }

  const list = (items: Booking[], empty?: string) =>
    items.length ? (
      <ul className="divide-y divide-line overflow-hidden rounded-card border border-line bg-surface-raised">{items.map(row)}</ul>
    ) : empty ? (
      <p className="text-body rounded-card border border-dashed border-line-strong bg-surface-raised p-4 text-ink-muted">{empty}</p>
    ) : null;

  return (
    <div className="grid gap-5">
      {!staff && !todayOnly && (
        <div className="grid grid-cols-2 gap-2 sm:flex">
          <button type="button" className="btn min-h-12" onClick={() => (setError(""), setSheet({ kind: walkIns ? "when" : "add" }))}>
            <CalendarPlus size={18} aria-hidden="true" />
            {walkIns ? "Add booking" : "Add a booking"}
          </button>
          <button type="button" className="btn btn-secondary min-h-12" onClick={() => (setError(""), setSheet({ kind: "block" }))}>
            <Ban size={18} aria-hidden="true" />
            Block a time
          </button>
        </div>
      )}
      {!staff && people.length > 1 && (
        <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 sm:mx-0 sm:flex-wrap sm:px-0" role="group" aria-label="Whose bookings">
          {[{ id: null, name: "Everyone" }, ...people, ...(nobody || picked === "none" ? [{ id: "none", name: `Nobody yet (${nobody})` }] : [])].map((p) => (
            <span key={p.id ?? "all"} className="shrink-0">
              <Chip on={picked === p.id} onClick={() => setWhose(p.id)}>
                {p.name}
              </Chip>
            </span>
          ))}
        </div>
      )}
      {!staff && !todayOnly && people.length < 2 && base.capacity > 1 && (
        <Link href="/app/settings/team#work" className="text-label inline-flex min-h-11 items-center justify-self-start text-brand underline underline-offset-4">
          Work with a team? Say who&apos;s doing each booking
        </Link>
      )}
      {error && !sheet && (
        <p role="alert" className="text-body rounded-md bg-danger-soft px-4 py-3 text-danger">
          {error}
        </p>
      )}

      {marking.length > 0 && (
        <section className="grid gap-2" aria-labelledby="bk-mark">
          <h2 id="bk-mark" className="text-title">
            Did they come?
          </h2>
          {list(marking)}
        </section>
      )}

      <section className="grid gap-2" aria-labelledby="bk-today">
        <h2 id="bk-today" className="text-title">
          Today · {dayLabel(now)}
        </h2>
        {list(todays, ownDay ? "Nothing booked for you today." : picked && picked !== "none" ? `Nothing for ${people.find((p) => p.id === picked)?.name} today.` : "No bookings today.")}
      </section>

      {!todayOnly && (
        <>
          <section className="grid gap-3" aria-labelledby="bk-ahead">
            <h2 id="bk-ahead" className="text-title">
              Coming up
            </h2>
            {ahead.length ? (
              ahead.map((g) => (
                <div key={g.day} id={`day-${g.day}`} className="grid scroll-mt-20 gap-2">
                  <h3 className="text-label text-ink-muted">
                    {g.label} · {g.items.length} {g.items.length === 1 ? "booking" : "bookings"}
                  </h3>
                  {list(g.items)}
                </div>
              ))
            ) : (
              list([], ownDay ? "Nothing booked for you in the next 7 days." : picked ? "Nothing here." : "Nothing booked yet. Share your page link so clients can book.")
            )}
          </section>

          {!staff && blocks.length > 0 && (
            <section className="grid gap-2" aria-labelledby="bk-blocks">
              <h2 id="bk-blocks" className="text-title">
                Blocked times
              </h2>
              <ul className="divide-y divide-line overflow-hidden rounded-card border border-line bg-surface-raised">
                {blocks.map((k) => (
                  <li key={k.id} className="flex items-center gap-3 px-4 py-3">
                    <div className="min-w-0 flex-1">
                      <p className="text-body font-semibold">{blockLabel(k)}</p>
                      {k.note && <p className="text-caption text-ink-muted">{k.note}</p>}
                    </div>
                    <button type="button" className="grid size-11 place-items-center rounded-pill text-ink-muted" aria-label="Remove this blocked time" disabled={pending} onClick={() => act(() => removeBlockAction(k.id), "removed")}>
                      <Trash2 size={18} aria-hidden="true" />
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {past.length > 0 && (
            <details className="grid gap-2">
              <summary className="text-label min-h-11 cursor-pointer py-2 text-ink-muted">Past bookings ({past.length})</summary>
              {list(past)}
            </details>
          )}
        </>
      )}

      {!staff && (
        <>
          {walkIns && (
            <Sheet open={sheet?.kind === "when"} onClose={() => setSheet(null)} title="Add booking">
              <WhenComing
                onNow={() => {
                  // Walk-ins are booked on Today, where the day's people and payments are.
                  setSheet(null);
                  router.push("/app?here=1");
                }}
                onLater={() => setSheet({ kind: "add" })}
              />
            </Sheet>
          )}
          <Sheet open={sheet?.kind === "add"} onClose={closeAdd} title={prefill ? `Book ${prefill.name} in` : "Add a booking"} sub="For someone who booked with you on WhatsApp, a DM or a call. Bookings from your page come in by themselves. The time is taken straight away.">
            <AddForm
              people={peopleLocked ? [] : people}
              all={bookings}
              prefill={prefill}
              customers={customers}
              friendThanks={friendThanks}
              services={services}
              rules={rulesFor()}
              pending={pending}
              error={error}
              payLinks={payLinks}
              onSubmit={({ linkNaira, ...v }) => {
                setError("");
                start(async () => {
                  const r = await addBookingAction(v);
                  if (r.kind !== "booked") return setError(PROBLEM_TEXT[r.kind] ?? DEPOSIT_PROBLEM[r.kind] ?? "That didn't work. Try again.");
                  const first = v.name.trim();
                  if (linkNaira && typeof r.id === "string") {
                    // Booked; now the deposit link, sent from their WhatsApp. Paying it marks the deposit on the booking.
                    const l = await depositLinkAction(r.id, linkNaira);
                    setSheet(
                      l.kind === "created" && "url" in l
                        ? { kind: "link", title: "Booked. Send the deposit link", url: l.url, kobo: linkNaira * 100, note: l.note || "Deposit", first, phone: typedPhone(v.phone) ?? undefined }
                        : { kind: "tell", title: "Booked", href: null, note: `The payment link didn't work: ${LINK_PROBLEM[l.kind] ?? "try again"}. Tap Add deposit on ${first}'s booking to send it.` },
                    );
                  } else {
                    // Booked: send them their booking pass from the owner's own WhatsApp.
                    const phone = typedPhone(v.phone);
                    const service = services.find((x) => x.id === v.serviceId)?.name ?? v.other?.label ?? "your appointment";
                    const href = phone && typeof r.token === "string" ? whatsappLink(phone, passMessage(businessName, { firstName: first, service, startsAt: v.startsAt }, r.token)) : null;
                    setSheet({
                      kind: "tell",
                      title: `${first} is booked`,
                      href,
                      cta: "Send their booking pass",
                      note: r.freeNotSaved ? `Booked, but it still shows a price. Before you send the pass, open ${first}'s booking, tap More, then Nothing to pay, it's their free reward.` : v.free ? "Their pass says there's nothing to pay." : r.paidLinkKobo ? `${first} already paid you ${naira(Number(r.paidLinkKobo) / 100)} by payment link, so the deposit wasn't added yet. Tap Add deposit on ${first}'s booking to say if it's the same money.` : r.depositNotSaved ? `The deposit didn't save. Tap Add deposit on ${first}'s booking to add it.` : href ? `Their pass shows the time, the service and any deposit, and ${v.depositFull ? "that it's paid in full" : "that the rest is paid at the visit"}.` : undefined,
                    });
                  }
                  if (prefill || openAdd) router.replace("/app/bookings", { scroll: false });
                  else router.refresh();
                });
              }}
            />
          </Sheet>

          <Sheet
            open={sheet?.kind === "deposit"}
            onClose={() => (setSheet(null), setSameMoney(null))}
            title={sheet?.kind === "deposit" && sheet.b.depositPaidKobo ? "Change the deposit" : "Add a deposit"}
            sub={sheet?.kind === "deposit" ? `${sheet.b.firstName} · ${sheet.b.service} · ${whenLabel(sheet.b.startsAt)}` : undefined}
          >
            {sheet?.kind === "deposit" && (
              <DepositForm
                key={sheet.b.id}
                b={sheet.b}
                pending={pending}
                error={error}
                onSubmit={(n, m, on, full, another) => act(() => bookingDepositAction(sheet.b.id, n, m, on, full, another), n ? "saved" : "cleared", () => setSheet(null))}
                payLinks={payLinks}
                sameMoney={sameMoney}
                onDone={() => {
                  setSheet(null);
                  setSameMoney(null);
                  router.refresh();
                }}
                onLink={(n) => {
                  const b = sheet.b;
                  setError("");
                  start(async () => {
                    const l = await depositLinkAction(b.id, n);
                    if (l.kind !== "created" || !("url" in l)) return setError(l.kind === "too_big" && "maxKobo" in l && l.maxKobo ? `For now, one payment can be up to ${naira(l.maxKobo / 100)}.` : (LINK_PROBLEM[l.kind] ?? "That didn't work. Try again."));
                    setSheet({ kind: "link", title: "Your deposit link is ready", url: l.url, kobo: n * 100, note: l.note || "Deposit", first: b.firstName, phone: b.phone });
                    router.refresh();
                  });
                }}
              />
            )}
          </Sheet>

          <Sheet open={sheet?.kind === "payment"} onClose={() => setSheet(null)} title="Their payments" sub={sheet?.kind === "payment" ? `${sheet.b.firstName} · ${sheet.b.service} · ${whenLabel(sheet.b.startsAt)}` : undefined}>
            {sheet?.kind === "payment" && (
              <PaymentForm
                key={sheet.b.id}
                b={sheet.b}
                pending={pending}
                error={error}
                onAdd={(n, m, on) => act(() => addBookingPaymentAction(sheet.b.id, n, m, on), "saved", () => setSheet(null))}
                onRemove={(p) => act(() => removeBookingPaymentAction(sheet.b.id, p), "removed", () => setSheet(null))}
              />
            )}
          </Sheet>

          {/* Everything that isn't the next step, in one place (simpler money, step 2). */}
          <Sheet open={sheet?.kind === "more"} onClose={() => setSheet(null)} title={sheet?.kind === "more" ? `${sheet.b.firstName} · ${sheet.b.service}` : ""} sub={sheet?.kind === "more" ? whenLabel(sheet.b.startsAt) : undefined}>
            {sheet?.kind === "more" &&
              (() => {
                const b = sheet.b;
                const bill = bills[b.id];
                const go = (next: Parameters<typeof setSheet>[0]) => (setError(""), setSheet(next));
                return (
                  <div className="mt-4 grid gap-2">
                    {bill && <p className="text-body rounded-md bg-surface-sunken px-4 py-3 font-semibold">{billLine(bill)}</p>}
                    {b.phone && (
                      <a
                        className="btn btn-secondary min-h-12 justify-start"
                        href={whatsappLink(b.phone, b.viewToken && b.status === "booked" ? passMessage(businessName, b, b.viewToken) : hiMessage(businessName, b))}
                        target="_blank"
                        rel="noopener noreferrer"
                        onClick={() => setTimeout(() => setSheet(null), 0)}
                      >
                        <ActionIcon kind="whatsapp" />
                        {b.viewToken && b.status === "booked" ? "Send their booking pass" : `Message ${b.firstName} on WhatsApp`}
                      </a>
                    )}
                    {!bill?.saleId && (b.status === "booked" || b.status === "arrived") && (
                      <button type="button" className="btn btn-secondary min-h-12 justify-start" onClick={() => go({ kind: "total", b })}>
                        <Pencil size={18} aria-hidden="true" />
                        Change total
                      </button>
                    )}
                    {/* Their free reward is the whole visit (26 Dec 2026), or not after all. */}
                    {b.claimId && !bill?.saleId && !b.depositPaidKobo && !(b.tikkaOffKobo && !bill?.free) && (b.status === "booked" || b.status === "arrived") && (
                      <button type="button" className="btn btn-secondary min-h-12 justify-start" disabled={pending} onClick={() => act(() => setBookingFreeAction(b.id, !bill?.free), "saved", () => setSheet(null))}>
                        <Gift size={18} aria-hidden="true" />
                        {bill?.free ? "It isn't free: bring the price back" : "Nothing to pay, it's their free reward"}
                      </button>
                    )}
                    {/* Something extra after the visit (two more edited photos): same bill, so it's owed on Today. */}
                    {(bill?.saleId || b.status === "booked" || b.status === "arrived") && (
                      <button type="button" className="btn btn-secondary min-h-12 justify-start" onClick={() => go({ kind: "addbill", b })}>
                        <Plus size={18} aria-hidden="true" />
                        Add to bill
                      </button>
                    )}
                    {bill?.saleId && bill.sale && bill.leftKobo > 0 && (
                      <button type="button" className="btn btn-secondary min-h-12 justify-start" onClick={() => go({ kind: "take", x: owedFor(b, 0)!, later: false })}>
                        <Wallet size={18} aria-hidden="true" />
                        Take {naira(bill.leftKobo / 100)} or change the total
                      </button>
                    )}
                    {b.plan && !bill?.saleId && (b.status === "booked" || b.status === "arrived") && (
                      <button type="button" className="btn btn-secondary min-h-12 justify-start" onClick={() => go({ kind: "payment", b })}>
                        <Wallet size={18} aria-hidden="true" />
                        {bill && bill.leftKobo > 0 ? "Add a payment" : "See their payments"}
                      </button>
                    )}
                    {depositEditable(b) && !bill?.free && (
                      <button type="button" className="btn btn-secondary min-h-12 justify-start" onClick={() => go({ kind: "deposit", b })}>
                        <Wallet size={18} aria-hidden="true" />
                        {b.depositPaidKobo ? "Change the deposit" : payLinks && b.phone ? "Add a deposit or send a payment link" : "Add a deposit"}
                      </button>
                    )}
                    {b.status === "booked" && (
                      <button type="button" className="btn btn-secondary min-h-12 justify-start" onClick={() => go({ kind: "move", b })}>
                        <MoveRight size={18} aria-hidden="true" />
                        Move to another time
                      </button>
                    )}
                    {/* Can't do it: someone in their circle can (lib/pass-job.ts). */}
                    {b.status === "booked" && passes && new Date(b.startsAt) > now && (
                      <Link href={`/app/bookings/pass/${b.id}`} className="btn btn-secondary min-h-12 justify-start">
                        <UsersRound size={18} aria-hidden="true" />
                        {passes[b.id] ? "See who you're passing it to" : "Pass this job to someone"}
                      </Link>
                    )}
                    {/* Their finished photos and videos, in one link (docs/FILE_DELIVERY.md). */}
                    {files &&
                      (() => {
                        const d = files.sent[b.id];
                        const live = d?.sentAt && deliveryState({ sentAt: d.sentAt, endsAt: d.endsAt, deletedAt: d.deletedAt }, now) !== "gone" ? d : null;
                        return (
                          <>
                            {!live && (b.status === "booked" || b.status === "arrived") && (
                              <button type="button" className="btn btn-secondary min-h-12 justify-start" onClick={() => go({ kind: "files", b })}>
                                <Images size={18} aria-hidden="true" />
                                {d?.sentAt ? "Send files again" : "Send files"}
                              </button>
                            )}
                            {d && d.kept && !d.deletedAt && d.files.length > 0 && (
                              <Link href={`/app/gallery/${d.id}`} className="btn btn-secondary min-h-12 justify-start">
                                <Images size={18} aria-hidden="true" />
                                Their files in your gallery
                              </Link>
                            )}
                            {live && b.phone && (
                              <a className="btn btn-secondary min-h-12 justify-start" href={whatsappLink(b.phone, deliveryMessage(asDelivery(live, b.firstName, b.service), businessName, fileLink(live.token)))} target="_blank" rel="noopener noreferrer" onClick={() => setTimeout(() => setSheet(null), 0)}>
                                <Images size={18} aria-hidden="true" />
                                Send the files link again
                              </a>
                            )}
                            {live && (
                              <>
                                <button type="button" className="btn btn-secondary min-h-12 justify-start" onClick={() => go({ kind: "files", b })}>
                                  <Pencil size={18} aria-hidden="true" />
                                  Change their files
                                </button>
                                <a className="btn btn-secondary min-h-12 justify-start" href={`/f/${live.token}`} target="_blank" rel="noopener noreferrer">
                                  <Download size={18} aria-hidden="true" />
                                  See what {b.firstName} sees
                                </a>
                                <button type="button" className="btn btn-ghost min-h-12 justify-start text-danger" onClick={() => go({ kind: "unfile", b })}>
                                  <Trash2 size={18} aria-hidden="true" />
                                  Stop their link
                                </button>
                              </>
                            )}
                          </>
                        );
                      })()}
                    {b.status === "booked" && canMark(b, "no_show", now) && (
                      <button type="button" className="btn btn-secondary min-h-12 justify-start" disabled={pending} onClick={() => act(() => markBookingAction(b.id, "no_show"), "no_show", () => setSheet(null))}>
                        <UserX size={18} aria-hidden="true" />
                        They didn&apos;t come
                      </button>
                    )}
                    {b.status !== "booked" && b.status !== "cancelled" && (
                      <button type="button" className="btn btn-secondary min-h-12 justify-start" disabled={pending} onClick={() => act(() => markBookingAction(b.id, "booked"), "booked", () => setSheet(null))}>
                        <Undo2 size={18} aria-hidden="true" />
                        {b.status === "arrived" ? "Undo: they haven't come yet" : "Undo: they did come"}
                      </button>
                    )}
                    {(b.status === "booked" || b.status === "arrived" || b.status === "no_show") && (
                      <button type="button" className="btn btn-ghost min-h-12 justify-start text-danger" onClick={() => go({ kind: "cancel", b })}>
                        <Trash2 size={18} aria-hidden="true" />
                        Cancel the booking
                      </button>
                    )}
                    <p role="alert" className="text-caption min-h-5 text-danger">
                      {error}
                    </p>
                  </div>
                );
              })()}
          </Sheet>

          <Sheet open={sheet?.kind === "unfile"} onClose={() => setSheet(null)} title="Stop their link?" sub={sheet?.kind === "unfile" ? `${sheet.b.firstName} · ${sheet.b.service}` : undefined}>
            {sheet?.kind === "unfile" && (
              <div className="mt-4 grid gap-3">
                <p className="text-body">
                  {sheet.b.firstName} can&apos;t open the files any more. They stay in your gallery, and you can send them again.
                </p>
                <button
                  type="button"
                  className="btn btn-lg w-full"
                  disabled={pending}
                  onClick={() => act(() => filesApi<{ kind: string }>({ do: "stop", id: files!.sent[sheet.b.id].id }).catch(() => ({ kind: "error" })), "ok", () => setSheet(null))}
                >
                  {pending ? "Stopping…" : "Stop the link"}
                </button>
                <button type="button" className="btn btn-ghost min-h-11 w-full" onClick={() => setSheet(null)}>
                  Keep it working
                </button>
                <p role="alert" className="text-caption text-danger empty:hidden">
                  {error}
                </p>
              </div>
            )}
          </Sheet>
          {sheet?.kind === "files" && files && (
            <SendFiles key={sheet.b.id} booking={{ id: sheet.b.id, name: sheet.b.firstName, what: sheet.b.service, phone: sheet.b.phone, online: sheet.b.source !== "owner" }} business={files.business} onClose={() => setSheet(null)} />
          )}

          <Sheet open={sheet?.kind === "total"} onClose={() => setSheet(null)} title="Change total" sub={sheet?.kind === "total" ? `${sheet.b.firstName} · ${sheet.b.service}` : undefined}>
            {sheet?.kind === "total" && (
              <TotalForm
                key={sheet.b.id}
                b={sheet.b}
                bill={bills[sheet.b.id]}
                pending={pending}
                error={error}
                onSubmit={(n) => act(() => setBookingPriceAction(sheet.b.id, n), "saved", () => setSheet(null))}
              />
            )}
          </Sheet>

          <Sheet open={sheet?.kind === "travel"} onClose={() => setSheet(null)} title="Add travel to the bill" sub={sheet?.kind === "travel" ? `${sheet.b.firstName} · ${sheet.b.service}${sheet.b.homeArea ? ` · ${sheet.b.homeArea}` : ""}` : undefined}>
            {sheet?.kind === "travel" && (
              <TravelForm key={sheet.b.id} b={sheet.b} bill={bills[sheet.b.id]} pending={pending} error={error} onSubmit={(n) => act(() => addBookingTravelAction(sheet.b.id, n), "saved", () => setSheet(null))} />
            )}
          </Sheet>

          <Sheet open={sheet?.kind === "move"} onClose={() => setSheet(null)} title="Move booking" sub={sheet?.kind === "move" ? `${sheet.b.firstName} · ${sheet.b.service} · now ${whenLabel(sheet.b.startsAt)}` : undefined}>
            {sheet?.kind === "move" && (
              <MoveForm
                b={sheet.b}
                rules={rulesFor(sheet.b.id)}
                pending={pending}
                error={error}
                onSubmit={(iso, force) => {
                  const b = sheet.b;
                  act(() => moveBookingAction(b.id, iso, force), "moved", () =>
                    setSheet({
                      kind: "tell",
                      title: `Moved to ${whenLabel(iso)}`,
                      href: b.phone ? whatsappLink(b.phone, movedMessage(businessName, { ...b, startsAt: iso })) : null,
                    }),
                  );
                }}
              />
            )}
          </Sheet>

          <Sheet open={sheet?.kind === "cancel"} onClose={() => setSheet(null)} title={sheet?.kind === "cancel" ? `Cancel ${sheet.b.firstName}'s booking?` : "Cancel booking"} sub={
              sheet?.kind === "cancel"
                ? `${sheet.b.service} · ${whenLabel(sheet.b.startsAt)}. The time becomes free for others straight away, any payment link you sent for it stops working, and an unpaid bill for it is removed.${sheet.b.depositPaidKobo ? ` ${sheet.b.firstName} paid a ${naira(sheet.b.depositPaidKobo / 100)} deposit: refund it yourself if you've agreed to (Tikka doesn't refund).` : ""}`
                : undefined
            }
          >
            {sheet?.kind === "cancel" && (
              <div className="mt-5 grid gap-2">
                <button
                  type="button"
                  className="btn min-h-12 bg-danger text-on-danger"
                  disabled={pending}
                  onClick={() => {
                    const b = sheet.b;
                    act(() => cancelBookingAction(b.id), "cancelled", () =>
                      setSheet({ kind: "tell", title: "Booking cancelled", href: b.phone ? whatsappLink(b.phone, cancelledMessage(businessName, b)) : null }),
                    );
                  }}
                >
                  Yes, cancel it
                </button>
                <button type="button" className="btn btn-secondary min-h-12" onClick={() => setSheet(null)}>
                  Keep it
                </button>
                <p role="alert" className="text-caption min-h-5 text-danger">
                  {error}
                </p>
              </div>
            )}
          </Sheet>

          <Sheet open={sheet?.kind === "block"} onClose={() => setSheet(null)} title="Block a time" sub="For a day off, an errand or a walk-in. Clients won't see these times.">
            <BlockForm
              pending={pending}
              error={error}
              onSubmit={(s, e, note) => {
                setError("");
                start(async () => {
                  const r = await blockTimeAction(s, e, note);
                  if (r.kind !== "blocked") return setError(PROBLEM_TEXT[r.kind] ?? "That didn't work. Try again.");
                  const clashes = (r.clashes as { first_name: string; service: string; starts_at: string }[]) ?? [];
                  router.refresh();
                  setSheet({
                    kind: "tell",
                    title: "Time blocked",
                    href: null,
                    note: clashes.length
                      ? `You have ${clashes.length} ${clashes.length === 1 ? "booking" : "bookings"} then: ${clashes.map((c) => `${c.first_name} at ${timeLabel(c.starts_at)}`).join(", ")}. Move or cancel ${clashes.length === 1 ? "it" : "them"} if you need to.`
                      : undefined,
                  });
                });
              }}
            />
          </Sheet>

          <Sheet open={sheet?.kind === "link"} onClose={() => setSheet(null)} title={sheet?.kind === "link" ? sheet.title : ""}>
            {sheet?.kind === "link" && (
              <div className="mt-4">
                <PayLinkReady url={sheet.url} message={payLinkMessage(sheet.first, sheet.kobo, businessName, sheet.note, sheet.url)} amountKobo={sheet.kobo} note={sheet.note} first={sheet.first} phone={sheet.phone} after="When they pay, it shows as the deposit on their booking." />
              </div>
            )}
          </Sheet>

          {sheet?.kind === "addbill" && (
            <AddSheet
              x={{
                name: sheet.b.firstName,
                saleId: bills[sheet.b.id]?.saleId,
                bookingId: bills[sheet.b.id]?.saleId ? undefined : sheet.b.id,
                leftKobo: bills[sheet.b.id]?.leftKobo ?? 0,
                state: bills[sheet.b.id]?.saleId && !bills[sheet.b.id]?.leftKobo ? "done" : undefined,
              }}
              services={billServices(services.map((x) => x.item ?? { name: x.name }))}
              onClose={() => setSheet(null)}
              onDone={(message, kobo, what) => {
                const next = owedFor(sheet.b, kobo, what);
                router.refresh();
                // Marked paid already: ask how they paid the extra now (or they'll pay later).
                if (next) setSheet({ kind: "take", x: next, later: true });
                else setSheet({ kind: "tell", title: message, href: null, note: "It's on their booking, so it's added when they pay." });
              }}
            />
          )}

          {sheet?.kind === "take" && (
            <TakeSheet
              x={sheet.x}
              businessName={businessName}
              payLinks={payLinks}
              onClose={() =>
                sheet.later
                  ? setSheet({ kind: "tell", title: `${sheet.x.name} has ${naira(sheet.x.leftKobo / 100)} left to pay`, href: null, note: "They're under People who owe you on Today. Take the payment there when they pay." })
                  : setSheet(null)
              }
              onLater={
                sheet.later
                  ? () => setSheet({ kind: "tell", title: `${sheet.x.name} has ${naira(sheet.x.leftKobo / 100)} left to pay`, href: null, note: "They're under People who owe you on Today. Take the payment there when they pay." })
                  : undefined
              }
              onDone={(message) => {
                router.refresh();
                setSheet({ kind: "tell", title: message, href: null });
              }}
            />
          )}

          <Sheet open={sheet?.kind === "tell"} onClose={() => setSheet(null)} title={sheet?.kind === "tell" ? sheet.title : ""}>
            {sheet?.kind === "tell" && (
              <div className="mt-4 grid gap-3">
                {sheet.note && <p className="text-body rounded-md bg-gold-soft px-4 py-3">{sheet.note}</p>}
                {sheet.href && (
                  <a href={sheet.href} target="_blank" rel="noopener noreferrer" className="btn min-h-12" onClick={() => setTimeout(() => setSheet(null), 0)}>
                    <ActionIcon kind="whatsapp" />
                    {sheet.cta ?? "Tell them on WhatsApp"}
                  </a>
                )}
                <button type="button" className="btn btn-secondary min-h-12" onClick={() => setSheet(null)}>
                  Done
                </button>
              </div>
            )}
          </Sheet>
        </>
      )}
    </div>
  );
}

function blockLabel(k: BookingBlock): string {
  const s = watParts(k.startsAt);
  const e = watParts(k.endsAt);
  if (s.minute === 0 && e.minute === 0 && new Date(k.endsAt).getTime() - new Date(k.startsAt).getTime() === 86_400_000) return `${dayLabel(k.startsAt)} · whole day`;
  return s.day === e.day ? `${dayLabel(k.startsAt)} · ${timeLabel(k.startsAt)} – ${timeLabel(k.endsAt)}` : `${whenLabel(k.startsAt)} – ${whenLabel(k.endsAt)}`;
}

function ForceToggle({ force, setForce }: { force: boolean; setForce: (v: boolean) => void }) {
  return (
    <label className="mt-3 flex min-h-11 items-start gap-3">
      <input type="checkbox" className="mt-1 size-5 shrink-0" checked={force} onChange={(e) => setForce(e.target.checked)} />
      <span className="text-body">
        Fit them in anyway
        <span className="text-caption block text-ink-muted">Shows every time, even full or closed ones.</span>
      </span>
    </label>
  );
}

/** The "Something else" row in Add a booking's service list. */
const OTHER = "__other";

export type AddPrefill = { name: string; phone: string; tikka?: { claimId: string; reward: string; useBy: string | null }; /** Open the times on this day (YYYY-MM-DD): their next visit. */ startDay?: string };

function AddForm({
  services,
  rules,
  pending,
  error,
  payLinks,
  onSubmit,
  prefill,
  customers,
  friendThanks,
  people: team,
  all,
}: {
  /** Who can do it (staff calendars), and everyone's bookings, for who's free then. */
  people: CalendarPerson[];
  all: Booking[];
  prefill?: AddPrefill;
  customers?: KnownCustomer[];
  friendThanks?: string | null;
  services: BoardService[];
  rules: BookingRules;
  pending: boolean;
  error: string;
  payLinks: boolean;
  onSubmit: (v: { serviceId: string; startsAt: string; name: string; phone: string; force: boolean; claimId?: string; free?: boolean; choice?: BookingChoice; depositNaira?: number; depositMethod?: DepositMethodIn; depositPaidOn?: string; depositFull?: boolean; priceNaira?: number; linkNaira?: number; other?: { label: string; naira: number }; sentBy?: string; people?: number; personId?: string }) => void;
}) {
  const [personId, setPersonId] = useState<string | null>(null);
  const [sentBy, setSentBy] = useState<KnownCustomer | null>(null);
  const [serviceId, setServiceId] = useState(services[0]?.id ?? OTHER);
  // "Something else": not on the service list, with its own words (the price is the agreed price).
  const [otherLabel, setOtherLabel] = useState("");
  const [choice, setChoice] = useState<BookingChoice>({});
  const [agreed, setAgreed] = useState<number | null>(null);
  // How many people, at the agreed price each (a group as one booking); services priced per person ask in their choices.
  const [people, setPeople] = useState(1);
  // "Is the whole visit free with it?": asked for a free reward, never for money off (it comes off by itself).
  const [freeSaid, setFreeSaid] = useState<boolean | null>(null);
  const [at, setAt] = useState<string | null>(null);
  const [force, setForce] = useState(false);
  const [name, setName] = useState(prefill?.name ?? "");
  const [phone, setPhone] = useState(prefill?.phone ?? "");
  // Booked for their Tikka: the name and number come from the Tikka, and it counts as one visit.
  const [forTikka, setForTikka] = useState(!!prefill?.tikka);
  const tikka = forTikka ? prefill?.tikka : undefined;
  const asksFree = !!tikka && !moneyOffReward(tikka.reward);
  const free = asksFree && freeSaid === true;
  // One name per number: a known number typed with another name asks which (not for a Tikka's own name).
  const oneName = useOneName(tikka ? [] : customers, name, phone, setName);
  // The deposit: none, one they already paid the owner, or a pay link to send them now.
  const [depPicked, setDep] = useState<"none" | "paid" | "link">("none");
  const dep = free ? "none" : depPicked;
  const paidAhead = dep === "paid";
  const [deposit, setDeposit] = useState(0);
  const [method, setMethod] = useState<DepositMethodIn | null>(null);
  const [paidOn, setPaidOn] = useState(() => todayKey(new Date()));
  const [more, setMore] = useState(true);
  const depositOk = dep === "none" || (dep === "paid" ? deposit > 0 && !!method : payLinks && deposit >= 100);
  const isOther = serviceId === OTHER;
  const svc = isOther ? undefined : services.find((s) => s.id === serviceId);
  const asks = svc?.item && needsChoice(svc.item) ? svc.item : null;
  const minutes = asks ? priceBooking(asks, choice, 0, undefined).minutes : (svc?.minutes ?? 60);
  // The agreed price: from the price list (and how many), changed when they agreed something else.
  const listPrice = svc?.item && !needsPrice(svc.item) ? (asks ? priceBooking(asks, choice, 0, undefined).totalNaira : (svc.item.price ?? 0)) : null;
  const price = agreed ?? listPrice ?? 0;
  const otherOk = !isOther || (otherLabel.trim().length >= 2 && (free || (agreed != null && agreed > 0)));
  const asksPeople = !tikka && !svc?.item?.perPerson;
  const group = asksPeople && people > 1 ? people : 1;
  return (
    <form
      className="mt-4 grid gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        if (at && depositOk && otherOk && !oneName.waiting && !(asksFree && freeSaid === null)) onSubmit({ serviceId: isOther ? "" : serviceId, startsAt: at, name, phone, force, ...(isOther ? { other: { label: otherLabel.trim(), naira: price } } : {}), ...(tikka ? { claimId: tikka.claimId, ...(free ? { free: true } : {}) } : {}), ...(asks ? { choice } : {}), ...(!free && (agreed != null || (listPrice != null && !tikka)) ? { priceNaira: price } : {}), ...(paidAhead ? { depositNaira: deposit, depositMethod: method!, depositPaidOn: paidOn, depositFull: !more } : dep === "link" ? { linkNaira: deposit } : {}), ...(sentBy && !tikka ? { sentBy: sentBy.phone } : {}), ...(group > 1 ? { people: group } : {}), ...(personId ? { personId } : {}) });
      }}
    >
      {prefill?.tikka && (
        <label className="flex min-h-11 items-start gap-3 rounded-md bg-gold-soft p-3">
          <input type="checkbox" className="mt-1 size-5 shrink-0 accent-brand" checked={forTikka} onChange={(e) => setForTikka(e.target.checked)} />
          <span className="grid gap-0.5">
            <span className="text-body font-semibold">For their Tikka: {prefill.tikka.reward}</span>
            <span className="text-caption text-ink-muted">
              {prefill.tikka.useBy ? `${prefill.tikka.useBy}. ` : ""}{moneyOffReward(prefill.tikka.reward) ? "It comes off the price by itself when you save. " : ""}Check their code when they come.
            </span>
          </span>
        </label>
      )}
      {asksFree && <FreeVisitQuestion reward={tikka!.reward} free={freeSaid} onChange={setFreeSaid} />}
      <label className="grid gap-1">
        <span className="text-label">Service</span>
        <select className="input" value={serviceId} onChange={(e) => (setServiceId(e.target.value), setChoice({}), setAgreed(null), setPeople(1), setAt(null))}>
          {services.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name} · {s.item && !needsPrice(s.item) ? priceText(s.item) : lengthLabel(s.minutes)}
            </option>
          ))}
          <option value={OTHER}>Something else (not on your list)</option>
        </select>
      </label>
      {isOther && (
        <label className="grid gap-1">
          <span className="text-label">What is it?</span>
          <input className="input" value={otherLabel} onChange={(e) => setOtherLabel(e.target.value)} maxLength={60} placeholder="e.g. Extra lashes, Hair oil" autoComplete="off" />
        </label>
      )}
      {asks && <ChoicePicker service={asks} choice={choice} onChange={(c) => (setChoice(c), setAgreed(null))} />}
      {!free && <div className="grid gap-1.5">
        <label htmlFor="bk-price" className="text-label">
          {group > 1 ? "Agreed price, each" : "Agreed price"}
        </label>
        <NairaInput id="bk-price" value={price} onChange={(n) => setAgreed(n)} label="Agreed price" />
        <span className="text-caption text-ink-muted">
          {tikka && !asksFree
            ? agreed == null
              ? `Their Tikka (${tikka.reward}) comes off this when you save. Change it only if you agreed a different final price.`
              : "The final price they'll pay: their Tikka won't come off it again."
            : `${listPrice != null && agreed != null && agreed !== listPrice ? `Your price list says ${naira(listPrice)}. ` : ""}What you agreed with them${group > 1 ? " for each person" : ""}. Their booking pass shows it, with any deposit taken off.`}
        </span>
      </div>
      }
      {asksPeople && <PeopleField people={people} onChange={setPeople} eachKobo={price * 100} />}
      <ForceToggle force={force} setForce={(v) => (setForce(v), setAt(null))} />
      <TimePicker key={`${serviceId}-${force}`} rules={rules} minutes={minutes} force={force} onPick={setAt} startDay={prefill?.startDay} />
      {at && team.length > 1 && <WhoPicker service={isOther ? otherLabel : (svc?.name ?? "")} people={team} startsAt={at} minutes={minutes} all={all} value={personId} onChange={setPersonId} />}
      <label className="grid gap-1">
        <span className="text-label">Their name</span>
        <input className="input" value={name} onChange={(e) => setName(e.target.value)} maxLength={30} required readOnly={!!tikka} />
      </label>
      <label className="grid gap-1">
        <span className="text-label">Their WhatsApp number</span>
        <input className="input font-mono" value={phone} onChange={(e) => (setPhone(e.target.value), oneName.fillFrom(e.target.value))} inputMode="tel" placeholder="0803 123 4567" required readOnly={!!tikka} />
        <span className="text-caption text-ink-muted">{tikka ? "The number they claimed their Tikka with." : phone.trim() && !typedPhone(phone) ? PHONE_HINT : "So you can remind them and send their pass."}</span>
      </label>
      {oneName.ui}
      {friendThanks && !tikka && typedPhone(phone) && !(customers ?? []).some((c) => typedPhone(c.phone) === typedPhone(phone)) && (
        <WhoSentThem customers={customers ?? []} friendPhone={phone} thanks={friendThanks} value={sentBy} onChange={setSentBy} />
      )}
      {!free && <div className="grid gap-2">
        <span className="text-label">Deposit</span>
        <div className="flex flex-wrap gap-2" role="group" aria-label="Deposit">
          <Chip on={dep === "none"} onClick={() => setDep("none")}>
            No deposit
          </Chip>
          <Chip on={dep === "link"} onClick={() => setDep("link")}>
            Send a payment link
          </Chip>
          <Chip on={dep === "paid"} onClick={() => setDep("paid")}>
            They already paid me
          </Chip>
        </div>
      </div>}
      {paidAhead && <DepositFields deposit={deposit} setDeposit={setDeposit} method={method} setMethod={setMethod} paidOn={paidOn} setPaidOn={setPaidOn} more={more} setMore={setMore} />}
      {dep === "link" &&
        (payLinks ? (
          <div className="grid gap-2.5 rounded-md bg-surface-sunken p-3">
            <NairaInput id="bk-link" value={deposit} onChange={setDeposit} label="Deposit to ask for" />
            <p className="text-caption text-ink-muted">After you book, you send the link from your WhatsApp. When they pay, it shows as the deposit on this booking.</p>
          </div>
        ) : (
          <p className="text-body rounded-md bg-gold-soft px-4 py-3">
            To send payment links, add your bank account first.{" "}
            <Link href="/app/settings/get-paid" className="font-semibold underline underline-offset-4">
              Open Get paid
            </Link>
          </p>
        ))}
      <button type="submit" className="btn min-h-12" disabled={pending || !at || !name.trim() || !typedPhone(phone) || !depositOk || !otherOk || oneName.waiting || (asksFree && freeSaid === null)}>
        {pending ? "Saving…" : asksFree && freeSaid === null ? "Say if the visit is free" : !at ? "Pick a time" : dep === "link" && deposit ? `Book and make a ${naira(deposit)} link` : `Book ${whenLabel(at)}`}
      </button>
      <p role="alert" className="text-caption min-h-5 text-danger">
        {error}
      </p>
    </form>
  );
}

function DepositFields({
  deposit,
  setDeposit,
  method,
  setMethod,
  paidOn,
  setPaidOn,
  bookedOn,
  more,
  setMore,
}: {
  deposit: number;
  setDeposit: (n: number) => void;
  method: DepositMethodIn | null;
  setMethod: (m: DepositMethodIn) => void;
  paidOn: string;
  setPaidOn: (day: string) => void;
  /** The day the booking was made, when it wasn't today: deposits are often paid then. */
  bookedOn?: string;
  /** "Will they pay more at the visit?": false means the deposit is everything (paid in full). */
  more: boolean;
  setMore: (v: boolean) => void;
}) {
  // Worked out once when the form opens (the day doesn't change while it's open).
  const [{ today, earliest }] = useState(() => ({ today: todayKey(new Date()), earliest: todayKey(new Date(Date.now() - 180 * 86_400_000)) }));
  const [other, setOther] = useState(paidOn !== today && paidOn !== bookedOn);
  return (
    <div className="grid gap-2.5 rounded-md bg-surface-sunken p-3">
      <NairaInput id="bk-deposit" value={deposit} onChange={setDeposit} label="Deposit they paid" />
      <div className="flex flex-wrap gap-2" role="group" aria-label="How they paid">
        {DEPOSIT_METHODS.map(([m, label]) => (
          <Chip key={m} on={method === m} onClick={() => setMethod(m)}>
            {label}
          </Chip>
        ))}
      </div>
      {/* The day they paid, so an old deposit isn't counted as money taken today (28 Nov 2026). */}
      <span className="text-label mt-1">When did they pay?</span>
      <div className="flex flex-wrap gap-2" role="group" aria-label="When they paid">
        <Chip on={!other && paidOn === today} onClick={() => (setOther(false), setPaidOn(today))}>
          Today
        </Chip>
        {bookedOn && bookedOn !== today && (
          <Chip on={!other && paidOn === bookedOn} onClick={() => (setOther(false), setPaidOn(bookedOn))}>
            When they booked · {dayLabel(`${bookedOn}T12:00:00+01:00`)}
          </Chip>
        )}
        <Chip on={other} onClick={() => setOther(true)}>
          Another day
        </Chip>
      </div>
      {other && (
        <input type="date" className="input" aria-label="The day they paid" value={paidOn} min={earliest} max={today} onChange={(e) => e.target.value && setPaidOn(e.target.value)} />
      )}
      {/* Their booking pass shows "pay the rest at your appointment" or "Paid in full", never an amount (28 Nov 2026). */}
      <span className="text-label mt-1">Will they pay more at the visit?</span>
      <div className="flex flex-wrap gap-2" role="group" aria-label="Will they pay more at the visit">
        <Chip on={more} onClick={() => setMore(true)}>
          Yes, the rest at the visit
        </Chip>
        <Chip on={!more} onClick={() => setMore(false)}>
          No, that&apos;s everything
        </Chip>
      </div>
      <p className="text-caption text-ink-muted">It counts towards their bill and shows on Today and in Money on the day they paid, under how they paid.</p>
    </div>
  );
}

function DepositForm({ b, pending, error, onSubmit, payLinks, sameMoney, onLink, onDone }: { b: Booking; pending: boolean; error: string; onSubmit: (naira: number, method: DepositMethodIn, paidOn: string, full: boolean, another?: boolean) => void; payLinks: boolean; onLink: (naira: number) => void; sameMoney: PaidLink | null; onDone: () => void }) {
  const had = b.depositPaidKobo ? Math.round(b.depositPaidKobo / 100) : 0;
  const bookedOn = todayKey(new Date(b.createdAt));
  const [paidOn, setPaidOn] = useState(b.depositPaidAt ? todayKey(new Date(b.depositPaidAt)) : todayKey(new Date()));
  const [more, setMore] = useState(!b.paidInFull);
  const [deposit, setDeposit] = useState(had);
  const [method, setMethod] = useState<DepositMethodIn | null>(b.depositMethod && b.depositMethod !== "pay_link" ? b.depositMethod : null);
  // "Already paid with a pay link?": their paid pay links that aren't used anywhere else (28 Nov 2026).
  const [paid, setPaid] = useState<{ id: string; kobo: number; note: string; paidAt: string }[]>([]);
  const [linking, startLink] = useTransition();
  const [linkError, setLinkError] = useState("");
  // Two ways in, one decision (14 Dec 2026): send a payment link for it, or record money they already paid.
  // The link used to sit at the bottom under the "already paid" form, so owners sent one from Money instead
  // and it never reached the booking.
  const canLink = !had && payLinks && !!b.phone;
  const [mode, setMode] = useState<null | "link" | "paid">(canLink ? null : "paid");
  const [linkAmount, setLinkAmount] = useState(0);
  useEffect(() => {
    if (had || !b.phone) return;
    let live = true;
    depositLinkOptionsAction(b.id).then((o) => live && setPaid(o)).catch(() => undefined);
    return () => {
      live = false;
    };
  }, [b.id, b.phone, had]);
  if (sameMoney && deposit > 0 && method)
    return (
      <div className="mt-4 grid gap-3">
        <SamePayment bookingId={b.id} first={b.firstName} link={sameMoney} typedKobo={deposit * 100} full={!more} pending={pending} onSame={() => onDone()} onAnother={() => onSubmit(deposit, method, paidOn, !more, true)} />
        <p role="alert" className="text-caption min-h-5 text-danger">
          {error}
        </p>
      </div>
    );
  return (
    <div className="mt-4 grid gap-3">
      {paid.length > 0 && (
        <div className="grid gap-2 rounded-md bg-surface-sunken p-3">
          <p className="text-label">Already paid with a payment link?</p>
          <p className="text-caption text-ink-muted">{b.firstName} paid you these online. Use one as this booking&apos;s deposit: it&apos;s counted once, as the deposit.</p>
          {paid.map((l) => (
            <div key={l.id} className="flex items-center gap-3 rounded-md border border-line bg-surface-raised px-3 py-2.5">
              <span className="min-w-0 flex-1">
                <b className="block font-mono">{naira(l.kobo / 100)}</b>
                <span className="text-caption block truncate text-ink-muted">
                  {l.note} · paid {new Date(l.paidAt).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "Africa/Lagos" })}
                </span>
              </span>
              <button
                type="button"
                className="btn btn-secondary min-h-11 shrink-0 px-4"
                disabled={pending || linking}
                onClick={() =>
                  startLink(async () => {
                    setLinkError("");
                    const r = await payLinkDepositAction(b.id, l.id);
                    if (r.kind === "saved") return onDone();
                    setLinkError(r.kind === "has_deposit" ? "This booking already has a deposit or is marked paid." : "That payment can't be used for this booking. Try again or add the deposit below.");
                  })
                }
              >
                {linking ? "Saving…" : "Use as deposit"}
              </button>
            </div>
          ))}
          {linkError && (
            <p role="alert" className="text-caption font-semibold text-danger">
              {linkError}
            </p>
          )}
        </div>
      )}
      {canLink && (
        <div className="grid grid-cols-2 gap-2" role="group" aria-label="Has the client paid yet">
          <button type="button" className={`btn min-h-14 ${mode === "link" ? "" : "btn-secondary"}`} aria-pressed={mode === "link"} onClick={() => setMode("link")}>
            Send a payment link
          </button>
          <button type="button" className={`btn min-h-14 ${mode === "paid" ? "" : "btn-secondary"}`} aria-pressed={mode === "paid"} onClick={() => setMode("paid")}>
            They already paid me
          </button>
        </div>
      )}
      {mode === "link" && (
        <div className="grid gap-2.5 rounded-md bg-surface-sunken p-3">
          <label htmlFor="bk-link" className="text-label">How much should they pay now?</label>
          <NairaInput id="bk-link" value={linkAmount} onChange={setLinkAmount} label="How much should they pay now?" />
          {b.priceKobo ? (
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-caption text-ink-muted">Their price is {naira(b.priceKobo / 100)}.</span>
              <Chip on={linkAmount === Math.round(b.priceKobo / 100)} onClick={() => setLinkAmount(Math.round(b.priceKobo! / 100))}>
                All of it
              </Chip>
            </div>
          ) : null}
          <p className="text-caption text-ink-muted">When {b.firstName} pays, it shows on this booking as their deposit, on Today and in Money.</p>
          <button type="button" className="btn min-h-12" disabled={pending || linkAmount < 100} onClick={() => onLink(linkAmount)}>
            {pending ? "Making the link…" : linkAmount >= 100 ? `Send a ${naira(linkAmount)} payment link` : "Type the amount"}
          </button>
        </div>
      )}
      {mode === "paid" && (
        <>
      <p className="text-body text-ink-muted">Money they sent you or paid you in person for this booking.</p>
      <DepositFields deposit={deposit} setDeposit={setDeposit} method={method} setMethod={setMethod} paidOn={paidOn} setPaidOn={setPaidOn} bookedOn={bookedOn} more={more} setMore={setMore} />
      <button type="button" className="btn min-h-12" disabled={pending || !deposit || !method} onClick={() => onSubmit(deposit, method!, paidOn, !more)}>
        {pending ? "Saving…" : `Save ${deposit ? naira(deposit) : ""} deposit`}
      </button>
      {had > 0 && (
        <button type="button" className="btn btn-ghost min-h-12 text-danger" disabled={pending} onClick={() => onSubmit(0, method ?? "cash", paidOn, false)}>
          Remove the deposit
        </button>
      )}
        </>
      )}
      <p role="alert" className="text-caption min-h-5 text-danger">
        {error}
      </p>
    </div>
  );
}

/** "Change total" before it's marked paid: what was agreed (extra photos, a discount). */
function TotalForm({ b, bill, pending, error, onSubmit }: { b: Booking; bill?: Bill; pending: boolean; error: string; onSubmit: (naira: number) => void }) {
  const [total, setTotal] = useState(Math.round((bill?.totalKobo ?? b.priceKobo ?? 0) / 100));
  const paid = Math.round((b.depositPaidKobo ?? 0) / 100);
  return (
    <div className="mt-4 grid gap-3">
      <NairaInput id="bk-total" value={total} onChange={setTotal} label="Total" />
      <p className="text-caption text-ink-muted">
        What it costs now, e.g. with gele added or a discount.{paid ? ` ${naira(paid)} paid, so ${naira(Math.max(0, total - paid))} left.` : ""} Their booking pass shows the new amount.
      </p>
      <button type="button" className="btn min-h-12" disabled={pending} onClick={() => onSubmit(total)}>
        {pending ? "Saving…" : `Save ${naira(total)} total`}
      </button>
      <p role="alert" className="text-caption min-h-5 text-danger">
        {error}
      </p>
    </div>
  );
}

/** A far trip's travel, agreed on WhatsApp: added to what the booking already costs. */
function TravelForm({ b, bill, pending, error, onSubmit }: { b: Booking; bill?: Bill; pending: boolean; error: string; onSubmit: (naira: number) => void }) {
  const [travel, setTravel] = useState(0);
  const now = Math.round((bill?.totalKobo ?? b.priceKobo ?? 0) / 100);
  return (
    <div className="mt-4 grid gap-3">
      <NairaInput id="bk-travel" value={travel} onChange={setTravel} label="Travel you agreed" />
      <p className="text-caption text-ink-muted">
        What you agreed with {b.firstName} on WhatsApp for travel{b.detail?.includes("outside Nigeria") ? " and stay" : ""}. {travel > 0 ? `New total ${naira(now + travel)}.` : `Now ${naira(now)}.`} Their booking pass shows it.
      </p>
      <button type="button" className="btn min-h-12" disabled={pending || travel < 1} onClick={() => onSubmit(travel)}>
        {pending ? "Saving…" : travel > 0 ? `Add ${naira(travel)} for travel` : "Type the amount"}
      </button>
      <p role="alert" className="text-caption min-h-5 text-danger">
        {error}
      </p>
    </div>
  );
}

function MoveForm({ b, rules, pending, error, onSubmit }: { b: Booking; rules: BookingRules; pending: boolean; error: string; onSubmit: (iso: string, force: boolean) => void }) {
  const [at, setAt] = useState<string | null>(null);
  const [force, setForce] = useState(false);
  return (
    <div className="mt-2 grid gap-3">
      <ForceToggle force={force} setForce={(v) => (setForce(v), setAt(null))} />
      <TimePicker key={String(force)} rules={rules} minutes={b.minutes} force={force} onPick={setAt} />
      <button type="button" className="btn min-h-12" disabled={pending || !at} onClick={() => at && onSubmit(at, force)}>
        {pending ? "Moving…" : at ? `Move to ${whenLabel(at)}` : "Pick a new time"}
      </button>
      <p role="alert" className="text-caption min-h-5 text-danger">
        {error}
      </p>
    </div>
  );
}

const HALF_HOURS = Array.from({ length: 48 }, (_, i) => i * 30);

function BlockForm({ pending, error, onSubmit }: { pending: boolean; error: string; onSubmit: (start: string, end: string, note: string) => void }) {
  const today = useMemo(() => todayKey(new Date()), []);
  const [day, setDay] = useState(today);
  const [whole, setWhole] = useState(true);
  const [from, setFrom] = useState(9 * 60);
  const [to, setTo] = useState(13 * 60);
  const [note, setNote] = useState("");
  return (
    <form
      className="mt-4 grid gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        const s = whole ? watInstant(day, 0) : watInstant(day, from);
        const en = whole ? watInstant(day, 24 * 60) : watInstant(day, to);
        onSubmit(new Date(s).toISOString(), new Date(en).toISOString(), note);
      }}
    >
      <label className="grid gap-1">
        <span className="text-label">Day</span>
        <input type="date" className="input" value={day} min={today} onChange={(e) => setDay(e.target.value || today)} required />
      </label>
      <fieldset className="grid grid-cols-2 gap-2">
        <legend className="text-label mb-1">Which times?</legend>
        <button type="button" aria-pressed={whole} onClick={() => setWhole(true)} className={`min-h-11 rounded-md border font-semibold ${whole ? "border-brand bg-brand-soft text-brand" : "border-line-strong"}`}>
          Whole day
        </button>
        <button type="button" aria-pressed={!whole} onClick={() => setWhole(false)} className={`min-h-11 rounded-md border font-semibold ${!whole ? "border-brand bg-brand-soft text-brand" : "border-line-strong"}`}>
          Some hours
        </button>
      </fieldset>
      {!whole && (
        <div className="grid grid-cols-2 gap-2">
          <label className="grid gap-1">
            <span className="text-label">From</span>
            <select className="input" value={from} onChange={(e) => setFrom(Number(e.target.value))}>
              {HALF_HOURS.map((m) => (
                <option key={m} value={m}>
                  {slotLabel(m)}
                </option>
              ))}
            </select>
          </label>
          <label className="grid gap-1">
            <span className="text-label">To</span>
            <select className="input" value={to} onChange={(e) => setTo(Number(e.target.value))}>
              {HALF_HOURS.filter((m) => m > from).concat(24 * 60).map((m) => (
                <option key={m} value={m}>
                  {m === 24 * 60 ? "Midnight" : slotLabel(m)}
                </option>
              ))}
            </select>
          </label>
        </div>
      )}
      <label className="grid gap-1">
        <span className="text-label">Note (only you see it)</span>
        <input className="input" value={note} onChange={(e) => setNote(e.target.value)} maxLength={60} placeholder="e.g. Bridal job in Ikeja" />
      </label>
      <button type="submit" className="btn min-h-12" disabled={pending || (!whole && to <= from)}>
        {pending ? "Blocking…" : "Block this time"}
      </button>
      <p role="alert" className="text-caption min-h-5 text-danger">
        {error}
      </p>
    </form>
  );
}
