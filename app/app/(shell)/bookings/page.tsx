import { YOUR_CIRCLE } from "@/lib/features";
import { zonesOf } from "@/lib/travel";
import { UnpaidHolds } from "@/components/bookings/UnpaidHolds";
import { CheckPaymentsCard } from "@/components/transfers/CheckPaymentsCard";
import { dbPartPaidTransfers,dbUnsentTransfers,dbWaitingTransfers } from "@/lib/transfers-db";
import { probablyPaid } from "@/lib/transfers";
import { dbUnpaidHolds } from "@/lib/payment-tries";
import { friendThanks } from "@/lib/loyalty-data";
import type { Metadata } from "next";
import { Settings2 } from "lucide-react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { BookingSetup } from "@/components/bookings/BookingSetup";
import { BookingsBoard } from "@/components/bookings/BookingsBoard";
import { StayFresh } from "@/components/payments/StayFresh";
import { CopyLink } from "@/components/dashboard/CopyLink";
import { bookingGaps,getBookingPeople,getBookings,getBookingSetup,serviceLengths } from "@/lib/bookings-data";
import { getBusiness,isDbId } from "@/lib/data";
import { SITE } from "@/lib/qr";
import { getOwnerUser } from "@/lib/session";
import { DepositSettings } from "@/components/bookings/DepositSettings";
import { paystackMode } from "@/lib/paystack";
import { dbPayoutState,payReady } from "@/lib/payouts-db";
import { dbBookingSetup } from "@/lib/bookings-db";
import { MonthCalendar,type MonthDay } from "@/components/today/MonthCalendar";
import { BookingSettingsV2 } from "@/components/settings/BookingSettingsV2";
import { dbGetFeePayer } from "@/lib/customer-fee-db";
import { WaitlistList } from "@/components/today/WaitlistList";
import { EVENT_DEPOSIT_PERCENT,START_HOURS } from "@/lib/presets";
import { topPrice } from "@/components/start/PayNowList";
import { getBookingRules,getNoShowRule,getWaitlist } from "@/lib/bookings-data";
import { dayLabel,freeDays,openRange,todayKey,watParts,type Booking } from "@/lib/bookings";
import type { Business } from "@/lib/types";
import { plusUnlocked } from "@/lib/plus";
import { passLine } from "@/lib/pass-job";
import { getLooks } from "@/lib/looks-data";
import { getDeliveries } from "@/lib/client-files-data";
import { FilesEnding } from "@/components/files/FilesEnding";
import { getPasses } from "@/lib/pass-job-data";
import { needsPrice } from "@/lib/page";
import { bookingBill } from "@/lib/bill";
import { birthdayRewardOn } from "@/lib/birthdays";
import { getLoyalty } from "@/lib/loyalty-data";
import { coveredBookings,dueAfterVisit,eachToday } from "@/lib/packages";
import { getPackages } from "@/lib/packages-data";
import { getLedger } from "@/lib/ledger-data";
import { LoadingGrid } from "@/components/ui/Loading";
import { payLinkLimit } from "@/lib/paylinks-data";
import { getClients } from "@/lib/clients-data";
import { formatPhone,knownCustomers,nameFor,namesByPhone, photosByPhone,tikkaUseBy } from "@/lib/clients";

/** Each day for the next two months: free times, full or closed, and how many are booked. */
async function monthDays(ownerKey: string, b: Business, list: Booking[], now: Date): Promise<MonthDay[]> {
  const rules = await getBookingRules(ownerKey, b);
  if (!rules) return [];
  const shortest = Math.min(...b.services.map((s) => s.options?.length ? Math.min(...s.options.map((o) => o.minutes)) : (s.minutes ?? 60)));
  const counts = new Map<string, number>();
  for (const x of list) if (x.status !== "cancelled") counts.set(watParts(x.startsAt).day, (counts.get(watParts(x.startsAt).day) ?? 0) + 1);
  return freeDays({ ...rules, aheadDays: Math.min(rules.aheadDays, 62) }, shortest, now).map((d) => ({
    key: d.key,
    // Today with nothing left because it's late reads closed, not full.
    state: !openRange(rules.hours, d.weekday) || (d.key === todayKey(now) && !d.slots.length && !counts.get(d.key)) ? "closed" : d.slots.length ? "free" : "full",
    bookings: counts.get(d.key) ?? 0,
  }));
}

