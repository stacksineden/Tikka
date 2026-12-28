"use client";

// NEW DIRECTION, stage 2 (docs/OWNER_JOURNEYS.md journeys 4 and 5): the owner's day on one screen.

import { PeopleField } from "@/components/bookings/PeopleField";
import { groupSum } from "@/lib/group";
import { PHONE_HINT } from "@/lib/phone";
import { useOneName } from "@/components/clients/OneName";
import {
  CalendarDays,
  ChevronRight,
  CircleCheck,
  Globe,
  Link2,
  Loader2,
  Moon,
  Plus,
  ScanLine,
  Send,
  Sparkles,
} from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState, useSyncExternalStore, useTransition, type ReactNode } from "react";
import { addToBookingAction, addToSaleAction, hereNowAction, payBalanceAction, payLinkTodayAction, sampleDayAction } from "@/app/app/today-actions";
import { countPackageVisitAction } from "@/app/app/package-actions";
import { PayLinkReady, payLinkMessage } from "@/components/payments/PayLinkSheet";
import { StayFresh } from "@/components/payments/StayFresh";
import { matchesSearch, phoneKey, phoneTail, repeatedNames } from "@/lib/clients";
import { nextVisitDay } from "@/lib/next-visit";
import { WhoSentThem } from "@/components/loyalty/WhoSentThem";
import { METHOD_LABEL, reminderText, waLink, type ExpenseKind, type PayMethod } from "@/lib/ledger";
import { AskBirthday } from "@/components/birthdays/AskBirthday";
import { ExpenseSheet } from "./ExpenseSheet";
import { AddSheet, DayRow, stateLine, TakeSheet, type DayItem } from "./DayRow";
import { CloseVisitSheet } from "./CloseVisitSheet";
import { ChoicePicker } from "@/components/bookings/ChoicePicker";
import { choiceLabel, priceBooking, type BookingChoice } from "@/lib/booking-price";
import { priceText } from "@/lib/page";
import type { ServiceItem } from "@/lib/types";
import { TAKEN_LABEL, type TakenHow } from "@/lib/bill";
import { Chip, NairaInput, Sheet } from "./Sheet";
import { WhosDoingIt, type WhoSlot } from "@/components/bookings/WhosDoingIt";
import type { CalendarPerson } from "@/lib/staff-calendar";
import { WhenComing } from "@/components/bookings/WhenComing";
import type { LoyaltyOffer } from "./DayRow";
import { asDelivery, FilesLine } from "@/components/files/FilesLine";
import { fileLink, SendFiles, type FilesBusiness } from "@/components/files/SendFiles";
import { whatsappLink } from "@/lib/booking";
import { LookPhoto } from "@/components/looks/LookPhoto";
import { deliveryMessage, deliveryState } from "@/lib/client-files";
import type { StoredDelivery } from "@/lib/client-files-data";

export interface TodayAppt {
  id: string;
  /** The booking pass, for "Ask for a review" once they've come in (owners only, like the number). */
  viewToken?: string;
  /** When it starts (ISO), for putting the day in order. */
  at: string;
  endsAt: string;
  /** Who's doing it (staff calendars). */
  personId?: string;
  personName?: string;
  /** Who the customer chose, and whether they know someone else is doing it. */
  askedId?: string;
  askedName?: string;
  askedTold?: boolean;
  /** "₦16,000 · ₦10,000 paid · ₦6,000 left" (lib/bill.ts), the same line as Calendar. */
  billText: string;
  time: string;
  first: string;
  phone?: string;
  service: string;
  detail?: string;
  homeArea?: string;
  /** Booked it themselves (page or Tikka), not added by the owner. */
  online?: boolean;
  /** What's left to collect at the appointment. */
  dueKobo: number;
  depositKobo: number;
  /** The full price when booked; null when the booking has none (the Paid sheet asks). */
  priceKobo: number | null;
  /** The deposit comes off the price. */
  depositCounts: boolean;
  /** Money off from their Tikka, already taken off the price. */
  tikkaOffKobo?: number;
  /** Covered by their free reward, or could be; and whether the Tikka's code is still to check (DayItem). */
  free?: boolean;
  maybeFree?: boolean;
  codeToCheck?: boolean;
  status: "booked" | "arrived" | "no_show" | "cancelled" | "held";
  /** Their prepaid package that covers this visit, not used on it yet (lib/packages.ts). dueKobo: the extras. */
  package?: { id: string; left: number; visits: number; dueKobo: number } | null;
  /** A visit from their package is counted on it (a missed one too, if the owner said so). */
  packageUsed?: boolean;
  /** An earlier day's visit not closed yet: how what's paid so far came in ("by payment link on 22 Nov"). */
  paidNote?: string;
  /** Marked paid (or a pay link sent: kobo 0 until they pay); what's still owed on it. */
  paid: { kobo: number; method: PayMethod; owedKobo: number; linkKobo?: number; saleId: string; item?: string } | null;
}

export interface TodayData {
  /** Bookings with a picture of the look (lib/looks-data.ts). */
  looks?: string[];
  /** The people who do the work (lib/staff-calendar.ts); locked once Tikka Plus is over. */
  people: CalendarPerson[];
  peopleLocked: boolean;
  /** "Who sent them?": what a customer gets for sending a friend, while loyalty has one; else null. */
  friendThanks?: string | null;
  /** Loyalty rewards waiting, by customer's number (lib/loyalty.ts): Take payment offers them. */
  rewards: Record<string, LoyaltyOffer[]>;
  /** Today's customers whose birthday isn't saved yet, and what they'd get for telling (lib/birthdays.ts). Owners only. */
  askBirthday?: { phones: string[]; reward?: string };
  /** Pay links can be sent (payments are ready for the business). */
  payLinks: boolean;
  greetingName: string;
  businessName: string;
  /** The business's category, for when to suggest their next visit (lib/next-visit.ts). */
  category: string;
  slug: string;
  dateLabel: string;
  hour: number;
  appts: TodayAppt[];
  /** Came in on an earlier day and never finished (no bill yet): time is their day ("15 Dec"). */
  earlier?: TodayAppt[];
  /** forBooking: their booking today still shows money left, so this payment may be for it (lib/bill.ts openBookingFor()). */
  walkIns: { id: string; at: string; time: string; name: string; item: string; paidKobo: number; method: PayMethod; owedKobo: number; linkKobo?: number; phone?: string; forBooking?: string; packageUsed?: boolean }[];
  /** Prepaid packages with visits left, for "They're here now". */
  packages: { id: string; phone: string; service: string; title: string; left: number; visits: number }[];
  tomorrow: { count: number; first?: string };
  /** linkKobo: a pay link for this much is out and not paid yet. */
  owed: { saleId: string; name: string; item: string; owedKobo: number; totalKobo: number; paidKobo: number; phone?: string; since: string; linkKobo?: number }[];
  /** item: the service asks which one or how many before it has a price (needsChoice()). id: its id, for the booking. */
  services: { id?: string; label: string; naira: number; item?: ServiceItem }[];
  /** Bookings from today on (not cancelled or missed), for "already booked: add to that booking?". */
  upcoming: { bookingId: string; phone: string; name: string; when: string; item: string; billText?: string; saleId?: string; today: boolean }[];
  /** Each client's picture, by number (photosByPhone()). */
  photos?: Record<string, string>;
  /** Customers with a number, most recent first, for "Who is it?" on Add booking. */
  customers: { name: string; phone: string }[];
  takenTodayKobo: number;
  /** What came in today, by how (lib/bill.ts takenOn()). */
  takenBy: Partial<Record<TakenHow, number>>;
  /** Today's bills: each customer today with total, paid and left. */
  bills: { id: string; name: string; item: string; totalKobo: number | null; paidKobo: number; leftKobo: number; saleId?: string; package?: boolean; free?: boolean }[];
  demo: boolean;
  /** Finished photos and videos sent to customers, by booking (docs/FILE_DELIVERY.md). Unset: files can't be sent. */
  files?: { sent: Record<string, StoredDelivery>; business: FilesBusiness; now: string };
}

