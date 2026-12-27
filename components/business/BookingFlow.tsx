"use client";

// NEW DIRECTION, stage 3 (docs/OWNER_JOURNEYS.md journeys 2 and 3, prototype
// design/prototypes/customer-booking.html): the customer books from the business page. Choices,
// extras, home service, a free time or a wedding date, the total and deposit, then the pass.
// Opens from every [data-book] link, like CalendarSheet. Real businesses book through book_time_v2()
// (docs/DB_MOVE.md step 2): the server's price and deposit are shown before Book, and a deposit goes
// to Paystack. Demo businesses price in the browser and pretend the payment.
// It wears the page's colours (lib/sheet-theme.ts), and from a Tikka's card ("Book a time to use it",
// ?tikka=) it opens by itself and books for that Tikka: before its use-by, no details, no deposit.

import { DepositStep } from "@/components/business/DepositStep";
import { LookPicker, type Look } from "@/components/looks/LookPicker";
import { wantsLook } from "@/lib/looks";
import { areaExample } from "@/lib/nigeria";
import { ArrowLeft, CalendarX, Check, ChevronLeft, ChevronRight, Loader2, Lock, Pencil, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { slotLabel } from "@/lib/booking";
import { EVENT_AHEAD_DAYS, freeDays, gapAfter, openRange, PROBLEM_TEXT, watInstant, watParts, type BookingRules } from "@/lib/bookings";
import { MAX_PEOPLE, priceBooking, type DepositRule } from "@/lib/booking-price";
import type { SheetTheme } from "@/lib/sheet-theme";
import { atOfferPrice, offerDay, type FlowOffer } from "@/lib/price-offers";
import { BudgetAsk } from "./BudgetAsk";
import type { ServiceItem, TravelReach, WorkPlace } from "@/lib/types";
import { feeWords, zoneFee, zoneOptions, type TravelZone, type TravelZones } from "@/lib/travel";
import { clampQty, countText, perText, unitRange, unitWord } from "@/lib/units";
import { groupAnchor, needsPrice, priceText, QUOTE_PRICE, servicesByGroup } from "@/lib/page";
import { noShowNotice } from "@/lib/no-show";
import { choosersFor, daysFor, firstChoice, type Chooser } from "@/lib/staff-calendar";

export interface FlowBusiness {
  slug: string;
  name: string;
  workPlace: WorkPlace;
  travelFee: number;
  reach: string;
  /** The business's city: the example under the customer's area ("e.g. Lekki"), and its travel zones' words. */
  city?: string;
  state?: string;
  /** Travel in zones (lib/travel.ts); absent: from travelReach. */
  travelZones?: TravelZones;
  travelReach?: TravelReach;
  address: string;
  rules: string[];
  deposit?: DepositRule;
  /** Gap time: kept free after a booking (and extra after a home visit), so free times leave room for it. */
  gapMinutes?: number;
  homeGapMinutes?: number;
  /** A real business: the server prices the booking (price_booking()) and the deposit is paid on Paystack. */
  live?: boolean;
  /** "ID checked by Tikka" (businesses.id_checked): shown beside the deposit before paying. */
  idChecked?: boolean;
}

/** price_booking()'s answer, in kobo. */
interface ServerPrice {
  totalKobo: number;
  depositKobo: number;
  depositCounts: boolean;
  minutes: number;
  /** They missed bookings here before (no-show protection): the deposit is the full price. */
  full?: boolean;
  /** The booking fee the customer pays on top of the deposit (lib/fees.ts); 0 when it's off. */
  feeKobo?: number;
  /** They may pay the whole price now instead of the deposit (0: only the deposit), and its fee. */
  fullKobo?: number;
  fullFeeKobo?: number;
  /** Paid by transfer to the business: no email, no fee, the pass shows the account. */
  payBy?: "transfer" | "paystack" | null;
  /** A visit from their package covers this much: no deposit. */
  packageKobo?: number;
}

/** "Book a time to use it": the claimer's Tikka, read on the server (getTikkaForBooking). */
export interface FlowTikka {
  token: string;
  name: string;
  /** The last WAT day it can be used, "2026-12-03". */
  until: string;
  reward: string;
  booking?: { token: string; startsAt: string; service: string };
}

/** Opened from a customer's prepaid package (packageForSheet()): their name, never their number. */
export interface FlowPackage {
  token: string;
  name: string;
  serviceId: string;
  option?: number;
  until: string;
  worthKobo: number;
}

type Step = "option" | "qty" | "place" | "time" | "date" | "call" | "people" | "extras" | "details" | "review" | "pay";
const CALL_TIMES = [300, 330, 360, 390, 420, 450, 480, 540, 600];
const naira = (n: number) => "₦" + Math.round(n).toLocaleString("en-NG");
const DOW = ["S", "M", "T", "W", "T", "F", "S"];
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

function stepsFor(s: ServiceItem, b: FlowBusiness, forTikka = false, pack?: Pick<FlowPackage, "option"> | null, offer?: FlowOffer | null): Step[] {
  const out: Step[] = [];
  if (s.eventDay) out.push("date", "call");
  if (s.options && s.options.length > 1 && !s.perPerson && pack?.option === undefined && offer?.option === undefined) out.push("option");
  // Per hour or per item: how many, after the choice that sets the price for one.
  if (s.unit && !s.perPerson && !s.eventDay) out.push("qty");
  // A Tikka is used at the shop, so it never asks where.
  if (b.workPlace !== "shop" && !forTikka) out.push("place");
  if (s.perPerson) out.push("people");
  if (!s.eventDay) out.push("time");
  if (s.extras?.length) out.push("extras");
  // A Tikka booking: name and number come from the claim, and it never takes a deposit. A real
  // business's deposit is paid on Paystack's own page, so there's no pretend pay step.
  // With a Tikka, details only asks the service's questions (when it has any).
  const tikkaSteps: Step[] = s.questions?.length ? ["details", "review"] : ["review"];
  out.push(...(forTikka || pack ? tikkaSteps : b.live ? (["details", "review"] as const) : (["details", "review", "pay"] as const)));
  return out;
}

const dayKeyOf = (y: number, m: number, d: number) => `${y}-${String(m + 1).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
const untilDay = (key: string) => new Date(`${key}T12:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
const longDay = (key: string) => new Date(`${key}T12:00:00Z`).toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" });

/** The open day, brought into view once in the row of days. */
const showDay = (el: HTMLButtonElement | null) => {
  const row = el?.parentElement;
  if (el && row && (el.offsetLeft < row.scrollLeft || el.offsetLeft + el.offsetWidth > row.scrollLeft + row.clientWidth)) row.scrollLeft = el.offsetLeft - 16;
};

export function BookingFlow({
  business: b,
  services,
  theme,
  tikka,
  pack: packLink,
  via,
  quotes = [],
  offer: offerLink,
  budget = [],
}: {
  business: FlowBusiness;
  services: ServiceItem[];
  /** Services priced by quote: listed with the rest under a general Book, they open Get a quote. */
  quotes?: ServiceItem[];
  theme: SheetTheme;
  tikka?: FlowTikka;
  /** "Book a visit" from their package link. Another service on the page books the usual way. */
  pack?: FlowPackage;
  /** A price the owner agreed with this client (lib/price-offers.ts), from its link. */
  offer?: FlowOffer;
  /** Services that take a client's budget: "Working with a budget?" sits by the total. */
  budget?: string[];
  /** Opened from Tikka's listing page: the booking records that Tikka found it. */
  via?: "search";
}) {
  const ref = useRef<HTMLDialogElement>(null);
  // Bring a friend: what this visitor gets from the customer who sent them (FriendWelcome keeps it).
  const [friendWelcome, setFriendWelcome] = useState<{ from: string; welcome: string } | null>(null);
  useEffect(() => {
    const read = () => {
      try {
        const v = sessionStorage.getItem(`tikka-ref-welcome:${b.slug}`);
        if (v) setFriendWelcome(JSON.parse(v));
      } catch {
        // nothing to show
      }
    };
    read();
    window.addEventListener("tikka-friend-welcome", read);
    return () => window.removeEventListener("tikka-friend-welcome", read);
  }, [b.slug]);
  const router = useRouter();
  const [picked, setSvc] = useState<ServiceItem | null>(null);
  // Her agreed price, from its link or just now from BudgetSheet; only for its own service.
  const [offer, setOffer] = useState<FlowOffer | null>(null);
  const svc = useMemo(() => (picked && offer ? atOfferPrice(picked, offer) : picked), [picked, offer]);
  // The owner already has her name and number.
  const known = !!offer?.name;
  const [step, setStep] = useState<Step>("option");
  const [rules, setRules] = useState<BookingRules | null>(null);
  // Who they want, when the owner lets customers choose (docs/STAFF_CALENDARS.md); null is Anyone; undefined: not touched, so the owner.
  const [team, setTeam] = useState<Chooser[] | null>(null);
  const [personId, setPersonId] = useState<string | null | undefined>(undefined);
  const [option, setOption] = useState<number | null>(null);
  const [qty, setQty] = useState(1);
  const [home, setHome] = useState<boolean | null>(null);
  const [zone, setZone] = useState<TravelZone>("city");
  const [area, setArea] = useState("");
  const [address, setAddress] = useState("");
  const [people, setPeople] = useState<number[]>([]);
  const [extras, setExtras] = useState<number[]>([]);
  const [dayKey, setDayKey] = useState<string | null>(null);
  const [time, setTime] = useState<number | null>(null);
  const [monthOffset, setMonthOffset] = useState(0);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [note, setNote] = useState("");
  const [look, setLook] = useState<Look | null>(null);
  const [more, setMore] = useState(false);
  const [answers, setAnswers] = useState<string[]>([]);
  const [email, setEmail] = useState("");
  const [server, setServer] = useState<ServerPrice | null>(null);
  // No-show protection: this number missed bookings here, so it pays in full (the server says).
  const [full, setFull] = useState(false);
  // Demo: what a visit from this number's package covers (real businesses: the server's price says).
  const [demoCover, setDemoCover] = useState<number | null>(null);
  // "Pay it all now" instead of the deposit (real businesses, when the price fits their maximum).
  const [payAll, setPayAll] = useState(false);
  const [busy, setBusy] = useState(false);
  // "I accept the booking rules" (16 Dec 2026): ticked before they book or pay, so nobody is surprised later.
  const [accepted, setAccepted] = useState(false);
  const [error, setError] = useState("");
  const [waitlisted, setWaitlisted] = useState(false);
  // A general "Book" (not on one service): pick the service first, like a menu.
  const [picking, setPicking] = useState(false);

  function start(s: ServiceItem, o: FlowOffer | null = offerLink && offerLink.serviceId === s.id ? offerLink : offer?.serviceId === s.id ? offer : null) {
    const p = packLink?.serviceId === s.id ? packLink : null;
    setSvc(s);
    setOffer(o);
    if (o?.name) setName(o.name);
    setOption(p?.option !== undefined ? p.option : o?.option !== undefined ? o.option : s.options && s.options.length === 1 ? 0 : null);
    setQty(clampQty(s, undefined));
    setHome(b.workPlace === "home" ? true : b.workPlace === "shop" ? false : null);
    setPeople(s.options?.map((_, i) => (i === 0 ? 1 : 0)) ?? []);
    setExtras([]);
    setDayKey(null);
    setTime(null);
    setMonthOffset(0);
    setError("");
    setWaitlisted(false);
    setAnswers((s.questions ?? []).map(() => ""));
    setLook(null);
    setMore(false);
    setServer(null);
    setFull(false);
    setDemoCover(null);
    setPayAll(false);
    setPersonId(undefined);
    setStep(stepsFor(s, b, !!tikka, p, o)[0]);
    if (!ref.current?.open) ref.current?.showModal();
    void loadTimes().catch(() => setError("Couldn't load the free times. Check your connection."));
  }
  function loadTimes() {
    return fetch(`/api/book?slug=${encodeURIComponent(b.slug)}`, { cache: "no-store" })
      .then((r) => r.json())
      .then((d: { rules: BookingRules | null; people?: Chooser[] | null }) => {
        setRules(d.rules);
        setTeam(d.people ?? null);
      });
  }

  // From a Tikka's card: open straight away, on its booking if it has one, else on the only service
  // or the list to pick from.
  useEffect(() => {
    if (!tikka) return;
    const t = setTimeout(() => {
      if (!tikka.booking && services.length === 1) start(services[0]);
      else ref.current?.showModal();
    }, 0);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tikka?.token]);

  // From their package link: straight to picking a time for that service.
  useEffect(() => {
    const s = packLink && services.find((x) => x.id === packLink.serviceId);
    if (!s) return;
    const t = setTimeout(() => start(s), 0);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [packLink?.token]);

  // An agreed price: its link opens straight on it; BudgetSheet's yes does too ("tikka:offer"), and a
  // budget that covers the price books the usual way ("tikka:book").
  useEffect(() => {
    const open = (o: FlowOffer) => {
      const s = services.find((x) => x.id === o.serviceId);
      if (s) start(s, o);
    };
    const onOffer = (e: Event) => open((e as CustomEvent<FlowOffer>).detail);
    const onBook = (e: Event) => {
      const s = services.find((x) => x.id === (e as CustomEvent<string>).detail);
      if (s) start(s, null);
    };
    window.addEventListener("tikka:offer", onOffer);
    window.addEventListener("tikka:book", onBook);
    const t = offerLink ? setTimeout(() => open(offerLink), 0) : undefined;
    return () => {
      clearTimeout(t);
      window.removeEventListener("tikka:offer", onOffer);
      window.removeEventListener("tikka:book", onBook);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [services, offerLink?.token]);

  useEffect(() => {
    function onClick(e: MouseEvent) {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const el = (e.target as Element | null)?.closest<HTMLElement>("[data-book]");
      if (!el) return;
      const id = el.dataset.bookId;
      const chosen = id ? services.find((s) => s.id === id) : undefined;
      // A service without a price ("Ask for price") isn't booked online: its link asks on WhatsApp.
      if (id && !chosen && /^https?:/.test(el.getAttribute("href") ?? "")) return;
      e.preventDefault();
      if (chosen || (!id && services.length === 1 && quotes.length === 0)) {
        setPicking(false);
        start(chosen ?? services[0]);
      } else {
        // Book with no service named: show the services first, never pick one for them.
        setSvc(null);
        setPicking(true);
        if (!ref.current?.open) ref.current?.showModal();
      }
    }
    document.addEventListener("click", onClick);
    return () => document.removeEventListener("click", onClick);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [services, quotes]);

  const pack = packLink && svc?.id === packLink.serviceId ? packLink : null;
  const steps = svc ? stepsFor(svc, b, !!tikka, pack, offer) : [];
  const index = steps.indexOf(step);
  const stepCount = steps.filter((x) => x !== "pay").length;
  // Travel in zones: the customer says where it is; far trips are agreed with the business on WhatsApp.
  const zones = zoneOptions({ travelFee: b.travelFee, travelReach: b.travelReach, travelZones: b.travelZones, city: b.city ?? "", state: b.state ?? "" });
  const pickedZone = home && zones.some((z) => z.zone === zone) ? zone : "city";
  const travel = home ? (zoneFee({ travelFee: b.travelFee, travelReach: b.travelReach, travelZones: b.travelZones }, pickedZone) ?? 0) : 0;
  const agree = travel === "agree";
  const local = svc ? priceBooking(svc, { option: option ?? 0, people, extras, home: !!home, zone: home ? pickedZone : undefined, qty }, travel, tikka || pack || demoCover !== null ? undefined : b.deposit) : null;
  // A real business: the total and deposit are the server's (the same sums book_time_v2() charges).
  const typed = !tikka && !pack && !known && phone.replace(/\D/g, "").length >= 10 ? phone : "";
  // Paying in full is offered only above the normal deposit, never with a Tikka or no-show protection.
  const canPayAll = !!(b.live && server && !tikka && !server.full && (server.fullKobo ?? 0) > server.depositKobo && server.depositKobo > 0);
  const paysAll = canPayAll && payAll;
  const price =
    local && b.live && server
      ? (() => {
          const total = server.totalKobo / 100;
          const deposit = tikka ? 0 : (paysAll ? server.fullKobo! : server.depositKobo) / 100;
          return { ...local, totalNaira: total, depositNaira: deposit, restNaira: Math.max(0, server.depositCounts ? total - deposit : total), depositLabel: "" };
        })()
      : local && full && typed && local.totalNaira >= 1000
        ? { ...local, depositNaira: local.totalNaira, restNaira: 0, depositLabel: "" }
        : local;
  // A visit from their package covers it: nothing now, and only anything above it on the day.
  const coverKobo = tikka ? null : ((b.live ? server?.packageKobo : demoCover) ?? (pack && !server ? pack.worthKobo : null));
  const covered = coverKobo !== null;
  const extraNaira = covered && price ? Math.max(0, price.totalNaira - coverKobo / 100) : 0;
  const transfer = server?.payBy === "transfer";
  const needsEmail = !!b.live && !tikka && (server?.depositKobo ?? 0) > 0 && !transfer;
  // Paid in full because of missed bookings (capped at the business's maximum, it's "more of it now").
  const noShow = full && (b.live || !!typed) && !tikka && !!price && price.depositNaira > 0;
  // Paying everything now: missed bookings before, "Pay it all now", or a wedding whose deposit is the full price.
  const allNow = !!price && price.restNaira === 0 && (noShow || paysAll || (price.depositNaira > 0 && price.depositNaira >= price.totalNaira));
  // The booking fee the customer pays on top (lib/fees.ts): only real businesses, only with the switch on.
  const fee = local && b.live && server && !tikka && server.depositKobo > 0 ? ((paysAll ? server.fullFeeKobo : server.feeKobo) ?? 0) / 100 : 0;
  const payNow = (price?.depositNaira ?? 0) + fee;

  // Ask the server for the price once the picks are made (details and review), with the number once
  // it's typed, so someone who missed bookings here sees the full price before Pay.
  const startsAt = dayKey && time !== null ? new Date(watInstant(dayKey, time)).toISOString() : undefined;
  const pickKey = JSON.stringify([svc?.id, option, people, extras, home, pickedZone, qty, typed, pack?.token, offer?.token, startsAt]);
  useEffect(() => {
    if (!svc?.id || (step !== "details" && step !== "review")) return;
    // The demo prices in the browser: it only asks about the number.
    if (!b.live && ((!typed && !pack) || tikka)) return;
    let gone = false;
    void fetch("/api/book-v2/price", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ slug: b.slug, serviceId: svc.id, option: option ?? 0, people, extras, home: !!home, zone: home ? pickedZone : undefined, qty, phone: typed || undefined, package: pack?.token, offer: offer?.token, startsAt }),
    })
      .then((r) => r.json())
      .then((d: { price: ServerPrice | null; full?: boolean; packageKobo?: number }) => {
        if (gone) return;
        if (b.live) setServer(d.price);
        else setDemoCover(d.packageKobo ?? null);
        setFull(b.live ? !!d.price?.full : !!d.full);
      })
      .catch(() => undefined);
    return () => {
      gone = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [b.live, b.slug, pickKey, step]);
  const after = svc ? gapAfter(b, svc, home === true) : 0;
  const anyDays = useMemo(() => (rules && svc && !svc.eventDay ? freeDays(rules, price?.minutes ?? 60, new Date(), tikka?.until ?? pack?.until, after) : []), [rules, svc, price?.minutes, after, tikka?.until, pack?.until]);
  // Only when two or more people do this service. Choosing one leaves only the times they're free too.
  const choosers = choosersFor(team, svc);
  const first = firstChoice(choosers);
  const person = personId === undefined ? first : (choosers.find((p) => p.id === personId) ?? null);
  const days = useMemo(() => (person ? daysFor(anyDays, person.busy, price?.minutes ?? 60, after) : anyDays), [person, anyDays, price?.minutes, after]);
  function choose(p: Chooser | null) {
    setPersonId(p?.id ?? null);
    setError("");
    const slots = (p ? daysFor(anyDays, p.busy, price?.minutes ?? 60, after) : anyDays).find((d) => d.key === dayKey)?.slots;
    if (time !== null && !slots?.includes(time)) setTime(null);
  }

  const taken = (key: string) => {
    if (!rules) return false;
    const start = watInstant(key, 0);
    const end = start + 86_400_000;
    return rules.busy.some(([s, e]) => new Date(s).getTime() < end && new Date(e).getTime() > start) || rules.blocked.some(([s, e]) => new Date(s).getTime() < end && new Date(e).getTime() > start);
  };

  const ready: Record<Step, boolean> = {
    option: option !== null,
    place: home !== null && (!home || (area.trim().length > 1 && address.trim().length > 2)),
    time: !!dayKey && time !== null,
    date: !!dayKey && !taken(dayKey),
    call: time !== null,
    people: true,
    qty: true,
    extras: true,
    details:
      (!!tikka || !!pack || known || (name.trim().length > 1 && phone.replace(/\D/g, "").length >= 10)) &&
      (svc?.questions ?? []).every((_, i) => (answers[i] ?? "").trim().length > 0) &&
      (!needsEmail || /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email.trim())),
    // A real booking waits for the server's price before Book or Pay.
    review: (!b.live || !!server || !!tikka) && (accepted || !(b.rules.length > 0 || (price?.depositNaira ?? 0) > 0)),
    pay: true,
  };

  function close() {
    ref.current?.close();
  }
  function back() {
    // Back from a service's first step returns to the list it was picked from.
    if (index <= 0) return picking ? (setError(""), setSvc(null)) : close();
    setError("");
    setStep(steps[index - 1]);
  }
  /** Continue on their details: tells the business who wanted what, in case they don't finish. Never waited for. */
  function noteStart() {
    if (!b.live || tikka || pack || known || !svc || !dayKey || time === null) return;
    fetch("/api/book-v2/started", {
      method: "POST",
      keepalive: true,
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ slug: b.slug, serviceId: svc.id, startsAt: new Date(watInstant(dayKey, time)).toISOString(), name, phone }),
    }).catch(() => undefined);
  }
  function next() {
    setError("");
    if (step === "details") noteStart();
    setStep(steps[index + 1]);
  }

  async function pay() {
    if (!svc || !dayKey || time === null) return;
    setBusy(true);
    setError("");
    try {
      const res = await fetch("/api/book-v2", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          slug: b.slug,
          serviceId: svc.id,
          startsAt: new Date(watInstant(dayKey, time)).toISOString(),
          option: option ?? 0,
          people,
          extras,
          qty,
          person: person?.id,
          home: !!home,
          zone: home ? pickedZone : undefined,
          area,
          address,
          look: (await look?.key) ?? undefined,
          answers: [...(svc.questions ?? []).map((q, i) => (answers[i]?.trim() ? `${q} ${answers[i].trim()}` : "")), note.trim()].filter(Boolean).join(" · "),
          ...(tikka ? { tikka: tikka.token } : pack ? { package: pack.token } : { ...(offer ? { offer: offer.token } : {}), name, phone, email: needsEmail ? email.trim() : undefined, via, ref: friendRef(b.slug), payFull: paysAll || undefined }),
        }),
      });
      const data = (await res.json()) as { ok: boolean; token?: string; pay?: string; reason?: string };
      // A deposit: on to Paystack's own page; it comes back to the pass.
      if (data.ok && data.pay) {
        window.location.href = data.pay;
        return;
      }
      if (data.ok && data.token) {
        close();
        router.push(tikka ? `/t/${tikka.token}` : `/bk/${data.token}`);
        return;
      }
      const reason = data.reason ?? "error";
      setError(
        reason === "after_use_by"
          ? "Pick a time before your Tikka runs out."
          : reason === "used"
            ? "This Tikka can't be booked any more."
            : (PROBLEM_TEXT[reason] ?? "Something went wrong. Try again."),
      );
      if (["taken", "too_soon", "closed", "person_busy", "no_person"].includes(reason)) {
        setStep(svc.eventDay ? "date" : "time");
        setTime(null);
        if (reason === "no_person") setPersonId(null);
        void loadTimes().catch(() => undefined);
      }
    } catch {
      setError("Couldn't book. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  }

  // The first free day is open already, until they pick another.
  const shownDay = dayKey ?? days.find((d) => d.slots.length > 0)?.key ?? null;
  const day = days.find((d) => d.key === shownDay);
  const dayHasTimes = !!anyDays.find((d) => d.key === shownDay)?.slots.length;
  const todayKey = watParts(new Date()).day;
  const open = (key: string, weekday: number) => !!openRange(rules?.hours ?? null, weekday) && key;
  const today = new Date();
  const monthBase = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth() + monthOffset, 1));
  const y = monthBase.getUTCFullYear();
  const m = monthBase.getUTCMonth();
  const dim = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
  const lastEventKey = watParts(new Date(today.getTime() + EVENT_AHEAD_DAYS * 86_400_000)).day;
  const firstKey = days[0]?.key ?? dayKeyOf(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate());

  return (
    <dialog ref={ref} aria-label="Book" data-theme={theme.tone} style={theme.vars as React.CSSProperties} className="sheet m-0 mt-auto h-dvh max-h-none w-full max-w-none bg-transparent p-0 text-ink sm:mx-auto sm:max-w-[480px]">
      {tikka && !svc && <TikkaStart tikka={tikka} business={b.name} services={services} onPick={start} onClose={close} />}
      {!tikka && !svc && picking && <ServicePick
          business={b.name}
          services={[...services, ...quotes]}
          onPick={(s) => {
            if (!s.quote) return start(s);
            // A service priced by quote: close this and open Get a quote (QuoteRequestSheet).
            close();
            window.dispatchEvent(new CustomEvent("tikka:quote", { detail: s.name }));
          }}
          onClose={close}
        />}
      {svc && price && (
        <div className="flex h-full flex-col bg-surface text-ink">
          {step !== "pay" ? (
            <div className="flex items-center gap-2 border-b border-line px-2 py-2">
              <button type="button" onClick={back} aria-label="Back" className="grid size-11 place-items-center rounded-pill">
                <ArrowLeft size={22} aria-hidden="true" />
              </button>
              <div className="h-1 flex-1 overflow-hidden rounded-pill bg-surface-sunken" role="progressbar" aria-label="Booking progress" aria-valuenow={index + 1} aria-valuemin={1} aria-valuemax={stepCount}>
                <div className="h-full bg-(--bf-acc) transition-[width]" style={{ width: `${((index + 1) / stepCount) * 100}%` }} />
              </div>
              <button type="button" onClick={close} aria-label="Close" className="grid size-11 place-items-center rounded-pill">
                <X size={22} aria-hidden="true" />
              </button>
            </div>
          ) : (
            <div className="flex items-center gap-2 border-b border-line px-2 py-2">
              <button type="button" onClick={back} aria-label="Back" className="grid size-11 place-items-center rounded-pill">
                <ArrowLeft size={22} aria-hidden="true" />
              </button>
              <b>Secure payment</b>
            </div>
          )}

          <div className="grid flex-1 auto-rows-max grid-cols-[minmax(0,1fr)] content-start gap-5 overflow-x-hidden overflow-y-auto px-4 pt-5 pb-6">
            {step !== "pay" && (
              <div className="grid gap-1">
                <span className="text-caption font-semibold tracking-[0.08em] uppercase" style={{ color: "var(--bf-acc)" }}>
                  {svc.name}
                </span>
                <h2 className="biz-serif text-[28px] leading-[1.1]">{step === "review" && price.depositNaira === 0 ? "Check and book" : step === "review" ? `Almost done${name.trim() ? `, ${name.trim().split(/\s+/)[0]}` : ""}.` : step === "time" && home ? "When should we come to you?" : step === "details" ? (tikka || pack || known ? "Anything we should know?" : home ? "Lovely! Who are we coming to see?" : "Lovely! Who are we expecting?") : TITLES[step](svc)}</h2>
                {step === "review" && price.depositNaira > 0 && <p className="text-body-lg mt-1">{allNow ? `Pay ${naira(payNow)} to book your time.` : `${naira(payNow)} keeps your time.`}</p>}
                {tikka && <p className="text-label mt-1">For your Tikka: {tikka.reward}</p>}
                {offer && step !== "review" && <p className="text-label mt-1">{naira(offer.naira)} is your price until {offerDay(offer.until)}.</p>}
                {pack && <p className="text-label mt-1">Hi {pack.name.trim().split(/\s+/)[0]}, this is one of your prepaid visits. Use it by {untilDay(pack.until)}.</p>}
              </div>
            )}

            {step === "option" && (
              <div className="grid gap-2.5">
                {svc.options!.map((o, i) => (
                  <Opt key={o.label} on={option === i} onClick={() => setOption(i)} title={o.label} sub={svc.unit ? perText(svc).replace(/^per/, "Price per") : `About ${hours(o.minutes)}`} price={`${naira(o.price)}${svc.unit ? ` ${perText(svc)}` : ""}`} />
                ))}
              </div>
            )}

            {step === "place" && (
              <>
                {b.workPlace === "both" && (
                  <div className="grid gap-2.5">
                    <Opt on={home === false} onClick={() => setHome(false)} title={svc.eventDay ? "At the studio" : "At the salon"} sub={b.address} />
                    <Opt on={home === true} onClick={() => setHome(true)} title="At my place" sub={`${b.name} comes to you, ${b.reach.charAt(0).toLowerCase() + b.reach.slice(1)}`} price={zones.length === 1 && b.travelFee ? `+${naira(b.travelFee)}` : undefined} />
                  </div>
                )}
                {home && (
                  <div className="grid gap-3.5 rounded-card border border-line bg-surface-raised p-4">
                    {zones.length > 1 ? (
                      <div className="grid gap-2">
                        <span className="text-label">Where is it?</span>
                        {zones.map((z) => (
                          <Opt key={z.zone} on={pickedZone === z.zone} onClick={() => setZone(z.zone)} title={z.label} price={z.fee === "agree" ? undefined : feeWords(z.fee)} sub={z.fee === "agree" ? `Travel agreed with ${b.name}` : undefined} />
                        ))}
                      </div>
                    ) : (
                      b.workPlace === "home" && <p className="text-body text-ink-muted">{b.name} comes to you. {b.travelFee ? `Travel fee ${naira(b.travelFee)}.` : "No travel fee."}</p>
                    )}
                    {agree && (
                      <p className="text-body rounded-md bg-surface-sunken px-4 py-3">
                        Book your date now. {b.name} agrees travel{pickedZone === "abroad" ? " and stay" : ""} with you on WhatsApp after you book, and adds it to your bill. It isn&apos;t in the total.
                      </p>
                    )}
                    <Input
                      id="bf-area"
                      label={pickedZone === "far" ? "Town and state" : pickedZone === "abroad" ? "City and country" : "Area"}
                      value={area}
                      onChange={setArea}
                      placeholder={pickedZone === "far" ? "e.g. Wuse, Abuja" : pickedZone === "abroad" ? "e.g. Accra, Ghana" : areaExample(b.city ?? "") ? `e.g. ${areaExample(b.city ?? "")}` : "The area people know"}
                    />
                    <Input id="bf-addr" label={svc.eventDay ? "Venue or home address" : "Your address"} value={address} onChange={setAddress} placeholder={svc.eventDay ? "e.g. Oriental Hotel, or 5 Admiralty Way" : "House number and street"} />
                  </div>
                )}
              </>
            )}

            {step === "qty" && (() => {
              const range = unitRange(svc)!;
              const one = svc.options?.length ? svc.options[Math.max(0, Math.min(svc.options.length - 1, option ?? 0))].price : (svc.price ?? 0);
              return (
                <div className="grid gap-4">
                  <div className="flex items-center justify-center gap-6 rounded-card border border-line bg-surface-raised px-4 py-6">
                    <Round label={svc.unit === "hour" ? "One hour less" : "One fewer"} disabled={qty <= range.min} onClick={() => setQty((n) => Math.max(range.min, n - 1))}>
                      −
                    </Round>
                    <span className="grid min-w-28 justify-items-center text-center" aria-live="polite">
                      <span className="text-code text-[40px] leading-none">{qty}</span>
                      <span className="text-label mt-1">{countText(svc, qty).replace(/^\d+ /, "")}</span>
                    </span>
                    <Round label={svc.unit === "hour" ? "One hour more" : "One more"} disabled={qty >= range.max} onClick={() => setQty((n) => Math.min(range.max, n + 1))}>
                      +
                    </Round>
                  </div>
                  <p className="text-body text-center">
                    {naira(one)} {perText(svc)} × {qty} = <b>{naira(one * qty)}</b>
                  </p>
                  <p className="text-caption text-center text-ink-muted">
                    From {range.min} to {range.max}
                    {svc.unit === "hour" ? ". Your booking takes this long." : svc.unitMinutes ? `. About ${svc.unitMinutes} minutes each.` : "."}
                  </p>
                </div>
              );
            })()}

            {step === "people" && (
              <div className="grid gap-2.5">
                {svc.options!.map((o, i) => (
                  <div key={o.label} className="flex items-center gap-3.5 rounded-card border border-line bg-surface-raised px-4 py-3.5">
                    <div className="min-w-0 flex-1">
                      <b className="block">{o.label}</b>
                      <span className="text-caption text-ink-muted">
                        {naira(o.price)}
                        {i > 0 ? " each" : ""}
                      </span>
                    </div>
                    {i === 0 ? (
                      <span className="text-code w-8 text-center text-lg">1</span>
                    ) : (
                      <>
                        <Round label={`Fewer ${o.label.toLowerCase()}`} disabled={!people[i]} onClick={() => setPeople((p) => p.map((n, j) => (j === i ? Math.max(0, n - 1) : n)))}>
                          −
                        </Round>
                        <span className="text-code w-8 text-center text-lg" aria-live="polite">
                          {people[i] ?? 0}
                        </span>
                        <Round label={`More ${o.label.toLowerCase()}`} disabled={(people[i] ?? 0) >= MAX_PEOPLE} onClick={() => setPeople((p) => p.map((n, j) => (j === i ? Math.min(MAX_PEOPLE, n + 1) : n)))}>
                          +
                        </Round>
                      </>
                    )}
                  </div>
                ))}
              </div>
            )}

            {step === "time" && (
              <>
                {!rules ? (
                  <Loader2 className="animate-spin justify-self-center text-ink-muted" aria-label="Loading free times" />
                ) : (
                  <>
                    {choosers.length > 0 && (
                      <div className="grid gap-2">
                        <span id="bf-who" className="text-label">
                          Who would you like?
                        </span>
                        <div className="flex flex-wrap gap-2" role="group" aria-labelledby="bf-who">
                          {(first ? [...choosers, null] : [null, ...choosers]).map((p) => (
                            <button
                              key={p?.id ?? "any"}
                              type="button"
                              aria-pressed={(person?.id ?? null) === (p?.id ?? null)}
                              onClick={() => choose(p)}
                              className={`min-h-11 max-w-full truncate rounded-pill border px-4 font-semibold ${(person?.id ?? null) === (p?.id ?? null) ? "border-(--bf-acc) bg-(--bf-acc) text-(--bf-on-acc)" : "border-line-strong bg-surface-raised"}`}
                            >
                              {p?.name ?? "Anyone"}
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                    <div className="-mx-4 flex snap-x gap-2 overflow-x-auto px-4 pb-1.5" role="group" aria-label="Days">
                      {days.slice(0, 21).map((d, i) => {
                        const any = anyDays[i].slots.length;
                        // Today with nothing left (it's late) reads Closed, not Full: no waitlist for a day that's over.
                        const isOpen = !!open(d.key, d.weekday) && !(d.key === todayKey && any === 0);
                        const full = isOpen && any === 0;
                        // The business has times that day, but the person they chose doesn't.
                        const out = isOpen && !full && d.slots.length === 0;
                        return (
                          <button
                            key={d.key}
                            type="button"
                            disabled={!isOpen}
                            aria-pressed={shownDay === d.key}
                            ref={shownDay === d.key ? showDay : undefined}
                            onClick={() => {
                              setDayKey(d.key);
                              setTime(null);
                              setWaitlisted(false);
                            }}
                            className={`grid min-h-19.5 w-16 shrink-0 snap-start content-center justify-items-center gap-0.5 rounded-md border-2 py-1.5 disabled:opacity-40 ${shownDay === d.key ? "border-(--bf-acc) bg-(--bf-acc) text-(--bf-on-acc)" : "border-line bg-surface-raised"}`}
                          >
                            <small className="text-xs opacity-75">{d.short}</small>
                            <b className="text-[22px] leading-[26px]">{d.date}</b>
                            <span className={`text-[11px] font-semibold ${shownDay === d.key ? "" : full || out ? "text-gold-text" : isOpen ? "text-success" : ""}`}>{!isOpen ? "Closed" : full ? "Full" : out ? "Not free" : "Free"}</span>
                          </button>
                        );
                      })}
                    </div>
                    {day && person && day.slots.length === 0 && dayHasTimes && (
                      <div className="grid justify-items-start gap-2.5 rounded-md bg-surface-sunken px-4 py-3.5">
                        <p className="text-body">
                          {person.name} isn&apos;t free on {longDay(day.key)}. Pick another day, or see who else is.
                        </p>
                        <button type="button" className="text-label min-h-11 rounded-pill border border-line-strong bg-surface-raised px-4" onClick={() => choose(null)}>
                          See times with anyone
                        </button>
                      </div>
                    )}
                    {day && day.slots.length === 0 && !dayHasTimes && <Waitlist name={b.name} slug={b.slug} serviceId={svc.id!} day={day.key} done={waitlisted} onJoin={() => setWaitlisted(true)} />}
                    {day && day.slots.length > 0 && (
                      <>
                        <div className="grid grid-cols-3 gap-2">
                          {day.slots.map((t) => (
                            <button key={t} type="button" aria-pressed={time === t} onClick={() => {
                                // A tap on a time is enough: straight on.
                                setDayKey(day.key);
                                setTime(t);
                                next();
                              }} className={`text-code min-h-12 rounded-md border ${time === t ? "border-(--bf-acc) bg-(--bf-acc) text-(--bf-on-acc)" : "border-line-strong bg-surface-raised"}`}>
                              {slotLabel(t)}
                            </button>
                          ))}
                        </div>
                        <p className="text-caption text-ink-muted">Takes about {hours(price.minutes)}. {person ? `Only ${person.name}'s free times show.` : "Only free times show."}</p>
                      </>
                    )}
                    {!day && <p className="text-body rounded-md bg-surface-sunken px-4 py-3.5">No free times online right now. Message {b.name} on WhatsApp to ask.</p>}
                  </>
                )}
              </>
            )}

            {step === "date" && (
              <>
                <div className="rounded-card border border-line bg-surface-raised p-3.5">
                  <div className="mb-2.5 flex items-center justify-between">
                    <button type="button" className="grid size-11 place-items-center disabled:opacity-30" disabled={monthOffset === 0} onClick={() => setMonthOffset(monthOffset - 1)} aria-label="Previous month">
                      <ChevronLeft size={20} aria-hidden="true" />
                    </button>
                    <b>
                      {MONTHS[m]} {y}
                    </b>
                    <button type="button" className="grid size-11 place-items-center disabled:opacity-30" disabled={monthOffset >= 11} onClick={() => setMonthOffset(monthOffset + 1)} aria-label="Next month">
                      <ChevronRight size={20} aria-hidden="true" />
                    </button>
                  </div>
                  <div className="grid grid-cols-7 gap-1 text-center">
                    {DOW.map((d, i) => (
                      <span key={i} className="text-caption pb-1 font-semibold text-ink-muted">
                        {d}
                      </span>
                    ))}
                    {Array.from({ length: new Date(Date.UTC(y, m, 1)).getUTCDay() }, (_, i) => (
                      <span key={`e${i}`} />
                    ))}
                    {Array.from({ length: dim }, (_, i) => {
                      const key = dayKeyOf(y, m, i + 1);
                      // Weddings: up to a year ahead (EVENT_AHEAD_DAYS), whatever "how far ahead" says.
                      const past = key < firstKey || key > lastEventKey || (!!tikka && key > tikka.until);
                      const isTaken = !past && taken(key);
                      return (
                        <button
                          key={key}
                          type="button"
                          disabled={past}
                          aria-pressed={dayKey === key}
                          aria-label={isTaken ? `${i + 1}, already booked` : undefined}
                          onClick={() => {
                            setDayKey(key);
                            setWaitlisted(false);
                          }}
                          className={`grid aspect-square min-w-0 content-center rounded-md text-[15px] leading-4 font-semibold disabled:bg-transparent disabled:text-ink-muted/50 ${dayKey === key ? "bg-(--bf-acc) text-(--bf-on-acc)" : isTaken ? "bg-surface-sunken text-ink-muted line-through" : "bg-surface"}`}
                        >
                          {i + 1}
                          {isTaken && <small className="text-[8px] text-gold-text no-underline">Booked</small>}
                        </button>
                      );
                    })}
                  </div>
                </div>
                {dayKey && taken(dayKey) && <Waitlist name={b.name} slug={b.slug} serviceId={svc.id!} day={dayKey!} done={waitlisted} onJoin={() => setWaitlisted(true)} />}
              </>
            )}

            {step === "call" && (
              <>
                <p className="text-body text-ink-muted">On {dayKey && longDay(dayKey)}. When should {b.name} start?</p>
                <div className="grid grid-cols-3 gap-2">
                  {CALL_TIMES.map((t) => (
                    <button key={t} type="button" aria-pressed={time === t} onClick={() => setTime(t)} className={`text-code min-h-12 rounded-md border ${time === t ? "border-(--bf-acc) bg-(--bf-acc) text-(--bf-on-acc)" : "border-line-strong bg-surface-raised"}`}>
                      {slotLabel(t)}
                    </button>
                  ))}
                </div>
              </>
            )}

            {step === "extras" && (
              <div className="grid gap-2.5">
                {svc.extras!.map((x, i) => (
                  <button
                    key={x.name}
                    type="button"
                    role="checkbox"
                    aria-checked={extras.includes(i)}
                    onClick={() => setExtras((e) => (e.includes(i) ? e.filter((j) => j !== i) : [...e, i]))}
                    className={`flex min-h-17 w-full items-center gap-3.5 rounded-card border-2 bg-surface-raised px-4 text-left ${extras.includes(i) ? "border-(--bf-acc)" : "border-line"}`}
                  >
                    <span className={`grid size-6 shrink-0 place-items-center rounded-[7px] border-2 ${extras.includes(i) ? "border-(--bf-acc) bg-(--bf-acc) text-(--bf-on-acc)" : "border-line-strong text-transparent"}`}>
                      <Check size={15} aria-hidden="true" />
                    </span>
                    <b className="flex-1">{x.name}</b>
                    <span className="text-code font-bold">+{naira(x.price)}</span>
                  </button>
                ))}
              </div>
            )}

            {step === "details" && (
              <>
                {!tikka && !pack && !known && (
                  <>
                    <Input id="bf-name" label="Your name" value={name} onChange={setName} placeholder="e.g. Chiamaka" autoComplete="name" />
                    <Input id="bf-phone" label="WhatsApp number" value={phone} onChange={setPhone} placeholder="0803 000 0000" inputMode="tel" autoComplete="tel-national" />
                    <p className="text-caption -mt-2 text-ink-muted">{b.name} uses these to message you about this booking, even if you don&apos;t finish it.</p>
                  </>
                )}
                {(svc.questions ?? []).map((q, i) => (
                  <Input key={q} id={`bf-q-${i}`} label={q} value={answers[i] ?? ""} onChange={(v) => setAnswers((a) => a.map((x, j) => (j === i ? v : x)))} />
                ))}
                {needsEmail && (
                  <Input id="bf-email" label="Email, for your payment receipt" value={email} onChange={setEmail} placeholder="you@example.com" inputMode="email" autoComplete="email" />
                )}
                {wantsLook(svc.name) && <LookPicker slug={b.slug} business={b.name} look={look} onChange={setLook} />}
                {!more ? (
                  <button type="button" onClick={() => setMore(true)} className="flex min-h-14 items-center gap-3 rounded-md border border-line-strong bg-surface-raised px-4 py-2.5 text-left">
                    <Pencil size={20} className="shrink-0" aria-hidden="true" />
                    <span className="grid">
                      <span className="text-label">Anything we should know?</span>
                      <span className="text-caption text-ink-muted">{svc.eventDay ? "Like your skin type, allergies or wedding colours" : "Like allergies"}. You can skip this.</span>
                    </span>
                  </button>
                ) : (
                  <div>
                    <label htmlFor="bf-note" className="text-label mb-1.5 block">
                      Anything we should know? <span className="font-normal text-ink-muted">You can skip this</span>
                    </label>
                    <textarea id="bf-note" autoFocus className="input h-auto min-h-21 py-3" value={note} onChange={(e) => setNote(e.target.value)} placeholder={svc.eventDay ? "e.g. oily skin, emerald and gold" : "e.g. I react to lash glue"} maxLength={160} />
                  </div>
                )}
                {!b.live && <p className="text-caption text-center text-ink-muted">Demo: nothing is sent. Any number works.</p>}
              </>
            )}

            {step === "review" && dayKey && time !== null && price.depositNaira > 0 && (
              <DepositStep
                business={b.name}
                service={svc.name}
                about={svc.description}
                rules={b.rules}
                idChecked={!!b.idChecked}
                when={`${longDay(dayKey)}, ${svc.eventDay ? "start " : ""}${slotLabel(time)}`}
                person={person?.name}
                where={home ? [address, area].filter(Boolean).join(", ") : b.address}
                lines={price.lines}
                total={price.totalNaira}
                agreeTravel={!!home && !!agree}
                rest={price.restNaira}
                day={svc.eventDay ? "on the day" : "at your appointment"}
                payNow={payNow}
                fee={fee}
                allNow={allNow}
                notice={noShow ? noShowNotice(allNow) : null}
                friend={friendWelcome}
                payAll={canPayAll && server ? { on: payAll, amount: server.fullKobo! / 100 + (server.fullFeeKobo ?? 0) / 100, set: setPayAll } : null}
                how={!b.live ? null : transfer ? "transfer" : "paystack"}
                accepted={accepted}
                onAccept={setAccepted}
              />
            )}

            {step === "review" && dayKey && time !== null && price.depositNaira === 0 && (
              <>
                <div className="rounded-card border border-line bg-surface-raised px-4 py-1.5">
                  <Line label="When" value={`${longDay(dayKey)}, ${svc.eventDay ? "start " : ""}${slotLabel(time)}`} />
                  {person && <Line label="With" value={person.name} />}
                  <Line label="Where" value={home ? [address, area].filter(Boolean).join(", ") : b.address} />
                </div>
                <div className="rounded-card border border-line bg-surface-raised px-4 py-1.5">
                  {price.lines.map((l) => (
                    <Line key={l.label} label={l.label} value={naira(l.naira)} mono />
                  ))}
                  {home && agree && <Line label="Travel" value="Agreed with you on WhatsApp" />}
                  {covered && <Line label="Prepaid visit, already paid" value={`−${naira(price.totalNaira - extraNaira)}`} mono />}
                  <div className="mt-1 border-t border-line">
                    <Line label={covered ? "To pay on the day" : home && agree ? "Total, before travel" : "Total"} value={naira(covered ? extraNaira : price.totalNaira)} mono strong />
                  </div>
                </div>
                {friendWelcome && (
                  <p className="text-body rounded-md bg-surface-sunken px-4 py-3">
                    From {friendWelcome.from}&apos;s link: you get <b>{friendWelcome.welcome}</b>. It&apos;s taken off at your visit.
                  </p>
                )}
                {covered ? (
                  <p className="text-body rounded-md bg-success-soft px-4 py-3">
                    <b>{extraNaira > 0 ? "This visit is already paid for." : "You've already paid for this visit."}</b>{" "}
                    {extraNaira > 0 ? `Only ${naira(extraNaira)}${home && agree ? " plus the travel you agree" : ""} is left to pay on the day.` : home && agree ? "Only the travel you agree is left to pay." : "Nothing to pay now or on the day."}
                  </p>
                ) : (
                  <p className="text-body rounded-md bg-surface-sunken px-4 py-3">No deposit: pay {naira(price.totalNaira)}{home && agree ? " plus the travel you agree" : ""} on the day.</p>
                )}
                {svc.description && (
                  <div>
                    <h3 className="biz-serif mb-2 text-[19px]">About {svc.name}</h3>
                    <p className="text-body rounded-card border border-line bg-surface-raised px-4 py-3 whitespace-pre-line">{svc.description}</p>
                  </div>
                )}
                {b.rules.length > 0 && (
                  <div>
                    <h3 className="biz-serif mb-2 text-[19px]">Booking rules</h3>
                    <ul className="divide-y divide-line rounded-card border border-line bg-surface-raised px-4">
                      {b.rules.map((r) => (
                        <li key={r} className="text-body py-2.5">
                          {r}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
                {b.rules.length > 0 && (
                  <label className="flex min-h-11 cursor-pointer items-start gap-3 rounded-card border border-line-strong bg-surface-raised px-4 py-3">
                    <input type="checkbox" className="mt-0.5 size-6 shrink-0 accent-(--bf-acc)" checked={accepted} onChange={(e) => setAccepted(e.target.checked)} />
                    <span className="text-body">
                      I&apos;ve read and I accept {b.name}&apos;s booking rules.
                    </span>
                  </label>
                )}
                {!accepted && b.rules.length > 0 && <p className="text-caption -mt-2 text-ink-muted">Tick the box above to book.</p>}
              </>
            )}

            {step === "pay" && (
              <div className="grid gap-4 pt-3">
                <div className="grid justify-items-center gap-3 rounded-card border-2 border-dashed border-line-strong p-5 text-center">
                  <Lock size={28} aria-hidden="true" />
                  <b className="text-lg">Paystack&apos;s payment page opens here</b>
                  <span className="text-body text-ink-muted">
                    In the real app you pay {naira(price.depositNaira)} by card, bank transfer or USSD on Paystack&apos;s own secure page, then come straight back.
                  </span>
                  <span className="text-code-lg tracking-normal">{naira(price.depositNaira)}</span>
                  <span className="text-caption text-ink-muted">to {b.name}</span>
                </div>
                <button type="button" className="btn btn-lg w-full rounded-pill bg-(--bf-acc) text-(--bf-on-acc) hover:bg-(--bf-acc)" disabled={busy} onClick={pay}>
                  {busy ? <Loader2 className="animate-spin" aria-hidden="true" /> : <Check aria-hidden="true" />} Pretend it&apos;s paid (demo)
                </button>
                <p className="text-caption text-center text-ink-muted">Demo: no money moves.</p>
              </div>
            )}

            {error && (
              <p role="alert" className="text-body rounded-md bg-danger-soft px-4 py-3 text-danger">
                {error}
              </p>
            )}
          </div>

          {step !== "pay" && (
            <div className="flex items-center gap-3 border-t border-line px-4 pt-2.5 pb-[calc(12px+env(safe-area-inset-bottom))]">
              {/* Paying now: the amounts are on the screen, so the button has the whole row. */}
              {!(step === "review" && price.depositNaira > 0) && <div className="flex-1 shrink-0">
                {covered ? (
                  <>
                    <span className="text-caption block text-ink-muted">{extraNaira > 0 ? "On the day" : "Your prepaid visits"}</span>
                    <b className={`block text-lg ${extraNaira > 0 ? "text-code" : ""}`}>{extraNaira > 0 ? naira(extraNaira) : "Paid"}</b>
                  </>
                ) : (
                  <>
                    <span className="text-caption text-ink-muted">Total</span>
                    <b className="text-code block text-lg">{naira(price.totalNaira)}</b>
                    {!offer && !tikka && (step === "option" || step === "time" || step === "date") && budget.includes(svc.name) && <BudgetAsk service={svc.name} option={svc.options?.[option ?? -1]?.label} />}
                  </>
                )}
              </div>}
              {!(step === "time" && time === null) && (
              <button
                type="button"
                className={`btn btn-lg min-w-0 rounded-pill bg-(--bf-acc) px-4.5 sm:px-7 text-(--bf-on-acc) hover:bg-(--bf-acc) ${step === "review" && price.depositNaira > 0 ? "w-full" : ""}`}
                disabled={!ready[step] || busy}
                onClick={step === "review" ? (price.depositNaira > 0 && !b.live ? next : pay) : next}
              >
                {step === "review" ? (price.depositNaira > 0 ? `Pay ${naira(payNow)}` : "Book") : "Continue"}
              </button>
              )}
            </div>
          )}
        </div>
      )}
    </dialog>
  );
}

const TITLES: Record<Step, (s: ServiceItem) => string> = {
  option: () => "Choose your option",
  place: (s) => (s.eventDay ? "Where is everyone getting ready?" : "Where should it happen?"),
  time: () => "When would you like to come in?",
  date: () => "When is the big day?",
  call: () => "What time should we start?",
  people: () => "Who's getting ready?",
  qty: (s) => (s.unit === "hour" ? "How many hours?" : `How many ${unitWord(s.unitLabel || "item", 2)}?`),
  extras: () => "Anything to add?",
  details: () => "Your details",
  review: () => "Check and pay your deposit",
  pay: () => "",
};

function hours(m: number) {
  if (m < 60) return `${m} min`;
  if (m % 60 === 0) return `${m / 60} hour${m === 60 ? "" : "s"}`;
  return `${Math.floor(m / 60)}h ${m % 60}m`;
}

/** A general "Book": every service with its time and price, grouped like the page; picking one starts its booking. */
function ServicePick({ business, services, onPick, onClose }: { business: string; services: ServiceItem[]; onPick: (s: ServiceItem) => void; onClose: () => void }) {
  // Grouped like a menu, with a row of category tabs that jump to each group (28 Nov 2026).
  const sections = servicesByGroup(services);
  const price = (s: ServiceItem) => (s.quote ? QUOTE_PRICE : needsPrice(s) ? "Ask" : priceText(s));
  return (
    <div className="flex h-full flex-col bg-surface text-ink">
      <div className="flex justify-end border-b border-line px-2 py-2">
        <button type="button" onClick={onClose} aria-label="Close" className="grid size-11 place-items-center rounded-pill">
          <X size={22} aria-hidden="true" />
        </button>
      </div>
      {/* One column no wider than the sheet: the tabs row's full width used to stretch it, so the
          whole list scrolled sideways and cut off the title and descriptions. */}
      <div className="grid flex-1 auto-rows-max grid-cols-[minmax(0,1fr)] content-start gap-5 overflow-x-hidden overflow-y-auto px-4 pt-5 pb-6">
        <div className="grid gap-1">
          <span className="text-caption font-semibold tracking-[0.08em] uppercase" style={{ color: "var(--bf-acc)" }}>
            {business}
          </span>
          <h2 className="biz-serif text-[28px] leading-[1.1]">What would you like?</h2>
        </div>
        {sections.length > 1 && (
          // The sideways scroll is on the inner row: a scrolling box in this scrolling list may be
          // squashed to nothing when there are many services, which cut the tabs to a sliver.
          <nav aria-label="Service categories" className="sticky -top-5 z-10 -mx-4 -mt-1 min-w-0 bg-surface py-2">
            <div className="flex gap-2 overflow-x-auto px-4 [scrollbar-width:none]">
              {sections.map((g) => (
                <button
                  key={g.name}
                  type="button"
                  onClick={() => document.getElementById(`pick-${groupAnchor(g.name)}`)?.scrollIntoView({ behavior: "smooth", block: "start" })}
                  className="inline-flex min-h-11 shrink-0 items-center rounded-pill border border-line-strong bg-surface-raised px-4 text-[15px] font-semibold whitespace-nowrap"
                >
                  {g.name}
                </button>
              ))}
            </div>
          </nav>
        )}
        {sections.map((g) => (
          <div key={g.name || "all"} id={`pick-${groupAnchor(g.name)}`} className="grid scroll-mt-16 gap-2.5">
            {g.name && sections.length > 1 && <h3 className="text-label text-ink-muted">{g.name}</h3>}
            {g.items.map((s) => (
              <Opt key={s.id} on={false} onClick={() => onPick(s)} title={s.name} sub={s.eventDay ? "A whole day" : s.minutes ? `About ${hours(s.minutes)}` : undefined} desc={s.description} price={price(s)} />
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}

function Opt({ on, onClick, title, sub, desc, price }: { on: boolean; onClick: () => void; title: string; sub?: string; desc?: string; price?: string }) {
  return (
    <button type="button" aria-pressed={on} onClick={onClick} className={`flex min-h-17 w-full items-center gap-3.5 rounded-card border-2 bg-surface-raised px-4 py-3 text-left ${on ? "border-(--bf-acc)" : "border-line"}`}>
      <span className={`size-6 shrink-0 rounded-pill border-2 ${on ? "border-[7px] border-(--bf-acc)" : "border-line-strong"}`} aria-hidden="true" />
      <span className="min-w-0 flex-1">
        <b className="block text-[17px]">{title}</b>
        {sub && <span className="text-caption text-ink-muted">{sub}</span>}
        {/* The service's description and terms, so they know what they're booking. */}
        {desc && <span className="text-caption mt-1 line-clamp-3 block text-ink-muted">{desc}</span>}
      </span>
      {/* A range ("₦19,000 – ₦26,500") may break at the dash, so a long name keeps its width. */}
      {price && <span className="text-code max-w-[45%] shrink-0 text-right font-bold">{price}</span>}
    </button>
  );
}

function Round({ label, disabled, onClick, children }: { label: string; disabled?: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button type="button" aria-label={label} disabled={disabled} onClick={onClick} className="grid size-11 place-items-center rounded-pill border border-line-strong bg-surface text-xl disabled:opacity-30">
      {children}
    </button>
  );
}

function Input({ id, label, value, onChange, placeholder, inputMode, autoComplete }: { id: string; label: string; value: string; onChange: (v: string) => void; placeholder?: string; inputMode?: "tel" | "email"; autoComplete?: string }) {
  return (
    <div>
      <label htmlFor={id} className="text-label mb-1.5 block">
        {label}
      </label>
      <input id={id} className="input h-13 text-[17px]" value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} inputMode={inputMode} autoComplete={autoComplete} />
    </div>
  );
}

function Line({ label, value, mono, strong }: { label: string; value: string; mono?: boolean; strong?: boolean }) {
  return (
    <div className={`flex justify-between gap-3 py-2 ${strong ? "font-bold" : ""}`}>
      <span className={mono ? "" : "text-ink-muted"}>{label}</span>
      <span className={`text-right ${mono ? "text-code" : ""}`}>{value}</span>
    </div>
  );
}

function Waitlist({ name, slug, serviceId, day, done, onJoin }: { name: string; slug: string; serviceId: string; day: string; done: boolean; onJoin: () => void }) {
  const [form, setForm] = useState(false);
  const [first, setFirst] = useState("");
  const [phone, setPhone] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function join() {
    setBusy(true);
    setError("");
    try {
      const res = await fetch("/api/book-v2/waitlist", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ slug, serviceId, day, name: first, phone }) });
      const r = (await res.json()) as { ok: boolean; reason?: string };
      if (r.ok) onJoin();
      else setError(PROBLEM_TEXT[r.reason ?? ""] ?? "That didn't work. Try again.");
    } catch {
      setError("Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="flex gap-3 rounded-md bg-gold-soft px-4 py-3.5">
      <CalendarX size={20} className="mt-0.5 shrink-0 text-gold-text" aria-hidden="true" />
      <div className="grid min-w-0 flex-1 gap-2.5">
        {done ? (
          <span className="text-body">
            <b>You&apos;re on the waitlist.</b> {name} will message you on WhatsApp if a place opens on {longDay(day)}.
          </span>
        ) : form ? (
          <>
            <span className="text-body">Leave your name and WhatsApp number. {name} messages you if a place opens.</span>
            <input aria-label="Your first name" className="input" value={first} onChange={(e) => setFirst(e.target.value)} placeholder="Your first name" autoComplete="given-name" />
            <input aria-label="Your WhatsApp number" className="input" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="0803 000 0000" inputMode="tel" autoComplete="tel-national" />
            {error && <span role="alert" className="text-body text-danger">{error}</span>}
            <button type="button" disabled={busy || first.trim().length < 2 || phone.replace(/\D/g, "").length < 10} className="btn justify-self-start rounded-pill bg-(--bf-acc) text-(--bf-on-acc) hover:bg-(--bf-acc)" onClick={join}>
              {busy && <Loader2 className="animate-spin" aria-hidden="true" />} Add me to the waitlist
            </button>
          </>
        ) : (
          <>
            <span className="text-body">
              <b>This day is fully booked.</b> Join the waitlist and {name} will message you if a place opens, or pick another day.
            </span>
            <button type="button" className="btn justify-self-start rounded-pill bg-(--bf-acc) text-(--bf-on-acc) hover:bg-(--bf-acc)" onClick={() => setForm(true)}>
              Join the waitlist
            </button>
          </>
        )}
      </div>
    </div>
  );
}

function TikkaStart({ tikka, business, services, onPick, onClose }: { tikka: FlowTikka; business: string; services: ServiceItem[]; onPick: (s: ServiceItem) => void; onClose: () => void }) {
  const when = (iso: string) =>
    new Date(iso).toLocaleString("en-GB", { weekday: "long", day: "numeric", month: "long", hour: "numeric", minute: "2-digit", timeZone: "Africa/Lagos" });
  return (
    <div className="flex h-full flex-col bg-surface text-ink">
      <div className="flex justify-end border-b border-line px-2 py-2">
        <button type="button" onClick={onClose} aria-label="Close" className="grid size-11 place-items-center rounded-pill">
          <X size={22} aria-hidden="true" />
        </button>
      </div>
      <div className="grid flex-1 auto-rows-max grid-cols-[minmax(0,1fr)] content-start gap-5 overflow-x-hidden overflow-y-auto px-4 pt-5 pb-6">
        <div className="grid gap-1">
          <span className="text-caption font-semibold tracking-[0.08em] uppercase" style={{ color: "var(--bf-acc)" }}>
            {business}
          </span>
          <h2 className="biz-serif text-[28px] leading-[1.1]">{tikka.booking ? "You're booked" : "Book a time to use your Tikka"}</h2>
          <p className="text-label mt-1">For your Tikka: {tikka.reward}</p>
        </div>
        {tikka.booking ? (
          <>
            <p className="text-body rounded-md bg-surface-sunken px-4 py-3 font-semibold">
              {tikka.booking.service} · {when(tikka.booking.startsAt)}
            </p>
            <a href={`/t/${tikka.token}`} className="btn btn-lg w-full rounded-pill bg-(--bf-acc) text-(--bf-on-acc) hover:bg-(--bf-acc)">
              Back to your Tikka
            </a>
            <a href={`/bk/${tikka.booking.token}`} className="btn btn-lg w-full rounded-pill border border-line-strong">
              See your booking
            </a>
            <p className="text-caption text-ink-muted">To change it, message {business} from your booking.</p>
          </>
        ) : (
          <>
            <p className="text-body text-ink-muted">Pick what you&apos;d like. Only times before your Tikka runs out show.</p>
            <div className="grid gap-2.5">
              {services.map((s) => (
                <Opt key={s.id} on={false} onClick={() => onPick(s)} title={s.name} sub={s.minutes ? `About ${hours(s.minutes)}` : undefined} />
              ))}
            </div>
          </>
        )}
      </div>
    </div>
  );
}

/**
 * A friend's loyalty card link (?ref=<card token>, "Bring a friend"): kept for this business while
 * the visitor looks around, and sent with the booking so the friend who sent them gets a thank-you.
 */
function friendRef(slug: string): string | undefined {
  try {
    const key = `tikka-ref:${slug}`;
    const fromUrl = new URLSearchParams(window.location.search).get("ref");
    if (fromUrl && /^[\w-]{8,40}$/.test(fromUrl)) sessionStorage.setItem(key, fromUrl);
    const ref = sessionStorage.getItem(key);
    return ref && /^[\w-]{8,40}$/.test(ref) ? ref : undefined;
  } catch {
    return undefined;
  }
}