/** Weddings and events are booked up to a year ahead, whatever "how far ahead" says. */
const FAR_DAYS = 370;

export const metadata: Metadata = { title: "Bookings" };

// Bookings (docs/BOOKINGS.md). Owners only here (staff see today's on Redeem). The first visit sets
// bookings up; after that: Did they come?, Today, Coming up, blocked times and past bookings.

async function Bookings({ searchParams }: { searchParams: PageProps<"/app/bookings">["searchParams"] }) {
  const user = await getOwnerUser();
  if (!user) redirect("/app/redeem");
  const [b, setup, sp] = await Promise.all([getBusiness(user), getBookingSetup(user), searchParams]);
  if (!b) redirect("/app/start");
  if (!setup) redirect("/app");

  const services = b.services.filter((s) => s.id).map((s) => ({ id: s.id!, name: s.name, item: s }));
  const editing = sp.edit === "1";
  // With bookings on, "Ask for price" services can't be booked online until they have a price.
  const unpriced = b.services.filter((s) => s.id && needsPrice(s)).map((s) => s.name);
  const priceNotice = unpriced.length ? <UnpricedNotice names={unpriced} on={setup.enabled} /> : null;

  // NEW DIRECTION: Booking settings in one place for businesses from the new setup (demo only for now).
  if (editing) {
    const dep = setup.deposit;
    // Deposits only charge customers once payments are on (ID and bank approved in Get paid).
    const [depositsLive, noShow, feeChoice] = await Promise.all([
      isDbId(b.id) ? dbPayoutState(b.id).catch(() => null).then((s) => payReady(s, paystackMode()).ready) : true,
      getNoShowRule(user),
      isDbId(b.id) ? dbGetFeePayer(b.id).catch(() => null) : null,
    ]);
    return (
      <>
        <Link href="/app/bookings" className="text-label inline-flex min-h-11 items-center justify-self-start text-ink-muted">
          ← Calendar
        </Link>
        <div>
          <h1 className="text-heading">Booking settings</h1>
          <p className="text-body mt-1 text-ink-muted">Changes show on your page straight away. Bookings you already have stay as they are.</p>
        </div>
        {priceNotice}
        <BookingSettingsV2
          d={{
            enabled: setup.enabled,
            hours: b.hours ?? START_HOURS,
            capacity: setup.capacity,
            noticeMinutes: setup.noticeMinutes,
            aheadDays: setup.aheadDays,
            workPlace: b.workPlace ?? "shop",
            travelFee: b.travelFee ?? 0,
            travelReach: b.travelReach ?? "city",
            travelZones: zonesOf(b),
            place: { area: b.area, city: b.city, state: b.state },
            deposit: dep ? { mode: dep.mode, percent: dep.percent, fixedKobo: dep.fixedKobo, counts: dep.counts } : { mode: "off", counts: true },
            sample: (() => {
              const x = b.services.find((v) => !v.eventDay && !v.quote && (v.price ?? 0) > 0);
              return x ? { name: x.name, price: x.price! } : null;
            })(),
            appointments: b.services.filter((x) => !x.eventDay && !x.quote).map((x) => ({ name: x.name, price: topPrice(x) })),
            events: b.services.some((x) => x.eventDay && !x.quote)
              ? { percent: dep?.eventPercent ?? EVENT_DEPOSIT_PERCENT, services: b.services.filter((x) => x.eventDay && !x.quote).map((x) => ({ name: x.name, price: topPrice(x) })) }
              : undefined,
            rules: b.bookingRules ?? [],
            services: b.services.filter((x) => x.id).map((x) => ({ id: x.id!, name: x.name, questions: x.questions ?? [], gapMinutes: x.gapMinutes })),
            gapMinutes: b.gapMinutes ?? 0,
            homeGapMinutes: b.homeGapMinutes ?? 0,
            depositsLive,
            feePayer: feeChoice?.live ? feeChoice.feePayer : null,
            noShow,
          }}
        />
      </>
    );
  }

  if (!setup.setUp || editing) {
    return (
      <>
        <div>
          <h1 className="text-heading">{setup.setUp ? "Booking settings" : "Take bookings on your page"}</h1>
          <p className="text-body mt-1 text-ink-muted">
            {setup.setUp
              ? "Changes apply to new bookings. Bookings you already have stay as they are."
              : "Clients pick a free time on your page and it's booked. You see every booking here, with their WhatsApp number. Three quick questions:"}
          </p>
        </div>
        {priceNotice}
        <BookingSetup first={!setup.setUp} hours={b.hours} services={services} initial={setup} />
        {/* Deposits (REVENUE_PLAN 5.4): once getting paid is ready for the business. */}
        {setup.setUp && isDbId(b.id) && (await depositsCard(b))}
        {editing && (
          <Link href="/app/bookings" className="btn btn-ghost justify-self-start">
            Back to bookings
          </Link>
        )}
      </>
    );
  }

  await connection();
  const now = new Date();
  const [raw, clients] = await Promise.all([getBookings(user, new Date(now.getTime() - 30 * 86_400_000), new Date(now.getTime() + FAR_DAYS * 86_400_000)), getClients(user)]);
  // One name per number (the client book's), whatever was typed on the booking.
  const names = namesByPhone(clients);
  const list = raw.map((x) => ({ ...x, firstName: nameFor(names, x.phone, x.firstName) }));
  const lengths = serviceLengths(isDbId(b.id) ? b.id : user.id, b);
  const month = await monthDays(user.id, b, list, now);
  // Each booking's money in one line: total, paid and left (marked paid: from its sale).
  const ledger = await getLedger(user);
  const saleFor = new Map(ledger.sales.filter((s) => s.bookingId).map((s) => [s.bookingId!, s]));
  // A visit from their prepaid package covers it: only extras are left to pay (lib/packages.ts).
  const packages = await getPackages(user, b).catch(() => ({ offers: [], sold: [] }));
  const waiting = list.filter((x) => (x.status === "booked" || x.status === "arrived") && !x.claimId && !saleFor.has(x.id) && new Date(x.startsAt).getTime() > now.getTime() - 12 * 3_600_000);
  const covered = coveredBookings(packages.sold, waiting, (iso) => watParts(iso).day);
  const bills = Object.fromEntries(
    list.map((x) => {
      const bill = bookingBill(x, saleFor.get(x.id));
      const p = covered.get(x.id);
      return [x.id, p ? { ...bill, package: true, paidKobo: x.depositPaidKobo ?? 0, leftKobo: dueAfterVisit(x, p.eachKobo, eachToday(b.services, p)) } : bill];
    }),
  );
  // "Book them in" from a customer's page: Add a booking opens with their name and number, and their
  // Tikka (not used, not run out, not booked yet) to book it for. Owners only (getClient()).
  const forKey = typeof sp.for === "string" ? sp.for.slice(0, 80) : null;
  const who = forKey ? clients.find((c) => c.key === forKey) : null;
  const t = who?.openTikka && !who.openTikka.booked ? who.openTikka : null;
  // "Book Ada's next visit" from Today: the day to open the times on.
  const onDay = typeof sp.on === "string" && /^\d{4}-\d{2}-\d{2}$/.test(sp.on) ? sp.on : undefined;
  const prefill = who
    ? {
        startDay: onDay,
        name: who.name.slice(0, 30),
        phone: who.phone ? formatPhone(who.phone) : "",
        tikka: t ? { claimId: t.claimId, reward: t.reward, useBy: t.expiresAt ? tikkaUseBy(t.expiresAt, now).text : null } : undefined,
      }
    : undefined;

  // Finished photos and videos sent from bookings (docs/FILE_DELIVERY.md).
  const deliveries = await getDeliveries(user, b).catch(() => null);
  const files = deliveries ? { sent: Object.fromEntries(deliveries.map((d) => [d.bookingId, d])), business: { name: b.name, slug: b.slug, collections: (b.collections ?? []).map(({ id, name, serviceName }) => ({ id, name, serviceName })) } } : undefined;

  // Booked on a day their birthday reward is good, with this year's reward still to use.
  const rewards = await getLoyalty(user).catch(() => null);
  const notes = new Map(clients.flatMap((c) => (c.phone && c.note.birthday ? [[c.phone, c.note] as const] : [])));
  const birthdays: Record<string, string> = {};
  for (const x of list) {
    const note = x.phone ? notes.get(x.phone) : undefined;
    const r = rewards && note && x.status === "booked" ? birthdayRewardOn(note, rewards.birthday, watParts(x.startsAt).day, rewards.uses.filter((u) => u.phone === x.phone)) : null;
    if (r) birthdays[x.id] = r.label;
  }

  const passLines = Object.fromEntries((await getPasses(user, b).catch(() => [])).map((p) => [p.bookingId, passLine(p)]).filter(([, l]) => l)) as Record<string, string>;
  // "Pass this job" is hidden (lib/features.ts), except for an owner already passing one.
  const passing = YOUR_CIRCLE || Object.keys(passLines).length ? passLines : undefined;
  return (
    <>
      {/* New bookings and paid deposits show without a reload. */}
      <StayFresh waiting={false} slow={20_000} />
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-heading">Calendar</h1>
          <p className="text-body mt-1 text-ink-muted">
            {setup.enabled ? "Clients book free times on your page." : "Bookings are off: Book on your page sends a WhatsApp message instead."}
          </p>
        </div>
        <Link href="/app/bookings?edit=1" className="btn btn-secondary shrink-0" aria-label="Booking settings">
          <Settings2 size={18} aria-hidden="true" />
          <span className="hidden sm:inline">Settings</span>
        </Link>
      </div>
      {setup.enabled && priceNotice}
      {isDbId(b.id) && <WaitingTransfers businessId={b.id} />}
      {isDbId(b.id) && <UnpaidHolds rows={await dbUnpaidHolds(b.id).catch(() => [])} business={b.name} />}
      {deliveries && <FilesEnding rows={deliveries.flatMap((d) => list.filter((x) => x.id === d.bookingId).map((x) => ({ d, name: x.firstName, what: x.service, phone: x.phone })))} business={b.name} now={now.toISOString()} />}
      <MonthCalendar days={month} todayKey={todayKey(now)} />
      {month && (
        <WaitlistList
          rows={(await getWaitlist(user)).map((w) => ({ id: w.id, day: w.day, dayLabel: dayLabel(`${w.day}T12:00:00+01:00`), service: w.service, name: w.name, phone: w.phone, freeNow: month.find((m) => m.key === w.day)?.state === "free" }))}
          business={b.name}
          link={`usetikka.com/${b.slug}`}
        />
      )}
      {setup.enabled && (
        <div className="grid gap-1">
          <p className="text-label">Your booking link: put it in your Instagram and WhatsApp bio</p>
          <CopyLink url={`${SITE}/${b.slug}`} />
        </div>
      )}
      <BookingsBoard
        bookings={list}
        blocks={setup.blocks}
        services={services.map((s) => ({ ...s, minutes: lengths[s.id] ?? 60 }))}
        base={{ capacity: setup.capacity, noticeMinutes: setup.noticeMinutes, aheadDays: setup.aheadDays, hours: b.hours ?? null }}
        businessName={b.name}
        gaps={bookingGaps(b, list)}
        walkIns
        payLinks={(await payLinkLimit(user)).ready}
        bills={bills}
        prefill={prefill}
        openAdd={sp.add === "1"}
        customers={knownCustomers(clients)}
        friendThanks={await friendThanks(user, b).catch(() => null)}
        people={await getBookingPeople(user)}
        peopleLocked={!plusUnlocked(b, now)}
        files={files}
        birthdays={birthdays}
        photos={photosByPhone(clients)}
        looks={await getLooks(b.id)}
        passes={passing}
      />
    </>
  );
}