const naira = (kobo: number) => "₦" + Math.round(kobo / 100).toLocaleString("en-NG");
/** The small actions on a row (Arrived, Remind, Paid): 44px tall, side by side. */
const ACT_BASE = "inline-flex min-h-11 items-center gap-1.5 rounded-pill border px-3.5 text-sm font-semibold disabled:opacity-50";
const ACT = `${ACT_BASE} border-line bg-surface text-ink`;
const ACT_MAIN = `${ACT_BASE} border-brand bg-brand text-on-brand`;

type Open =
  | { kind: "take"; x: DayItem }
  | { kind: "add"; x: DayItem }
  | { kind: "close"; x: DayItem }
  | { kind: "files"; appt: TodayAppt }
  | { kind: "birthday"; x: DayItem }
  | { kind: "end" }
  | { kind: "remind"; appt: TodayAppt }
  | { kind: "remindOwed"; i: number }
  | { kind: "book"; now?: boolean }
  | { kind: "expense"; expense?: ExpenseKind }
  | null;

/** The date and the greeting: the first thing on Today, above Things to do. */
export function TodayHeader({ d }: { d: Pick<TodayData, "hour" | "greetingName" | "dateLabel" | "slug"> }) {
  const greeting = d.hour < 12 ? "Good morning" : d.hour < 17 ? "Good afternoon" : "Good evening";
  return (
    <div className="flex items-center justify-between gap-3">
      <div>
        <span className="text-caption text-ink-muted">{d.dateLabel}</span>
        <h1 className="text-heading">
          {greeting}
          {d.greetingName ? `, ${d.greetingName}` : ""}
        </h1>
      </div>
      <Link href={`/${d.slug}`} target="_blank" className="grid size-11 place-items-center rounded-pill text-ink-muted active:bg-surface-sunken" aria-label="Open your page">
        <Globe size={22} aria-hidden="true" />
      </Link>
    </div>
  );
}