async function depositsCard(b: NonNullable<Awaited<ReturnType<typeof getBusiness>>>) {
  const [state, setup] = await Promise.all([dbPayoutState(b.id), dbBookingSetup(b.id)]);
  const pay = payReady(state, paystackMode());
  if (!pay.ready) {
    return (
      <section className="rounded-card border border-dashed border-line-strong bg-surface-raised p-4 sm:p-5">
        <h2 className="text-title">Deposits</h2>
        <p className="text-body mt-1 text-ink-muted">
          {pay.why === "closed" ? "We're getting deposits ready for your business. Message Tikka on WhatsApp and we'll switch them on." : "To take deposits, add the bank account they go to."}
        </p>
        {pay.why !== "closed" && (
          <Link href="/app/settings/get-paid" className="btn btn-secondary mt-3 min-h-11">
            Go to Get paid
          </Link>
        )}
      </section>
    );
  }
  return (
    <DepositSettings
      initial={setup.deposit ?? { mode: "off", counts: true }}
      services={b.services.filter((s) => s.id).map((s) => ({ id: s.id!, name: s.name, priced: s.priceKind === "fixed" && s.price !== null, priceKobo: s.price !== null ? Math.round(s.price * 100) : undefined }))}
      serviceDeposits={setup.serviceDeposits ?? {}}
      maxKobo={pay.maxKobo}
    />
  );
}

/** Services that need a price before customers can book them online (exact prices, 28 Nov 2026). */
function UnpricedNotice({ names, on }: { names: string[]; on: boolean }) {
  const list = names.length > 3 ? `${names.slice(0, 3).join(", ")} and ${names.length - 3} more` : names.join(names.length === 2 ? " and " : ", ");
  return (
    <section className="rounded-card bg-gold-soft p-4">
      <h2 className="text-label">Add a price to take bookings for {list}</h2>
      <p className="text-caption mt-1">
        Clients pay a deposit online, so they need the full price first.{" "}
        {on ? "Until you add one, clients message you on WhatsApp for these instead." : "Add one before you turn bookings on, or clients will message you for these instead."} If it depends on how many, set the price per hour or per item.
      </p>
      <Link href="/app/page#services" className="btn btn-secondary mt-3 min-h-11">
        Add prices
      </Link>
    </section>
  );
}

export default function Page(props: PageProps<"/app/bookings">) {
  return (
    <div className="mx-auto grid max-w-3xl grid-cols-1 gap-4 px-4 pb-10 pt-6 sm:px-6 lg:px-8 lg:pt-8">
      <Suspense fallback={<LoadingGrid />}>
        <Bookings searchParams={props.searchParams} />
      </Suspense>
    </div>
  );
}

// Times held for a transfer the customer says they sent: Calendar leaves held times out, so say why.
async function WaitingTransfers({ businessId }: { businessId: string }) {
  const [rows, unsent, parts] = await Promise.all([
    dbWaitingTransfers(businessId).catch(() => []),
    dbUnsentTransfers(businessId).catch(() => []),
    dbPartPaidTransfers(businessId).catch(() => []),
  ]);
  return <CheckPaymentsCard rows={rows} maybe={probablyPaid(unsent)} parts={parts} />;
}