/** fullDay: the next full day, under Your day (components/today/FullDayCard.tsx). */
export function TodayScreen({ d, fullDay }: { d: TodayData; fullDay?: ReactNode }) {
  const router = useRouter();
  const [open, setOpen] = useState<Open>(null);
  const [pending, start] = useTransition();
  // "They're here now" from Calendar's Add booking lands here (/app?here=1) with the walk-in sheet open.
  // Today stays alive between visits, so it reacts to the address, not only to the first render.
  const here = useSearchParams().get("here") === "1";
  const [hereAsked, setHereAsked] = useState(false);
  if (here !== hereAsked) {
    setHereAsked(here);
    if (here) setOpen({ kind: "book", now: true });
  }
  useEffect(() => {
    if (here) router.replace("/app", { scroll: false });
  }, [here, router]);
  // A plain confirmation after every action ("Saved. Bisi paid ₦6,000 by cash."), for a few seconds.
  const [toast, setToast] = useState<{ message: string; next?: { href: string; label: string } } | null>(null);
  const said = (message: string, next?: { href: string; label: string }) => {
    setOpen(null);
    const t = { message, next };
    setToast(t);
    router.refresh();
    setTimeout(() => setToast((x) => (x === t ? null : x)), next ? 12000 : 6000);
  };
  // The second visit: after Finish or Take payment, "Book Ada's next visit" opens Add a booking with
  // them and a suggested day, unless they already have a later visit booked.
  const nextVisitHref = (x: DayItem) => {
    const key = phoneKey(x.phone);
    const day = key ? nextVisitDay(new Date(), x.what, d.category) : null;
    const later = key && d.upcoming.some((u) => !u.today && phoneKey(u.phone) === key);
    return key && day && !later ? `/app/bookings?for=${encodeURIComponent(key)}&on=${day}` : undefined;
  };
  // Who's doing each booking (staff calendars), on its card.
  const slots: WhoSlot[] = [...d.appts, ...(d.earlier ?? [])].map((a) => ({ id: a.id, personId: a.personId, personName: a.personName, askedId: a.askedId, askedName: a.askedName, askedTold: a.askedTold, phone: a.phone, startsAt: a.at, endsAt: a.endsAt, firstName: a.first, service: a.service, status: a.status }));
  const whoFor = (x: DayItem) => {
    const s = slots.find((y) => y.id === x.bookingId);
    return s ? <WhosDoingIt b={s} businessName={d.businessName} people={d.people} all={slots} locked={d.peopleLocked} /> : undefined;
  };
  // Their finished photos and videos: "Send files" once they're done, then how the link is doing.
  const filesFor = (x: DayItem) => {
    const a = d.files && x.bookingId ? d.appts.find((y) => y.id === x.bookingId) : undefined;
    if (!d.files || !a) return {};
    const sent = d.files.sent[a.id];
    const now = new Date(d.files.now);
    const show = () => setOpen({ kind: "files", appt: a });
    const waiting = !!sent && (sent.sentAt ? deliveryState({ sentAt: sent.sentAt, endsAt: sent.endsAt, deletedAt: sent.deletedAt }, now) !== "gone" : sent.files.length > 0);
    return {
      onFiles: waiting ? undefined : show,
      // Closed before sending it, or they lost the message: the same link again, until they've saved the files.
      resendFiles: waiting && sent.sentAt && !sent.downloadedAt && a.phone ? whatsappLink(a.phone, deliveryMessage(asDelivery(sent, a.first, a.service), d.businessName, fileLink(sent.token))) : undefined,
      files: sent ? <FilesLine d={sent} name={a.first} what={a.service} phone={a.phone} business={d.businessName} now={now} onOpen={show} /> : undefined,
    };
  };
  const doneWith = (x: DayItem) => (message: string) => {
    const href = nextVisitHref(x);
    const ok = !message.startsWith("That didn't");
    said(message, ok && href ? { href, label: `Book ${x.name.trim().split(/\s+/)[0]}'s next visit` } : undefined);
  };
  const run = (fn: () => Promise<unknown>) =>
    start(async () => {
      await fn();
      router.refresh();
    });

  // Payments the owner said aren't for the booking ("No, it's something else"): kept on this phone.
  const apartSaved = useSyncExternalStore(noSubscribe, () => localStorage.getItem(APART_KEY) ?? "[]", () => "[]");
  const [apartNow, setApartNow] = useState<string[]>([]);
  const apart = new Set([...readIds(apartSaved), ...apartNow]);
  const keepApart = (saleId: string) => {
    setApartNow((a) => [...a, saleId]);
    try {
      localStorage.setItem(APART_KEY, JSON.stringify([...apart, saleId].slice(-50)));
    } catch {}
  };
  const pictured = (x: DayItem): DayItem => (x.phone && d.photos?.[x.phone] ? { ...x, photo: d.photos[x.phone] } : x);
  const items = dayItems(d, apart).map(pictured);
  const earlierItems = apptItems(d.earlier ?? []).map(pictured);
  // A visit their package covers has only its extras to pay.
  const toPay = (x: DayItem) => (x.state === "left" || x.state === "coming" ? (x.package ? x.package.dueKobo : x.leftKobo) : 0);
  const leftToday = items.reduce((n, x) => n + toPay(x), 0);
  const owingToday = items.filter((x) => toPay(x) > 0);
  const todaySales = new Set(items.map((x) => x.saleId).filter(Boolean));
  const earlier = d.owed.filter((o) => !todaySales.has(o.saleId));
  const owedEarlier = earlier.reduce((n, o) => n + o.owedKobo, 0);
  const owedTotal = d.owed.reduce((n, o) => n + o.owedKobo, 0);
  const notDone = items.filter((x) => x.state !== "done" && x.state !== "noshow");
  const [allOwed, setAllOwed] = useState(false);
  // A payment link out: keep checking so it turns to paid without a reload.
  const linkOut = d.owed.some((o) => o.linkKobo) || items.some((x) => x.linkKobo);

  return (
    <div className="mx-auto grid max-w-6xl gap-5 px-4 py-5 sm:px-6 lg:px-8 lg:pb-8">
      {linkOut && <StayFresh waiting />}
      <div className="grid items-start gap-5 lg:grid-cols-[1.35fr_1fr] lg:grid-rows-[auto_1fr]">
        <div className="grid gap-5 lg:col-start-2 lg:row-start-1">
          {/* 1. Today in one look, in plain words. */}
          <section aria-label="Today in numbers" className="grid gap-4 rounded-card bg-brand p-5 text-on-brand">
            <div>
              <span className="block text-[17px] font-bold">{items.length === 0 ? "No clients yet today" : `${items.length} ${items.length === 1 ? "client" : "clients"} today`}</span>
              <div className="mt-1 font-mono text-[40px] leading-none font-bold tracking-normal lg:text-[46px]">{naira(leftToday)}</div>
              <span className="mt-1.5 block text-[15px] font-semibold opacity-90">still to pay from today&apos;s clients</span>
              <span className="mt-1 block text-[14px] opacity-90">
                {leftToday > 0
                  ? `${owingToday
                      .slice(0, 3)
                      .map((x) => `${first(x.name)} ${naira(toPay(x))}`)
                      .join(" · ")}${owingToday.length > 3 ? ` and ${owingToday.length - 3} more` : ""}`
                  : items.length
                    ? "Everyone today has paid in full."
                    : "When clients book or come in, what they still have to pay shows here."}
              </span>
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              <span className="rounded-md bg-on-brand/15 px-3.5 py-3 text-[15px] font-semibold">
                <b className="block font-mono text-[22px] leading-tight font-bold lg:text-[24px]">{naira(d.takenTodayKobo)}</b>came in today
                <span className="block text-[12px] font-normal opacity-85">cash, transfers, payment links and deposits</span>
              </span>
              <span className="rounded-md bg-on-brand/15 px-3.5 py-3 text-[15px] font-semibold">
                <b className="block font-mono text-[22px] leading-tight font-bold lg:text-[24px]">{naira(owedEarlier)}</b>owed from earlier days
                <span className="block text-[12px] font-normal opacity-85">see People who owe you</span>
              </span>
            </div>
          </section>

          <div className="grid grid-cols-[1.4fr_1fr] gap-2.5">
            <button type="button" className="btn btn-lg rounded-pill bg-gold text-on-gold hover:bg-gold" onClick={() => setOpen({ kind: "book" })}>
              <Plus aria-hidden="true" /> Add booking
            </button>
            <Link href="/app/redeem" className="btn btn-secondary btn-lg rounded-pill">
              <ScanLine aria-hidden="true" /> Check a code
            </Link>
          </div>
        </div>

        {/* 2. Your day: everyone today, booked or walk-in, in time order, each with one next step. */}
        <section className="grid gap-2.5 lg:col-start-1 lg:row-span-2 lg:row-start-1" aria-labelledby="t-day">
          <div className="flex items-center justify-between gap-2">
            <h2 id="t-day" className="text-title">
              Your day
            </h2>
            <Link href="/app/bookings#month" className="text-label inline-flex min-h-11 items-center gap-1 text-brand">
              <CalendarDays size={16} aria-hidden="true" /> See my calendar
            </Link>
          </div>
          {items.length > 0 && (
            <p className="text-caption -mt-2 text-ink-muted">
              {notDone.length ? `${notDone.length} still to come or pay` : "Everyone is done for today"}
              {items.length - notDone.length ? ` · ${items.length - notDone.length} done` : ""}
            </p>
          )}
          {items.length === 0 && (
            <div className="grid gap-3 rounded-card border border-dashed border-line-strong bg-surface-raised p-4">
              <p className="text-body">No one today yet. When clients book on your page, or you add a booking, they show up here.</p>
              {d.demo && (
                <button type="button" className="btn btn-secondary justify-self-start rounded-pill" disabled={pending} onClick={() => run(() => sampleDayAction())}>
                  {pending ? <Loader2 className="animate-spin" aria-hidden="true" /> : <Sparkles aria-hidden="true" />} Add a sample day (demo)
                </button>
              )}
            </div>
          )}
          {items.map((x) => (
            <DayRow
              key={x.key}
              x={x}
              rewards={x.phone && x.bookingId && !x.saleId ? d.rewards[x.phone]?.filter((r) => !(r.slot === "birthday" && r.reward.kind === "own" && x.state === "paidfull" && !x.free)) : undefined}
              businessName={d.businessName}
              onTake={() => setOpen({ kind: "take", x })}
              onAdd={() => setOpen({ kind: "add", x })}
              onRemind={() => {
                const a = d.appts.find((y) => y.id === x.bookingId);
                if (a) setOpen({ kind: "remind", appt: a });
              }}
              onDone={said}
              onFinished={doneWith(x)}
              onKeepApart={keepApart}
              nextVisit={x.state === "done" ? nextVisitHref(x) : undefined}
              who={whoFor(x)}
              look={x.bookingId && x.state !== "done" && x.state !== "noshow" && d.looks?.includes(x.bookingId) ? <LookPhoto bookingId={x.bookingId} name={x.name.split(" ")[0]} /> : undefined}
              {...filesFor(x)}
              birthday={x.phone && !x.free && x.paidKobo > 0 && (x.state === "paidfull" || x.state === "done") ? d.rewards[x.phone]?.find((r) => r.slot === "birthday" && r.reward.kind === "own") : undefined}
              onAskBirthday={x.phone && d.askBirthday?.phones.includes(x.phone) ? () => setOpen({ kind: "birthday", x }) : undefined}
            />
          ))}
          {fullDay}
          {earlierItems.length > 0 && (
            // Came in on an earlier day and never finished: they wait here instead of vanishing.
            <div className="mt-3 grid gap-2.5" aria-labelledby="t-earlier">
              <h2 id="t-earlier" className="text-title">
                Not finished from earlier days
              </h2>
              <p className="text-caption -mt-1.5 text-ink-muted">They came in, but the visit isn&apos;t closed. Close each one: say what they paid and when. Money paid before today stays on the day it was paid.</p>
              {earlierItems.map((x) => (
                <DayRow key={x.key} x={{ ...x, earlier: true }} businessName={d.businessName} onTake={() => setOpen({ kind: "close", x })} onAdd={() => undefined} onRemind={() => undefined} onDone={said} who={whoFor(x)} />
              ))}
            </div>
          )}
        </section>

        <div className="grid gap-5 lg:col-start-2">
          {/* 3. People who owe you: today's and earlier days', each with Take payment. */}
          <section className="grid gap-2.5" aria-labelledby="t-owed">
            <div className="flex items-baseline justify-between">
              <h2 id="t-owed" className="text-title">
                People who owe you
              </h2>
              <b className="text-code">{naira(owedTotal)}</b>
            </div>
            <div className="divide-y divide-line rounded-card border border-line bg-surface-raised">
              {d.owed.length === 0 && <p className="text-body px-4 py-3.5 text-ink-muted">Nobody owes you money.</p>}
              {(allOwed ? d.owed : d.owed.slice(0, 3)).map((o, i) => (
                <div key={o.saleId} className="flex flex-wrap items-center justify-between gap-2 px-4 py-3">
                  <button type="button" className="min-w-0 text-left" onClick={() => setOpen({ kind: "take", x: owedItem(o) })}>
                    <b>{o.name}</b>
                    <span className="text-caption block text-ink-muted">
                      {o.item} · since {o.since}
                    </span>
                    {o.linkKobo ? (
                      <span className="text-caption mt-1 inline-flex items-center gap-1 font-semibold text-gold-text">
                        <Link2 size={12} aria-hidden="true" /> Payment link sent · {naira(o.linkKobo)}
                      </span>
                    ) : null}
                  </button>
                  <span className="flex items-center gap-2">
                    <b className="text-code">{naira(o.owedKobo)}</b>
                    <button type="button" className={ACT} onClick={() => setOpen({ kind: "remindOwed", i })}>
                      <Send size={16} aria-hidden="true" /> Remind
                    </button>
                    <button type="button" className={ACT_MAIN} onClick={() => setOpen({ kind: "take", x: owedItem(o) })}>
                      Take payment
                    </button>
                  </span>
                </div>
              ))}
              {d.owed.length > 3 && (
                <button type="button" className="text-label min-h-12 w-full px-4 text-left text-brand" onClick={() => setAllOwed(!allOwed)}>
                  {allOwed ? "Show fewer" : `See all ${d.owed.length}`}
                </button>
              )}
            </div>
          </section>

          <Link href="/app/bookings" className="flex min-h-14 items-center gap-3 rounded-card border border-line bg-surface-raised px-4 active:bg-surface-sunken">
            <CalendarDays size={20} className="text-ink-muted" aria-hidden="true" />
            <span className="min-w-0 flex-1">
              <span className="text-body block font-semibold">
                Tomorrow: {d.tomorrow.count} {d.tomorrow.count === 1 ? "client" : "clients"}
              </span>
              {d.tomorrow.first && <span className="text-caption text-ink-muted">First one: {d.tomorrow.first}</span>}
            </span>
            <ChevronRight size={18} className="text-ink-muted" aria-hidden="true" />
          </Link>

          {/* End of day: today's bills, what came in by how, and what was spent, in one place. */}
          <button type="button" onClick={() => setOpen({ kind: "end" })} className="flex min-h-15 items-center gap-3 rounded-card border border-line bg-surface-raised px-4 py-3 text-left active:bg-surface-sunken">
            <Moon size={20} className="text-ink-muted" aria-hidden="true" />
            <span className="min-w-0 flex-1">
              <span className="text-body block font-semibold">End of day</span>
              <span className="text-caption text-ink-muted">
                {notDone.length ? `${notDone.length} not finished yet · ` : ""}today&apos;s bills, what came in, what you spent
              </span>
            </span>
            <ChevronRight size={18} className="text-ink-muted" aria-hidden="true" />
          </button>
        </div>
      </div>

      {toast && (
        <div role="status" className="fixed inset-x-4 bottom-24 z-50 mx-auto grid max-w-md gap-2 rounded-card bg-ink px-4 py-3 text-surface-raised shadow-raised lg:bottom-8">
          <div className="flex items-center gap-2.5">
            <CircleCheck size={20} className="shrink-0 text-success" aria-hidden="true" />
            <span className="text-body flex-1">{toast.message}</span>
            <button type="button" className="text-label min-h-11 px-2 opacity-80" onClick={() => setToast(null)}>
              OK
            </button>
          </div>
          {toast.next && (
            <Link href={toast.next.href} className="btn btn-lg w-full bg-surface-raised text-ink" onClick={() => setToast(null)}>
              {toast.next.label}
            </Link>
          )}
        </div>
      )}

      {open?.kind === "close" && <CloseVisitSheet x={open.x} onClose={() => setOpen(null)} onDone={(m) => (setOpen(null), said(m))} />}
      {open?.kind === "take" && <TakeSheet x={open.x} businessName={d.businessName} payLinks={d.payLinks} rewards={open.x.phone && open.x.bookingId && !open.x.saleId ? d.rewards[open.x.phone] : undefined} onClose={() => setOpen(null)} onDone={doneWith(open.x)} />}
      {open?.kind === "add" && <AddSheet x={open.x} services={d.services.map((s) => ({ label: s.label, naira: s.naira }))} onClose={() => setOpen(null)} onDone={(m) => said(m)} onTake={open.x.state === "left" || open.x.state === "noprice" ? () => setOpen({ kind: "take", x: open.x }) : undefined} />}
      {open?.kind === "files" && d.files && (
        <SendFiles key={open.appt.id} booking={{ id: open.appt.id, name: open.appt.first, what: open.appt.service, phone: open.appt.phone, online: !!open.appt.online }} business={d.files.business} onClose={() => (setOpen(null), router.refresh())} />
      )}
      {open?.kind === "birthday" && open.x.phone && <AskBirthday name={open.x.name} phone={open.x.phone} reward={d.askBirthday?.reward} onClose={() => setOpen(null)} onDone={(m) => said(m)} />}
      {open?.kind === "end" && <EndOfDaySheet d={d} items={items} onTake={(x) => setOpen({ kind: "take", x })} onSpent={(k) => setOpen({ kind: "expense", expense: k })} onClose={() => setOpen(null)} />}
      {open?.kind === "remind" && (
        <RemindSheet
          first={open.appt.first}
          phone={open.appt.phone}
          text={reminderText("visit", { first: open.appt.first, business: d.businessName, time: open.appt.time, item: open.appt.service, dueKobo: open.appt.package ? open.appt.package.dueKobo : open.appt.dueKobo, home: open.appt.homeArea })}
          onClose={() => setOpen(null)}
        />
      )}
      {open?.kind === "remindOwed" && d.owed[open.i] && (
        <RemindSheet
          first={d.owed[open.i].name}
          phone={d.owed[open.i].phone}
          text={reminderText("balance", { first: d.owed[open.i].name, business: d.businessName, dueKobo: d.owed[open.i].owedKobo })}
          onClose={() => setOpen(null)}
        />
      )}
      {open?.kind === "book" && <BookSheet packages={d.packages} startNow={open.now} services={d.services} customers={d.customers} friendThanks={d.friendThanks ?? null} owed={d.owed} upcoming={d.upcoming} businessName={d.businessName} payLinks={d.payLinks} onClose={() => setOpen(null)} onDone={said} />}
      {open?.kind === "expense" && <ExpenseSheet kind={open.expense} onClose={() => setOpen(null)} />}
    </div>
  );
}

const first = (name: string) => name.trim().split(/\s+/)[0] || name;
const APART_KEY = "tikka.today.apart";
const noSubscribe = () => () => undefined;
function readIds(raw: string): string[] {
  try {
    const v = JSON.parse(raw);
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : [];
  } catch {
    return [];
  }
}

/** Everyone today as one list (bookings and walk-ins), each in one plain state, in time order. */
function dayItems(d: TodayData, apart: Set<string> = new Set()): DayItem[] {
  const out = apptItems(d.appts);
  for (const w of d.walkIns) {
    // A payment that may be for their booking sits on that booking's card, not as a second visit.
    const owner = w.forBooking && !apart.has(w.id) ? out.find((x) => x.bookingId === w.forBooking && !x.stray) : undefined;
    if (owner) {
      owner.stray = { saleId: w.id, kobo: w.paidKobo, method: w.method, item: w.item };
      continue;
    }
    const left = Math.max(0, w.owedKobo);
    out.push({ key: w.id, kind: "walkin", at: w.at, time: w.time, name: w.name, phone: w.phone, what: w.item, saleId: w.id, linkKobo: w.linkKobo, state: left > 0 ? "left" : "done", totalKobo: w.paidKobo + left, paidKobo: w.paidKobo, leftKobo: left, depositKobo: 0, depositCounts: true, packageUsed: w.packageUsed });
  }
  return out.sort((x, y) => x.at.localeCompare(y.at));
}

/** Bookings as cards: today's, or earlier days' that came in and aren't finished. */
function apptItems(appts: TodayAppt[]): DayItem[] {
  const out: DayItem[] = [];
  for (const a of appts) {
    if (a.status === "cancelled" || a.status === "held") continue;
    const deposit = a.depositKobo;
    const counted = a.depositCounts ? deposit : 0;
    const what = a.detail ? `${a.service}, ${a.detail.toLowerCase()}` : a.service;
    const base = { key: a.id, kind: "booking" as const, at: a.at, time: a.time, name: a.first, phone: a.phone, what, homeArea: a.homeArea, bookingId: a.id, depositKobo: deposit, depositCounts: a.depositCounts, viewToken: a.viewToken, tikkaOffKobo: a.tikkaOffKobo, free: a.free, maybeFree: a.maybeFree, codeToCheck: a.codeToCheck, paidNote: a.paidNote, package: a.package, packageUsed: a.packageUsed };
    if (a.status === "no_show") {
      out.push({ ...base, state: "noshow", totalKobo: a.priceKobo, paidKobo: counted, leftKobo: 0 });
    } else if (a.paid) {
      const left = Math.max(0, a.paid.owedKobo);
      const paid = a.paid.kobo + counted;
      // Its sale says what was had, with anything added on the day ("Soft glam + Lashes").
      out.push({ ...base, what: a.paid.item || what, saleId: a.paid.saleId, linkKobo: a.paid.linkKobo, state: left > 0 ? "left" : "done", totalKobo: paid + left, paidKobo: paid, leftKobo: left });
    } else if (a.priceKobo == null) {
      out.push({ ...base, state: a.status === "booked" ? "coming" : "noprice", totalKobo: null, paidKobo: deposit, leftKobo: 0 });
    } else {
      const left = a.dueKobo;
      out.push({ ...base, state: a.status === "booked" ? "coming" : left > 0 ? "left" : "paidfull", totalKobo: a.priceKobo, paidKobo: deposit, leftKobo: left });
    }
  }
  return out;
}

/** Someone under People who owe you, as a card the Take payment sheet understands. */
function owedItem(o: TodayData["owed"][number]): DayItem {
  return { key: o.saleId, kind: "walkin", at: "", time: "", name: o.name, phone: o.phone, what: o.item, saleId: o.saleId, linkKobo: o.linkKobo, state: "left", totalKobo: o.totalKobo, paidKobo: o.paidKobo, leftKobo: o.owedKobo, depositKobo: 0, depositCounts: true };
}

/** End of day: who isn't finished, today's bills, what came in by how, and anything spent. */
function EndOfDaySheet({ d, items, onTake, onSpent, onClose }: { d: TodayData; items: DayItem[]; onTake: (x: DayItem) => void; onSpent: (k: ExpenseKind) => void; onClose: () => void }) {
  const waiting = items.filter((x) => !(x.package && x.state !== "coming") && (x.state === "left" || x.state === "noprice" || x.state === "paidfull"));
  const packaged = items.filter((x) => x.package && (x.state === "left" || x.state === "noprice" || x.state === "paidfull"));
  const coming = items.filter((x) => x.state === "coming");
  return (
    <Sheet title="End of day" onClose={onClose}>
      {waiting.length > 0 ? (
        <div className="grid gap-2">
          <b className="text-[15px]">Not finished yet</b>
          {waiting.map((x) => (
            <button key={x.key} type="button" onClick={() => onTake(x)} className="flex min-h-14 items-center justify-between gap-3 rounded-md border-2 border-line px-4 py-2 text-left">
              <span className="min-w-0">
                <b className="block">{x.name}</b>
                <span className="text-caption text-ink-muted">{stateLine(x)}</span>
              </span>
              <span className="text-label shrink-0 text-brand">{x.state === "paidfull" ? "Finish →" : "Take payment →"}</span>
            </button>
          ))}
        </div>
      ) : packaged.length > 0 ? null : (
        <p className="text-body flex items-center gap-2 rounded-md bg-success-soft px-4 py-3">
          <CircleCheck size={20} className="text-success" aria-hidden="true" /> Everyone who came today is finished.
        </p>
      )}
      {packaged.length > 0 && (
        <p className="text-body rounded-md bg-gold-soft px-4 py-3">
          {packaged.map((x) => first(x.name)).join(", ")} {packaged.length === 1 ? "has" : "have"} prepaid visits. Tap Use a prepaid visit on Your day.
        </p>
      )}
      {coming.length > 0 && <p className="text-caption text-ink-muted">Still coming or didn&apos;t show up: {coming.map((x) => first(x.name)).join(", ")}. Mark them on Your day.</p>}

      <div className="grid gap-2 rounded-md border border-line px-4 py-3">
        <b className="text-[15px]">Today&apos;s bills</b>
        {d.bills.length === 0 ? (
          <p className="text-caption text-ink-muted">No clients today.</p>
        ) : (
          <ul className="grid gap-2">
            {d.bills.map((x) => (
              <li key={x.id} className="flex items-start justify-between gap-3">
                <span className="min-w-0">
                  <b className="block truncate">{x.name}</b>
                  <span className="text-caption block truncate text-ink-muted">{x.item}</span>
                </span>
                <span className="text-caption shrink-0 text-right">
                  <span className="block font-mono">
                    {x.free ? "Their free reward" : x.package ? "Prepaid visit" : `${x.totalKobo === null ? "No price" : naira(x.totalKobo)} · paid ${naira(x.paidKobo)}`}
                  </span>
                  {x.leftKobo > 0 ? <b className="text-gold-text">{naira(x.leftKobo)} still to pay</b> : x.package || x.free ? <span className="text-success">Nothing to pay</span> : x.totalKobo !== null ? <span className="text-success">Paid in full</span> : null}
                </span>
              </li>
            ))}
          </ul>
        )}
        <div className="grid gap-1 border-t border-line pt-2">
          <p className="flex justify-between text-[15px]">
            <b>Came in today</b>
            <b className="font-mono">{naira(d.takenTodayKobo)}</b>
          </p>
          {(Object.entries(d.takenBy) as [TakenHow, number][]).map(([how, kobo]) => (
            <p key={how} className="text-caption flex justify-between text-ink-muted">
              <span>{how === "pay_link" ? "Payment link" : TAKEN_LABEL[how]}</span>
              <span className="font-mono">{naira(kobo)}</span>
            </p>
          ))}
          <p className="text-caption mt-1 text-ink-muted">Deposits count on the day they were paid. Check this against your bank app and your cash.</p>
        </div>
      </div>

      <div>
        <b className="text-[15px]">Anything you spent today?</b>
        <div className="mt-2 flex flex-wrap gap-2">
          {(["Products", "Transport", "Data", "Light / fuel", "Other"] as ExpenseKind[]).map((k) => (
            <Chip key={k} on={false} onClick={() => onSpent(k)}>
              {k}
            </Chip>
          ))}
        </div>
      </div>
    </Sheet>
  );
}


function RemindSheet({ first, phone, text, onClose }: { first: string; phone?: string; text: string; onClose: () => void }) {
  const [msg, setMsg] = useState(text);
  const link = waLink(phone, msg);
  return (
    <Sheet title={`Remind ${first}`} onClose={onClose}>
      <p className="text-body text-ink-muted">This opens your own WhatsApp with the message ready. Change anything before you send it.</p>
      <textarea aria-label="Message" className="input h-auto min-h-32 py-3 leading-6" value={msg} onChange={(e) => setMsg(e.target.value)} />
      {link ? (
        <a href={link} target="_blank" rel="noreferrer" className="btn btn-lg w-full rounded-pill" onClick={onClose}>
          <Send aria-hidden="true" /> Open WhatsApp
        </a>
      ) : (
        <p className="text-body text-ink-muted">There&apos;s no number for {first}. Copy the message and send it yourself.</p>
      )}
    </Sheet>
  );
}

/** "₦8,000" from naira. */
const nn = (n: number) => `₦${Math.round(n).toLocaleString("en-NG")}`;

/**
 * Add booking on Today (replaces New sale, 5 Dec 2026): owners mixed up New sale and Add booking and
 * made two visits for one customer. First "When?": later opens Calendar's Add booking; "They're here
 * now" goes on here: what (a service, its choice, or Something else), who, then a check that they
 * aren't already booked (add to that booking instead) or owing (add to that bill), then how they paid.
 * Saved as one booking, marked Arrived (hereNowAction()).
 */
function BookSheet({ packages, services, customers, friendThanks, owed, upcoming, businessName, payLinks, startNow = false, onClose, onDone }: { packages: TodayData["packages"]; startNow?: boolean; friendThanks: string | null; services: TodayData["services"]; customers: TodayData["customers"]; owed: TodayData["owed"]; upcoming: TodayData["upcoming"]; businessName: string; payLinks: boolean; onClose: () => void; onDone: (message: string) => void }) {
  const router = useRouter();
  const [now, setNow] = useState(startNow);
  const [svc, setSvc] = useState<{ label: string; naira: number; id?: string; choice?: BookingChoice; other?: boolean } | null>(null);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [picked, setPicked] = useState(false);
  // A new customer another customer sent (loyalty's thank-you for friends).
  const [sentBy, setSentBy] = useState<{ name: string; phone: string } | null>(null);
  const [askName, setAskName] = useState(true);
  const [paid, setPaid] = useState(0);
  // The price, each when it's a group: total × people is the bill.
  const [total, setTotal] = useState(0);
  const [newTotal, setNewTotal] = useState(false);
  const [people, setPeople] = useState(1);
  const [method, setMethod] = useState<PayMethod | "later">("cash");
  const [pending, start] = useTransition();
  const [link, setLink] = useState<{ url: string; kobo: number } | null>(null);
  const [error, setError] = useState("");
  // "Something else": an extra, a product, anything not on the list, with its own words and price.
  const [other, setOther] = useState(false);
  const [otherLabel, setOtherLabel] = useState("");
  const [otherNaira, setOtherNaira] = useState(0);
  // A service priced by option, hour, item or person: which one and how many, then the price.
  const [asking, setAsking] = useState<ServiceItem | null>(null);
  const [askingId, setAskingId] = useState<string | undefined>(undefined);
  const [choice, setChoice] = useState<BookingChoice>({});
  // Already booked: add to that booking? false: not answered; true: a separate visit.
  const [separate, setSeparate] = useState(false);
  const booked = phoneKey(phone) ? upcoming.find((u) => phoneKey(u.phone) === phoneKey(phone)) : undefined;
  // They already owe something: add this to it rather than a second bill. undefined: not asked; null: separate.
  const [into, setInto] = useState<TodayData["owed"][number] | null | undefined>(undefined);
  const owing = phoneKey(phone) ? owed.find((o) => phoneKey(o.phone) === phoneKey(phone)) : undefined;
  // One name per number: a known number typed with another name asks which.
  const oneName = useOneName(picked ? [] : customers, name, phone, setName);
  const first = name.trim().split(/\s+/)[0] ?? "";
  // They have a package for this service: use a visit instead of taking money.
  const pack = svc && phoneKey(phone) ? packages.find((p) => p.phone === phoneKey(phone) && svc.label.toLowerCase().startsWith(p.service.toLowerCase())) : undefined;
  const [notPack, setNotPack] = useState(false);
  const pick = (v: NonNullable<typeof svc>) => {
    setSvc(v);
    setTotal(v.naira);
    setPaid(v.naira);
  };

  if (!now)
    return (
      <Sheet title="Add booking" onClose={onClose}>
        <WhenComing
          onNow={() => setNow(true)}
          onLater={() => {
            // Close this sheet first: Today stays alive in the background and its sheet would stay open.
            onClose();
            router.push("/app/bookings?add=1");
          }}
        />
      </Sheet>
    );
  if (link && svc) {
    return (
      <Sheet title="Your payment link is ready" onClose={onClose}>
        <PayLinkReady url={link.url} message={payLinkMessage(first, link.kobo, businessName, svc.label, link.url)} amountKobo={link.kobo} note={svc.label} first={first} phone={phone || undefined} />
      </Sheet>
    );
  }
  if (!svc && other)
    return (
      <Sheet title="Something else" onClose={onClose}>
        <label className="grid gap-1.5">
          <span className="text-label">What is it?</span>
          <input className="input h-12" value={otherLabel} maxLength={60} placeholder="e.g. Extra lashes, Hair oil" onChange={(e) => setOtherLabel(e.target.value)} autoComplete="off" />
        </label>
        <div>
          <label htmlFor="s-other" className="text-label mb-1.5 block">
            How much is it?
          </label>
          <NairaInput id="s-other" value={otherNaira} onChange={setOtherNaira} label="Price" />
        </div>
        <button type="button" className="btn btn-lg w-full rounded-pill" disabled={otherLabel.trim().length < 2 || !(otherNaira > 0)} onClick={() => pick({ label: otherLabel.trim(), naira: Math.round(otherNaira), other: true })}>
          Next
        </button>
        <button type="button" className="text-label min-h-11 justify-self-start text-ink-muted underline underline-offset-4" onClick={() => setOther(false)}>
          Back to your services
        </button>
      </Sheet>
    );
  if (!svc && asking)
    return (
      <Sheet title={asking.name} onClose={onClose}>
        <ChoicePicker service={asking} choice={choice} onChange={setChoice} />
        <button
          type="button"
          className="btn btn-lg w-full rounded-pill"
          onClick={() => {
            const p = priceBooking(asking, choice, 0, undefined);
            pick({ label: choiceLabel(asking, p), naira: p.totalNaira, id: askingId, choice });
          }}
        >
          Next
        </button>
        <button type="button" className="text-label min-h-11 justify-self-start text-ink-muted underline underline-offset-4" onClick={() => setAsking(null)}>
          Back to your services
        </button>
      </Sheet>
    );
  if (!svc)
    return (
      <Sheet title="They're here now" onClose={onClose}>
        <p className="text-body text-ink-muted">What are they having?</p>
        <div className="divide-y divide-line rounded-card border border-line bg-surface-raised">
          {services.map((s) => (
            <button
              key={s.id ?? s.label}
              type="button"
              className="flex min-h-14 w-full items-center justify-between gap-3 px-4 text-left active:bg-surface-sunken"
              onClick={() => {
                if (s.item) return (setChoice({}), setAskingId(s.id), setAsking(s.item));
                pick({ label: s.label, naira: s.naira, id: s.id });
              }}
            >
              <span className="font-semibold">{s.label}</span>
              <b className="text-code">{s.item ? priceText(s.item) : nn(s.naira)}</b>
            </button>
          ))}
          <button type="button" className="flex min-h-14 w-full items-center gap-3 px-4 text-left active:bg-surface-sunken" onClick={() => setOther(true)}>
            <Plus size={18} className="text-ink-muted" aria-hidden="true" />
            <span>
              <span className="block font-semibold">Something else</span>
              <span className="text-caption text-ink-muted">A product, an extra, anything not on your list</span>
            </span>
          </button>
        </div>
      </Sheet>
    );
  if (askName)
    return (
      <Sheet title="Who is it?" onClose={onClose}>
        <p className="text-body text-ink-muted">
          {svc.label} · {nn(svc.naira)}
        </p>
        <input
          aria-label="Name"
          className="input h-13 text-[17px]"
          value={name}
          onChange={(e) => {
            setName(e.target.value);
            if (picked) setPhone("");
            setPicked(false);
          }}
          placeholder="e.g. Ngozi"
          autoComplete="off"
        />
        {(() => {
          const t = name.trim().toLowerCase();
          const list = customers.filter((c) => matchesSearch(c, t)).slice(0, 6);
          const twice = repeatedNames(customers);
          return list.length ? (
            <div>
              <span className="text-caption mb-1.5 block text-ink-muted">{t ? "Is it one of your clients?" : "Your clients"}</span>
              <div className="flex flex-wrap gap-2">
                {list.map((c) => (
                  <Chip
                    key={c.phone}
                    on={picked && phone === c.phone}
                    onClick={() => {
                      setName(c.name);
                      setPhone(c.phone);
                      setPicked(true);
                    }}
                  >
                    {c.name}
                    {twice.has(c.name.trim().split(/\s+/)[0].toLowerCase()) && <span className="ml-1 font-mono text-xs font-normal opacity-80">{phoneTail(c.phone)}</span>}
                  </Chip>
                ))}
              </div>
            </div>
          ) : null;
        })()}
        {!picked && (
          <div>
            <input aria-label="Their WhatsApp number" className="input h-12" value={phone} onChange={(e) => (setPhone(e.target.value), oneName.fillFrom(e.target.value))} inputMode="tel" placeholder="Their WhatsApp number" autoComplete="off" />
            <p className="text-caption mt-1.5 text-ink-muted">
              {phone.trim() && !phoneKey(phone) ? PHONE_HINT : "Like 0803 123 4567. For receipts, reminders and your next offer."}
            </p>
          </div>
        )}
        {oneName.ui}
        {friendThanks && !picked && phoneKey(phone) && !customers.some((c) => phoneKey(c.phone) === phoneKey(phone)) && (
          <WhoSentThem customers={customers} friendPhone={phone} thanks={friendThanks} value={sentBy} onChange={setSentBy} />
        )}
        <button type="button" className="btn btn-lg w-full rounded-pill" disabled={name.trim().length < 2 || !phoneKey(phone) || oneName.waiting} onClick={() => setAskName(false)}>
          Next
        </button>
      </Sheet>
    );
  // Already booked (today or coming up): one visit, so add it to that booking.
  if (booked && !separate)
    return (
      <Sheet title={`${booked.name} is booked for ${booked.when}`} onClose={onClose}>
        <p className="text-body rounded-md bg-surface-sunken px-4 py-3">
          {booked.item}
          {booked.billText && <span className="text-caption mt-1 block text-ink-muted">{booked.billText}</span>}
        </p>
        <p className="text-body">
          Add {svc.label} ({nn(svc.naira)}) to that booking? Then it&apos;s one visit and one bill.
        </p>
        <button
          type="button"
          className="btn btn-lg w-full rounded-pill"
          disabled={pending}
          onClick={() =>
            start(async () => {
              setError("");
              const r = booked.saleId ? await addToSaleAction(booked.saleId, svc.label, svc.naira) : await addToBookingAction(booked.bookingId, svc.label, svc.naira);
              if (!r.ok) return setError(r.error);
              onDone(`Saved. ${svc.label} is on ${first}'s booking for ${booked.when}.${booked.today ? " Take the payment on their card below." : ""}`);
            })
          }
        >
          {pending ? <Loader2 className="animate-spin" aria-hidden="true" /> : <Plus aria-hidden="true" />} Add to that booking
        </button>
        <button type="button" className="btn btn-secondary btn-lg w-full rounded-pill" onClick={() => setSeparate(true)}>
          No, this is another visit
        </button>
        {error && (
          <p role="alert" className="text-caption text-danger">
            {error}
          </p>
        )}
      </Sheet>
    );
  if (pack && !notPack)
    return (
      <Sheet title={`${first} has prepaid visits`} onClose={onClose}>
        <p className="text-body rounded-md bg-surface-sunken px-4 py-3">
          {pack.title}
          <span className="text-caption mt-1 block text-ink-muted">
            {pack.left} of {pack.visits} left
          </span>
        </p>
        <button
          type="button"
          className="btn btn-lg w-full rounded-pill"
          disabled={pending}
          onClick={() =>
            start(async () => {
              setError("");
              const r = await countPackageVisitAction(pack.id, { name, phone }).catch(() => ({ ok: false as const, error: "That didn't work. Try again." }));
              if (!r.ok) return setError(r.error);
              onDone(r.message);
            })
          }
        >
          {pending && <Loader2 className="animate-spin" aria-hidden="true" />} Use a prepaid visit
        </button>
        <button type="button" className="btn btn-secondary btn-lg w-full rounded-pill" onClick={() => setNotPack(true)}>
          No, they&apos;re paying for this one
        </button>
        {error && (
          <p role="alert" className="text-caption text-danger">
            {error}
          </p>
        )}
      </Sheet>
    );
  if (owing && into === undefined)
    return (
      <Sheet title={`${owing.name} already owes ${naira(owing.owedKobo)}`} onClose={onClose}>
        <p className="text-body rounded-md bg-surface-sunken px-4 py-3">
          {owing.item}
          <span className="text-caption mt-1 block text-ink-muted">
            Total {naira(owing.totalKobo)} · paid {naira(owing.paidKobo)} · left {naira(owing.owedKobo)}
          </span>
        </p>
        <p className="text-body">
          Add {svc.label} ({nn(svc.naira)}) to it? Then it&apos;s one bill: {naira(owing.owedKobo + svc.naira * 100)} left to pay.
        </p>
        <button
          type="button"
          className="btn btn-lg w-full rounded-pill"
          onClick={() => {
            setInto(owing);
            setPaid(Math.round(owing.owedKobo / 100) + svc.naira);
          }}
        >
          Add to it
        </button>
        <button type="button" className="btn btn-secondary btn-lg w-full rounded-pill" onClick={() => setInto(null)}>
          Keep it separate
        </button>
      </Sheet>
    );
  const payChips = (
    <div className="flex flex-wrap gap-2" role="group" aria-label="How they paid">
      {(["cash", "transfer", "card", ...(payLinks ? ["pay_link"] : []), ...(into ? [] : ["later"])] as (PayMethod | "later")[]).map((m) => (
        <Chip key={m} on={method === m} onClick={() => setMethod(m)}>
          {m === "later" ? "They'll pay later" : m === "pay_link" ? "Send a payment link" : METHOD_LABEL[m]}
        </Chip>
      ))}
    </div>
  );
  const problem = error && (
    <p role="alert" className="text-caption text-danger">
      {error}
    </p>
  );
  if (into) {
    const left = Math.round(into.owedKobo / 100) + svc.naira;
    const label = `${into.item} + ${svc.label}`;
    const m = method === "later" ? "cash" : method;
    return (
      <Sheet title="How are they paying?" onClose={onClose}>
        <p className="text-body text-ink-muted">
          {into.name} · {label} · {naira(left * 100)} left
        </p>
        {payChips}
        <NairaInput id="s-into" value={paid} onChange={setPaid} label={m === "pay_link" ? "Payment link for" : "Amount paid"} />
        {paid < left && <p className="text-caption text-ink-muted">{naira((left - paid) * 100)} will stay under People who owe you.</p>}
        <button
          type="button"
          className="btn btn-lg w-full rounded-pill"
          disabled={pending || (m === "pay_link" && !paid)}
          onClick={() =>
            start(async () => {
              setError("");
              const a = await addToSaleAction(into.saleId, svc.label, svc.naira);
              if (!a.ok) return setError(a.error);
              if (m === "pay_link") {
                const r = await payLinkTodayAction({ saleId: into.saleId, linkNaira: paid, note: label.slice(0, 80) });
                if (!r.ok) return setError(r.error);
                setLink({ url: r.url, kobo: paid * 100 });
                router.refresh();
                return;
              }
              if (paid > 0) await payBalanceAction(into.saleId, paid, m);
              onDone(`Saved. ${svc.label} is on ${first}'s bill.${paid > 0 ? ` ${first} paid ${nn(paid)} by ${METHOD_LABEL[m].toLowerCase()}.` : ""}${paid >= left ? " Paid in full." : ` ${nn(left - paid)} left to pay.`}`);
            })
          }
        >
          {pending ? <Loader2 className="animate-spin" aria-hidden="true" /> : m === "pay_link" ? <Link2 aria-hidden="true" /> : <CircleCheck aria-hidden="true" />}{" "}
          {m === "pay_link" ? `Add it and make a ${nn(paid)} payment link` : "Add it and save"}
        </button>
        {problem}
      </Sheet>
    );
  }
  // A new visit, here now: one booking marked Arrived, with how they paid.
  // A group at an agreed price each (aso-ebi glam): one booking, "4 × ₦20,000 = ₦80,000". Services
  // priced per person already asked how many in their choices.
  const asksPeople = !services.find((x) => x.id && x.id === svc.id)?.item?.perPerson;
  const group = asksPeople ? people : 1;
  const whole = total * group;
  return (
    <Sheet title="How are they paying?" onClose={onClose}>
      <p className="text-body text-ink-muted">
        {name.trim()} · {svc.label} · {group > 1 ? groupSum(group, total * 100) : nn(total)}{" "}
        {!newTotal && (
          <button type="button" className="text-label min-h-11 text-brand underline underline-offset-4" onClick={() => setNewTotal(true)}>
            Different price?
          </button>
        )}
      </p>
      {newTotal && (
        <div>
          <label htmlFor="s-total" className="text-label mb-1.5 block">
            {group > 1 ? "The price you agreed, each" : "The price you agreed"}
          </label>
          <NairaInput id="s-total" value={total} onChange={(n) => (setTotal(n), setPaid(n * group))} label="Agreed price" />
        </div>
      )}
      {asksPeople && <PeopleField people={people} onChange={(n) => (setPeople(n), setPaid(total * n))} eachKobo={total * 100} />}
      {payChips}
      {method !== "later" && <NairaInput id="s-paid" value={paid} onChange={setPaid} label={method === "pay_link" ? "Payment link for" : "Amount paid"} />}
      <p className="text-caption text-ink-muted">
        {method === "later"
          ? `${first} shows on Your day with ${nn(whole)} to pay.`
          : method === "pay_link"
            ? `They pay on their phone. It shows on Your day until they do${paid < whole ? `, and ${nn(whole - paid)} stays to pay after` : ""}.`
            : paid < whole
              ? `${nn(whole - paid)} will stay to pay on Your day.`
              : "Paid in full."}
      </p>
      <button
        type="button"
        className="btn btn-lg w-full rounded-pill"
        disabled={pending || (method === "pay_link" && !paid)}
        onClick={() =>
          start(async () => {
            setError("");
            const pay = method === "later" ? ({ how: "later" } as const) : method === "pay_link" ? ({ how: "link", linkNaira: paid } as const) : ({ how: method, paidNaira: paid } as const);
            const r = await hereNowAction({ serviceId: svc.id, choice: svc.choice, other: svc.id ? undefined : { label: svc.label, naira: total }, item: svc.label, totalNaira: total, people: group, name: name.trim(), phone, pay, sentBy: sentBy && !picked ? sentBy.phone : undefined });
            if (!r.ok) return setError(r.error);
            if (r.url) {
              setLink({ url: r.url, kobo: paid * 100 });
              router.refresh();
              return;
            }
            const m = method;
            onDone(
              m === "later" || !(paid > 0)
                ? `Saved. ${first} is here for ${svc.label}${group > 1 ? `, ${group} people` : ""}. ${nn(whole)} to pay.`
                : `Saved. ${first} paid ${nn(Math.min(paid, whole))} by ${METHOD_LABEL[m as PayMethod].toLowerCase()}.${paid >= whole ? " Paid in full." : ` ${nn(whole - paid)} left to pay.`}`,
            );
          })
        }
      >
        {pending ? <Loader2 className="animate-spin" aria-hidden="true" /> : method === "pay_link" ? <Link2 aria-hidden="true" /> : <CircleCheck aria-hidden="true" />}{" "}
        {method === "pay_link" ? `Make a ${nn(paid)} payment link` : "Save"}
      </button>
      {problem}
    </Sheet>
  );
}
