import { CalendarHeart,ChevronRight,Globe,MapPin,Sparkles,Ticket } from "lucide-react";
import Link from "next/link";
import { connection } from "next/server";
import { finishSetupMissing } from "@/lib/experience";
import { getBefore } from "@/lib/before-visit-data";
import { pageFuller } from "@/lib/page-fuller";
import { fullDaysAhead } from "@/lib/full-days";
import { FullDayCard } from "./FullDayCard";
import { billLine,bookingBill,freeWithTikka,openBookingFor,takenOn } from "@/lib/bill";
import { needsChoice,priceBooking } from "@/lib/booking-price";
import { getBookingPeople,getBookings } from "@/lib/bookings-data";
import { dayLabel,timeLabel,todayKey,watInstant,watParts } from "@/lib/bookings";
import { getLedger } from "@/lib/ledger-data";
import { getClients } from "@/lib/clients-data";
import { nameFor, namesByPhone, photosByPhone, tikkaUseBy } from "@/lib/clients";
import { owedList,owedOf,paidOf } from "@/lib/ledger";
import { coveredBookings,dueAfterVisit,eachToday,packageFor,packageNudges,packageService,soldState,visitsLeft } from "@/lib/packages";
import { getPackages } from "@/lib/packages-data";
import { getLooks } from "@/lib/looks-data";
import { filesEnding, getDeliveries } from "@/lib/client-files-data";
import { getDrops,getLeads,isDbId } from "@/lib/data";
import { daysToDeletion, deletedOn } from "@/lib/gallery";
import { FilesEndNotice } from "@/components/gallery/FilesEndNotice";
import { currentDropId } from "@/lib/follow-up";
import { shortDate } from "@/lib/format";
import { ownerPayLinks,payLinkLimit } from "@/lib/paylinks-data";
import type { Business,SessionUser } from "@/lib/types";
import { TodayHeader,TodayScreen,type TodayData } from "./TodayScreen";
import { DepositsLiveCard } from "./DepositsLiveCard";
import { ThingsToDo } from "./ThingsToDo";
import { reviewYear,yearCardSeason } from "@/lib/year";
import { jobs as workOutJobs } from "@/lib/jobs";
import { getJobMarks } from "@/lib/jobs-data";
import { SETUP_ASK,setupJobs } from "@/lib/spark-setup";
import { statusToday } from "@/lib/status-calendar";
import { statusInput } from "@/lib/status-calendar-data";
import { getPriceOffers } from "@/lib/price-offers-data";
import { takesBudget } from "@/lib/price-offers";
import { bookableOnline } from "@/lib/page";
import { BudgetAskCard } from "@/components/price-offers/BudgetQuestion";
import { getQuoteRequests } from "@/lib/quote-requests-data";
import { siteUrl } from "@/lib/supabase/env";
import { TransfersOnCard } from "@/components/transfers/TransfersOnCard";
import { earlyAccessState } from "@/lib/studio-db";
import { dbPartPaidTransfers,dbUnsentTransfers,dbWaitingTransfers } from "@/lib/transfers-db";
import { probablyPaid } from "@/lib/transfers";
import { getFollowUp } from "@/lib/follow-up-data";
import { FeeChangedCard } from "@/components/payments/FeeChangedCard";
import { PlusSaleCard } from "@/components/promo/PlusSaleCard";
import { UnpaidHolds } from "@/components/bookings/UnpaidHolds";
import { dbUnpaidHolds } from "@/lib/payment-tries";
import { friendThanks } from "@/lib/loyalty-data";
import { LIMITED_OFFERS,READY_POSTS,SEARCH_PITCH,SPARK_ON } from "@/lib/features";
import { giftOffer } from "@/lib/birthdays";
import { monthName } from "@/lib/month-report";
import { reportNews } from "@/lib/month-report-data";
import { assistantName } from "@/lib/assistant-name";
import { dbPlusState } from "@/lib/plus-db";
import { lastDayLabel } from "@/lib/promo";
import { priceLabel } from "@/lib/pricing";
import { PLAN_NAMES, planOf, plusDaysLeft, plusUnlocked } from "@/lib/plus";
import { dbGetFeePayer } from "@/lib/customer-fee-db";
import { TrackOnce } from "@/components/analytics/TrackOnce";
import { EVENTS } from "@/lib/analytics";
import { getBookingSetup } from "@/lib/bookings-data";
import { dbDepositLiveNotice,dbPayoutState } from "@/lib/payouts-db";
import { depositText } from "@/lib/lead-alert";
import { paystackMode } from "@/lib/paystack";
import { takeDeposits } from "@/lib/take-deposits";
import { TakeDepositsCard } from "./TakeDepositsCard";
import { getLoyalty,waitingRewards } from "@/lib/loyalty-data";
import { teamJobs } from "@/lib/circle";
import { passJobs } from "@/lib/pass-job";
import { getPasses } from "@/lib/pass-job-data";
import { getQuotes } from "@/lib/quotes-data";
import { getPlusValue } from "@/lib/plus-value-data";
import { PlusValueLine } from "@/components/plus/PlusValue";

// Home becomes Today for every real business (docs/DB_MOVE.md step 8) and the new-setup demo ones.

export async function TodayPage({ user, business }: { user: SessionUser; business: Business }) {
  await connection(); // the real clock
  const now = new Date();
  const today = todayKey(now);
  const start = new Date(watInstant(today, 0));
  const dayAfter = new Date(start.getTime() + 2 * 86_400_000);
  // Deposits paid today can be for any day's booking, so "taken today" reads a wider window.
  const [bookings, ledger, clients, links, limit, nearby, drops, packages, deliveries, looks] = await Promise.all([
    getBookings(user, start, dayAfter),
    getLedger(user),
    getClients(user),
    ownerPayLinks(user),
    payLinkLimit(user),
    getBookings(user, new Date(start.getTime() - 60 * 86_400_000), new Date(start.getTime() + 370 * 86_400_000)),
    getDrops(user, now).catch(() => []),
    getPackages(user, business).catch(() => ({ offers: [], sold: [] })),
    getDeliveries(user, business).catch(() => null),
    getLooks(business.id),
  ]);
  // A prepaid package this booking can use (lib/packages.ts), while the visit isn't closed.
  const packageOn = (b: (typeof bookings)[number]) => {
    const p = packageFor(packages.sold, b.phone, b.service, watParts(b.startsAt).day);
    return p ? { id: p.id, left: visitsLeft(p), visits: p.visits, dueKobo: dueAfterVisit(b, p.eachKobo, eachToday(business.services, p)) } : null;
  };
  const missedUse = new Set(packages.sold.flatMap((s) => s.uses.filter((u) => u.missed && u.bookingId).map((u) => u.bookingId!)));
  // Loyalty rewards waiting for today's customers (Take payment offers them).
  const loyalty = await getLoyalty(user).catch(() => null);
  const rewardsByPhone: TodayData["rewards"] = {};
  // The loyalty card's rewards and Bring a friend's (a thank-you for a friend, a friend's welcome).
  if (loyalty) {
    for (const [phone, ready] of Object.entries(waitingRewards(clients, loyalty, business, now)))
      rewardsByPhone[phone] = ready.map((r) => ({ slot: r.slot, card: r.card, referralId: r.referralId, label: r.label, reward: r.reward, friendName: r.friendName }));
  }
  // A drop running now: how it's going, one tap from its results.
  const liveDrop = drops.find((x) => x.status === "live");
  const currentDrop = currentDropId(drops);
  // Today, for that drop: who claimed, who came in, and who is booked in with their Tikka.
  const dropLeads = liveDrop ? (await getLeads(user).catch(() => [])).filter((l) => l.dropId === liveDrop.id) : [];
  // Sales with a pay link sent and not paid yet ("Pay link sent" instead of "Owes").
  const linkWaiting = new Map(links.filter((l) => l.status === "open" && l.for.kind === "balance").map((l) => [(l.for as { saleId: string }).saleId, l.amountKobo]));
  const tomorrowStart = new Date(start.getTime() + 86_400_000);
  // One name per number (the client book's), whatever was typed on this booking or sale.
  const names = namesByPhone(clients);
  // Tikkas whose code nobody has checked yet: a free visit that's done still needs it, or the reward looks unused.
  const unchecked = new Set(clients.flatMap((c) => c.history.flatMap((h) => (h.claimId && h.tikka && !h.tikka.used ? [h.claimId] : []))));
  const who = (phone: string | undefined, typed: string) => nameFor(names, phone, typed);
  const paidFor = new Map(ledger.sales.filter((s) => s.bookingId).map((s) => [s.bookingId!, s]));

  const todays = bookings.filter((b) => new Date(b.startsAt) < tomorrowStart);
  const tomorrows = bookings.filter((b) => new Date(b.startsAt) >= tomorrowStart && b.status !== "cancelled");
  const isToday = (iso: string) => watParts(iso).day === today;
  const taken = takenOn(isToday, ledger.sales, nearby);
  const dropClaims = new Set(dropLeads.map((l) => l.id));
  const dropToday = liveDrop
    ? {
        claimed: dropLeads.filter((l) => isToday(l.claimedAt)).length,
        cameIn: dropLeads.filter((l) => l.redeemedAt && isToday(l.redeemedAt)).length,
        booked: todays.filter((b) => b.claimId && dropClaims.has(b.claimId) && b.status !== "cancelled" && b.status !== "no_show").length,
      }
    : null;
  // Today's bills: each of today's bookings (from its bill) and each sale made today without one of them.
  const todayIds = new Set(todays.map((b) => b.id));
  const bills = [
    ...todays
      .filter((b) => b.status !== "cancelled" && b.status !== "no_show")
      .map((b) => {
        const bill = bookingBill(b, paidFor.get(b.id));
        const p = paidFor.has(b.id) ? null : packageOn(b);
        return { id: b.id, name: who(b.phone, b.firstName), item: b.service, ...bill, ...(p ? { package: true, leftKobo: p.dueKobo } : {}) };
      }),
    ...ledger.sales
      .filter((x) => isToday(x.at) && !(x.bookingId && todayIds.has(x.bookingId)))
      .map((x) => ({ id: x.id, name: who(x.phone, x.name), item: x.item, totalKobo: x.totalKobo, paidKobo: paidOf(x), leftKobo: Math.max(0, owedOf(x)), saleId: x.id, ...(x.packageUse ? { package: true } : {}) })),
  ];

  // One booking as Today shows it: today's, or an earlier day's not finished yet.
  const appt = (b: (typeof bookings)[number]): TodayData["appts"][number] => {
    const sale = paidFor.get(b.id);
    const price = b.priceKobo ?? 0;
    const deposit = b.depositPaidKobo ?? 0;
    const free = freeWithTikka(b) && (!sale || sale.totalKobo === 0);
    const due = Math.max(0, b.depositCounts === false ? price : price - deposit);
    return {
      id: b.id,
      viewToken: b.viewToken,
      at: b.startsAt,
      endsAt: b.endsAt,
      personId: b.personId,
      personName: b.personName,
      askedId: b.askedId,
      askedName: b.askedName,
      askedTold: b.askedTold,
      time: timeLabel(b.startsAt),
      first: who(b.phone, b.firstName),
      phone: b.phone,
      service: b.service,
      online: b.source !== "owner",
      detail: b.detail,
      homeArea: b.homeArea,
      dueKobo: due,
      depositKobo: deposit,
      priceKobo: price > 0 || free ? price : null,
      free,
      maybeFree: !!b.claimId && !free && !sale && !deposit && !b.tikkaOffKobo,
      codeToCheck: free && b.status === "arrived" && !!b.claimId && unchecked.has(b.claimId),
      depositCounts: b.depositCounts !== false,
      tikkaOffKobo: b.tikkaOffKobo,
      status: b.status,
      package: sale ? null : packageOn(b),
      packageUsed: !!sale?.packageUse || missedUse.has(b.id),
      // One money line, the same as Calendar's (lib/bill.ts).
      billText: billLine(bookingBill(b, sale)),
      paid: sale ? { kobo: paidOf(sale), method: sale.payments[0]?.method ?? "cash", owedKobo: owedOf(sale), linkKobo: linkWaiting.get(sale.id), saleId: sale.id, item: sale.item } : null,
    };
  };

  const data: TodayData = {
    looks,
    files: deliveries
      ? {
          sent: Object.fromEntries(deliveries.map((x) => [x.bookingId, x])),
          business: { name: business.name, slug: business.slug, collections: (business.collections ?? []).map(({ id, name, serviceName }) => ({ id, name, serviceName })) },
          now: now.toISOString(),
        }
      : undefined,
    askBirthday:
      user.role === "owner"
        ? {
            phones: [...new Set([...todays.map((b) => b.phone), ...ledger.sales.filter((x) => isToday(x.at)).map((x) => x.phone)])].filter((p): p is string => !!p && !clients.find((c) => c.phone === p)?.note.birthday),
            reward: loyalty?.birthday?.on ? giftOffer(loyalty.birthday) : undefined,
          }
        : undefined,
    people: await getBookingPeople(user),
    peopleLocked: !plusUnlocked(business, now),
    rewards: rewardsByPhone,
    payLinks: limit.ready,
    greetingName: user.name && user.name !== "there" ? user.name : "",
    businessName: business.name,
    category: business.category,
    slug: business.slug,
    dateLabel: dayLabel(now),
    hour: Math.floor(watParts(now).minute / 60),
    appts: todays.map((b) => appt(b)),
    // Came in on an earlier day and never finished (no bill): they stay on Today until they are.
    earlier: nearby
      .filter((b) => b.status === "arrived" && watParts(b.startsAt).day < today && !paidFor.has(b.id))
      .sort((a, b) => a.startsAt.localeCompare(b.startsAt))
      .map((b) => ({
        ...appt(b),
        time: shortDate(b.startsAt).replace(/^\w+ /, ""),
        // How what's paid so far came in, for "Close this visit": "by payment link on 22 Nov".
        paidNote: b.depositPaidKobo
          ? `${b.depositMethod === "pay_link" ? "by payment link" : b.depositMethod === "cash" ? "in cash" : b.depositMethod === "card" ? "by card" : b.depositMethod === "transfer" ? "by transfer" : "online"} on ${shortDate(b.depositPaidAt ?? b.createdAt).replace(/^\w+ /, "")}`
          : undefined,
      })),
    walkIns: ledger.sales
      // Buying a package isn't a visit: its money is in "came in today" and End of day.
      .filter((s) => !s.bookingId && !s.packageId && !s.teamJob && isToday(s.at))
      .map((s) => ({
        id: s.id,
        at: s.at,
        time: timeLabel(s.at),
        name: who(s.phone, s.name),
        item: s.item,
        paidKobo: paidOf(s),
        method: s.payments[0]?.method ?? "cash",
        owedKobo: s.totalKobo - paidOf(s),
        linkKobo: linkWaiting.get(s.id),
        phone: s.phone,
        packageUsed: !!s.packageUse,
        // Paid today by someone whose booking today still shows money left: Today asks if it's for it.
        forBooking: paidOf(s) > 0 ? openBookingFor(s.phone, todays, (id) => paidFor.has(id), isToday)?.bookingId : undefined,
      })),
    tomorrow: { count: tomorrows.length, first: tomorrows[0] ? `${timeLabel(tomorrows[0].startsAt)}, ${who(tomorrows[0].phone, tomorrows[0].firstName)} · ${tomorrows[0].service}` : undefined },
    owed: owedList(ledger).map(({ sale, owedKobo }) => ({ saleId: sale.id, name: who(sale.phone, sale.name), item: sale.item, owedKobo, totalKobo: sale.totalKobo, paidKobo: paidOf(sale), phone: sale.phone, since: dayLabel(sale.at), linkKobo: linkWaiting.get(sale.id) })),
    // Options, per hour, per item, per person: one row, then "which one / how many" on New sale.
    services: business.services.map((s) =>
      needsChoice(s)
        ? {
            id: s.id,
            label: s.name,
            naira: priceBooking(s, {}, 0, undefined).totalNaira,
            item: { name: s.name, price: s.price, priceKind: s.priceKind, minutes: s.minutes, options: s.options, perPerson: s.perPerson, eventDay: s.eventDay, unit: s.unit, unitLabel: s.unitLabel, unitMin: s.unitMin, unitMax: s.unitMax, unitMinutes: s.unitMinutes },
          }
        : { id: s.id, label: s.name, naira: s.options?.[0]?.price ?? s.price ?? 0 },
    ),
    upcoming: nearby
      .filter((b) => b.phone && watParts(b.startsAt).day >= today && (b.status === "booked" || b.status === "arrived"))
      .sort((a, b) => a.startsAt.localeCompare(b.startsAt))
      .map((b) => {
        const day = watParts(b.startsAt).day;
        const sale = paidFor.get(b.id);
        return {
          bookingId: b.id,
          phone: b.phone!,
          name: who(b.phone, b.firstName),
          when: `${day === today ? "today" : day === todayKey(tomorrowStart) ? "tomorrow" : dayLabel(b.startsAt)}, ${timeLabel(b.startsAt)}`,
          item: b.detail ? `${b.service} · ${b.detail}` : b.service,
          billText: billLine(bookingBill(b, sale)),
          saleId: sale?.id,
          today: day === today,
        };
      }),
    takenTodayKobo: taken.totalKobo,
    takenBy: taken.by,
    bills,
    packages: packages.sold.filter((s) => soldState(s, today) === "active").map((s) => ({ id: s.id, phone: s.phone, service: s.service, title: packageService(s), left: visitsLeft(s), visits: s.visits })),
    demo: !isDbId(user.id),
    friendThanks: user.role === "owner" ? await friendThanks(user, business).catch(() => null) : null,
    photos: photosByPhone(clients),
    customers: clients
      .filter((c) => c.phone)
      .sort((a, b) => (b.lastVisit ?? b.next?.at ?? "").localeCompare(a.lastVisit ?? a.next?.at ?? ""))
      .map((c) => ({ name: c.name, phone: c.phone! })),
  };
  const missing = finishSetupMissing(business);
  const before = user.role === "owner" ? await getBefore(user, business).catch(() => null) : null;
  // The same steps as Your page's "Make your page fuller" (pageFuller()), most useful first; the row goes once they're done.
  const pageSteps = pageFuller(business, before ? Object.values(before).some(Boolean) : undefined);
  const pageTodo = pageSteps.filter((x) => !x.done);
  // The next full day (a wedding, an event, a day's studio hire), under Your day when one is booked.
  // Owners only: it has the customer's number and money.
  const fullDays = user.role === "owner" ? fullDaysAhead(nearby, business.services, today, (iso) => todayKey(new Date(iso))) : null;
  const graceDay =
    business.listingGraceUntil && new Date(business.listingGraceUntil).getTime() > now.getTime()
      ? new Date(new Date(business.listingGraceUntil).getTime() - 1).toLocaleDateString("en-GB", { day: "numeric", month: "long", timeZone: "Africa/Lagos" })
      : null;
  const listingPrompt = SEARCH_PITCH && missing.length === 0 && isDbId(business.id) && !business.listingTermsAt;
  // Tikkas that run out today or tomorrow and aren't used: a nudge to message them or give more time.
  const ending = clients
    .filter((c) => c.openTikka?.expiresAt && tikkaUseBy(c.openTikka.expiresAt, now).soon)
    .map((c) => ({ key: c.key, name: c.name.split(" ")[0], when: tikkaUseBy(c.openTikka!.expiresAt!, now).text.replace("Use by ", ""), booked: c.openTikka!.booked }))
    .sort((a, b) => (a.when === b.when ? a.name.localeCompare(b.name) : a.when === "today" ? -1 : 1));
  // Deposits: "You're approved. Deposits are on." once, or a nudge when the ID is approved but the
  // bank account isn't in yet (the deposit picked in setup waits for it).
  const real = isDbId(business.id);
  const [liveNotice, payState, setup, feeChoice] = real
    ? await Promise.all([dbDepositLiveNotice(business.id).catch(() => null), dbPayoutState(business.id).catch(() => null), getBookingSetup(user).catch(() => null), dbGetFeePayer(business.id).catch(() => null)])
    : [null, null, null, null];
  // The December 2026 fee: ask who pays it once, only businesses that take payments (or have an ID in).
  const askFee = !!feeChoice?.live && !feeChoice.chosen && !!payState?.kyc;
  // Tikka Plus ends within 3 days: a reminder with a way to renew.
  const plusLeft = business.plusUntil && new Date(business.plusUntil).getTime() > now.getTime() ? plusDaysLeft(business.plusUntil, now) : 0;
  // On Tikka Pro, Pro ending is what they're told about (Tikka Plus days may follow it).
  const plan = planOf(business, now);
  const planLeft = plan === "pro" ? plusDaysLeft(business.proUntil, now) : plusLeft;
  const plusEnding = planLeft > 0 && planLeft <= 3;
  // Your year on Tikka (free, lib/year.ts): from 15 December to the end of January, owners only.
  const yearCard = user.role === "owner" && yearCardSeason(now);
  // What Tikka Plus brought in this month (lib/plus-value.ts): one line, owners of real businesses with Plus on.
  const plusValue = real && plusLeft > 0 && user.role === "owner" ? await getPlusValue(user, business, { clients, loyalty, now }).catch(() => null) : null;
  const plusValueShown = !!plusValue && plusValue.visits > 0;
  // The Christmas sale: owners without Plus who can still buy their one month at the sale price.
  const plusState = real && plusLeft === 0 && user.role === "owner" ? await dbPlusState().catch(() => null) : null;
  const plusSale = plusState?.sale && plusState.sale.priceKobo < plusState.priceKobo ? plusState.sale : null;
  // Customers who picked a time and didn't finish paying (owners only: it shows their numbers).
  const unpaid = real && user.role === "owner" ? await dbUnpaidHolds(business.id).catch(() => []) : [];
  // Follow up: people worth a message today (owners only: the list holds numbers).
  // Transfers customers say they sent, waiting for the owner's Got it (owners only: numbers).
  const transfers = real && user.role === "owner" ? await dbWaitingTransfers(business.id).catch(() => []) : [];
  // Copied the account number over 10 minutes ago without saying they sent it: they may have paid (15 Dec 2026).
  const maybePaid = real && user.role === "owner" ? probablyPaid(await dbUnsentTransfers(business.id).catch(() => [])) : [];
  // Less than the deposit came in, or money to send back (15 Dec 2026).
  const partPaid = real && user.role === "owner" ? await dbPartPaidTransfers(business.id).catch(() => []) : [];
  const followUpPage = user.role === "owner" ? await getFollowUp(user, business, now, clients).catch(() => null) : null;
  const followUp = followUpPage?.items ?? [];
  const jobMarks = await getJobMarks(user, business).catch(() => []);
  // Quick things to set up, done in the assistant's chat (Tikka Plus, lib/spark-setup.ts).
  const setupList =
    SPARK_ON && followUpPage && (!real || plusLeft > 0)
      ? setupJobs({ business, gaps: followUpPage.services, aftercare: followUpPage.aftercare, backOffer: followUpPage.backOffer, marks: jobMarks, now: new Date() })
      : [];
  // Last month's report, for the first 10 days of a month (lib/month-report.ts).
  const news = user.role === "owner" ? reportNews(clients, ledger, now) : null;
  // Things to do (lib/jobs.ts): one list of what to do now, owners only (it holds numbers). It takes
  // over the cards for payments to check, Follow up and Tikkas ending; "Didn't finish paying" keeps
  // its own card (it confirms transfers in place).
  const priceOffers = user.role === "owner" ? await getPriceOffers(user, business).catch(() => null) : null;
  // Asked once: do they want clients to tell them their budget? Off until they answer.
  const askBudgets = priceOffers?.on === null && missing.length === 0 && (real ? !!setup?.enabled : true) && business.services.some((s) => takesBudget(s) && bookableOnline(s));
  const todo =
    user.role === "owner"
      ? workOutJobs({
          now,
          businessName: business.name,
          link: `${siteUrl()}/${business.slug}`,
          payments: transfers.length + maybePaid.length + partPaid.length,
          team: [...passJobs(await getPasses(user, business).catch(() => []), now), ...teamJobs(await getQuotes(user, business).catch(() => []), now)],
          budgets: priceOffers?.offers.filter((o) => o.status === "waiting").map((o) => ({ name: o.name ?? "Someone", service: o.service, askedKobo: o.askedKobo, listKobo: o.listKobo })),
          quoteRequests: (await getQuoteRequests(user, business).catch(() => [])).map((r) => ({ name: r.firstName, service: r.service })),
          owed: owedList(ledger).map(({ sale, owedKobo }) => ({ saleId: sale.id, phone: sale.phone, name: who(sale.phone, sale.name), item: sale.item, owedKobo, at: sale.at, linkWaiting: linkWaiting.has(sale.id) })),
          packages: packageNudges(
            packages.sold.map((s) => ({ ...s, name: who(s.phone, s.name) })),
            // Visits already booked don't need a reminder.
            [...coveredBookings(packages.sold, nearby.filter((b) => (b.status === "booked" || b.status === "arrived") && !b.claimId && !paidFor.has(b.id)), (iso) => watParts(iso).day).values()].reduce((m, p) => m.set(p.id, (m.get(p.id) ?? 0) + 1), new Map<string, number>()),
            { now, today, business: business.name, site: siteUrl() },
          ),
          // Paid in parts: asking for the next payment is Tikka Plus.
          parts:
            !real || plusLeft > 0
              ? nearby
                  .filter((b) => b.plan && b.status === "booked" && !b.paidInFull && !paidFor.has(b.id) && new Date(b.startsAt) > now)
                  // Says they've sent it: checking it comes first.
                  .filter((b) => !transfers.some((t) => t.phone && t.phone === b.phone))
                  .map((b) => ({ bookingId: b.id, phone: b.phone, name: who(b.phone, b.firstName), service: b.service, startsAt: b.startsAt, token: b.viewToken, priceKobo: b.priceKobo, depositPaidKobo: b.depositPaidKobo, plan: b.plan! }))
              : [],
          tomorrow: tomorrows
            .filter((b) => b.status === "booked")
            .map((b) => ({ bookingId: b.id, phone: b.phone, name: who(b.phone, b.firstName), service: b.service, startsAt: b.startsAt, token: b.viewToken, leftKobo: packageOn(b)?.dueKobo ?? bookingBill(b, paidFor.get(b.id)).leftKobo })),
          tikkas: clients
            // Only the current drop's Tikkas, like Follow up (lib/follow-up.ts currentDropId()).
            .filter((c) => c.phone && c.openTikka?.expiresAt && !c.openTikka.booked && !!currentDrop && c.openTikka.dropId === currentDrop && watParts(c.openTikka.expiresAt).day === today)
            .map((c) => ({ key: c.key, phone: c.phone, name: c.name, reward: c.openTikka!.reward })),
          followUps: followUp,
          hours: business.hours,
          tomorrowCount: tomorrows.filter((b) => b.status !== "cancelled" && b.status !== "held").length,
          canBook: real ? !!setup?.enabled : business.services.length > 0,
          marks: jobMarks,
          setup: setupList.length ? { count: setupList.length, first: setupList[0].title, assistant: assistantName(business), ask: SETUP_ASK } : null,
          report: news ? { month: news.month, name: monthName(news.month), line: news.line, full: !real || plusLeft > 0 } : null,
          // Today's status idea (Tikka Plus): only its title here, so no free times are read.
          status: READY_POSTS && (!real || plusLeft > 0) ? { title: statusToday(await statusInput(user, business, now)).title } : null,
        })
      : [];
  const dep = setup?.deposit;
  // Take deposits: at the top until deposits work (owners only; they may have skipped it in setup).
  const depositCard =
    real && user.role === "owner" && payState && !liveNotice
      ? takeDeposits({
          kyc: payState.kyc,
          hasBank: (!!payState.payout && payState.payout.mode === paystackMode()) || payState.transfer.ready,
          deposit: dep && dep.mode !== "off" ? depositText({ mode: dep.mode, percent: dep.percent, fixedKobo: dep.fixedKobo }) : null,
        })
      : null;
  // Direct transfers switched on: owners paid through Paystack before, without their full number yet.
  const directNew =
    real &&
    user.role === "owner" &&
    !!payState?.transfer.on &&
    !!payState.payout &&
    !payState.transfer.hasNumber &&
    !(await earlyAccessState(business.id, "payments").catch(() => ({ dismissed: [] as string[] }))).dismissed.includes("direct_transfers");
  // The plan has ended with clients' files still in the gallery: they're deleted 30 days after.
  const filesGoing = real && user.role === "owner" && plusLeft <= 0 ? await filesEnding(business).catch(() => null) : null;
  const prompts = !!filesGoing || !!liveDrop || missing.length > 0 || pageTodo.length > 0 || listingPrompt || yearCard || !!liveNotice || !!depositCard || askFee || askBudgets || plusEnding || plusValueShown || !!plusSale || unpaid.length > 0 || todo.length > 0 || (ending.length > 0 && user.role !== "owner") || directNew;
  return (
    <>
      <div className="mx-auto max-w-6xl px-4 pt-5 sm:px-6 lg:px-8 lg:pt-8">
        <TodayHeader d={data} />
      </div>
      {prompts && (
        // Setup prompts above Today, inside the same side margins.
        <div className="mx-auto grid max-w-6xl gap-3 px-4 pt-5 sm:px-6 lg:px-8">
        {filesGoing && <FilesEndNotice on={deletedOn(filesGoing.endsOn)} days={daysToDeletion(filesGoing.endsOn, now)} link />}
        {depositCard && <TakeDepositsCard card={depositCard} />}
        {directNew && <TransfersOnCard />}
        {unpaid.length > 0 && <UnpaidHolds rows={unpaid} business={business.name} />}
        {todo.length > 0 && <ThingsToDo jobs={todo} spark={SPARK_ON && (!real || plusLeft > 0)} plus={!real || plusLeft > 0} assistant={assistantName(business)} />}
        {liveNotice && <DepositsLiveCard deposit={liveNotice.deposit} />}
        {liveDrop && dropToday && (
          <section className="grid gap-3 rounded-card border border-line bg-surface-raised p-4" aria-labelledby="t-drop">
            <div className="flex items-center gap-3">
              <span className="relative grid size-10 shrink-0 place-items-center rounded-pill bg-gold-soft text-ink">
                <Ticket size={20} aria-hidden="true" />
                <span className="absolute -top-0.5 -right-0.5 size-3 rounded-pill border-2 border-surface-raised bg-success" aria-hidden="true" />
              </span>
              <span className="min-w-0 flex-1">
                <b id="t-drop" className="block text-[17px] leading-snug">Your offer is live</b>
                <span className="text-caption text-ink-muted">
                  {liveDrop.name} · ends {shortDate(liveDrop.endsAt)}
                </span>
              </span>
            </div>
            <div className="grid grid-cols-3 gap-2">
              {(
                [
                  [dropToday.claimed, "claimed today"],
                  [dropToday.cameIn, "came in today"],
                  [dropToday.booked, "booked for today"],
                ] as const
              ).map(([n, label]) => (
                <span key={label} className="rounded-md bg-surface-sunken px-3 py-2.5 text-[13px] leading-tight text-ink-muted">
                  <b className="block font-mono text-[22px] leading-tight font-bold text-ink">{n}</b>
                  {label}
                </span>
              ))}
            </div>
            <p className="text-caption text-ink-muted">
              So far: {liveDrop.claimed} claimed · {liveDrop.redeemed} came in · {Math.max(0, liveDrop.total - liveDrop.claimed)} of {liveDrop.total} left
            </p>
            <Link href={`/app/drops/${liveDrop.id}`} className="btn btn-secondary min-h-11">
              See how your offer is doing
              <ChevronRight size={18} aria-hidden="true" />
            </Link>
          </section>
        )}
        {askBudgets && <BudgetAskCard />}
        {askFee && <FeeChangedCard hasPayments={!!payState?.payout} />}
        {plusSale && plusState && (
          <PlusSaleCard price={priceLabel(plusSale.priceKobo)} was={priceLabel(plusState.priceKobo)} lastDay={lastDayLabel(plusSale.endsAt)} endsAt={plusSale.endsAt} />
        )}
        {plusValueShown && <PlusValueLine value={plusValue!} />}
        {plusEnding && (
          <Link href="/app/plus" className="flex min-h-14 items-center gap-3 rounded-card border border-line bg-surface-raised px-4 py-3">
            <span className="text-body min-w-0 flex-1">
              <b>Your {PLAN_NAMES[plan]} ends {planLeft === 1 ? "within a day" : `in ${planLeft} days`}.</b> Renew to keep {assistantName(business)}&apos;s full list{LIMITED_OFFERS && ", your offers"} and your loyalty card going.
            </span>
            <span className="text-label shrink-0 text-brand">Renew</span>
          </Link>
        )}
        {yearCard && (
          <Link href="/app/year" className="flex min-h-14 items-center gap-3 rounded-card border border-line bg-surface-raised px-4 py-3">
            <CalendarHeart size={20} className="shrink-0 text-brand" aria-hidden="true" />
            <span className="text-body min-w-0 flex-1">
              <b>Your {reviewYear(now)} on Tikka is ready.</b> Your clients, your busiest month and what you booked most.
            </span>
            <span className="text-label shrink-0 text-brand">See it</span>
          </Link>
        )}
        {missing.length > 0 && (
          // A business set up the old way: three quick questions for the new screens (docs/DB_MOVE.md step 8).
          <Link href="/app/finish" className="flex items-center gap-3 rounded-card border-2 border-brand bg-brand-soft px-4 py-3.5">
            <span className="grid size-10 shrink-0 place-items-center rounded-pill bg-brand text-on-brand">
              <Sparkles size={20} aria-hidden="true" />
            </span>
            <span className="min-w-0 flex-1">
              <b className="block text-[17px]">Finish setting up</b>
              <span className="text-caption text-ink-muted">What you do, where you work and your booking rules. Takes a minute.</span>
            </span>
            <ChevronRight size={20} className="shrink-0 text-brand" aria-hidden="true" />
          </Link>
        )}
        {missing.length === 0 && pageTodo.length > 0 && (
          // One slim row until Make your page fuller is done.
          <Link href="/app/page" className="flex min-h-12 min-w-0 items-center gap-2.5 rounded-pill border border-line bg-surface-raised px-4 text-[15px]">
            <Globe size={18} className="shrink-0 text-brand" aria-hidden="true" />
            <span className="min-w-0 flex-1 truncate">
              <b>Make your page fuller</b> <span className="text-ink-muted">· {pageTodo[0].title.toLowerCase()}</span>
            </span>
            <span className="text-caption shrink-0 text-ink-muted">
              {pageSteps.length - pageTodo.length} of {pageSteps.length}
            </span>
            <ChevronRight size={18} className="shrink-0 text-ink-muted" aria-hidden="true" />
          </Link>
        )}
        {listingPrompt && (
          // Tikka's search (20261218100000_listing_journey.sql): a choice with terms. Businesses listed
          // before them have until their date; everyone else is invited once setup is done.
          <Link href="/app/settings/listing" className={`flex items-center gap-3 rounded-card border-2 px-4 py-3.5 ${graceDay ? "border-gold bg-gold-soft" : "border-line bg-surface-raised"}`}>
            <span className="grid size-10 shrink-0 place-items-center rounded-pill bg-ink text-surface">
              <MapPin size={20} aria-hidden="true" />
            </span>
            <span className="min-w-0 flex-1">
              <b className="block text-[17px]">{graceDay ? "Stay in Tikka's search" : "Get listed on Tikka"}</b>
              <span className="text-caption text-ink-muted">
                {graceDay ? `Accept the listing terms by ${graceDay} and add a photo of your space.` : "Clients searching for a service near them find you, free for now. About 3 minutes."}
              </span>
            </span>
            <ChevronRight size={20} className="shrink-0 text-ink-muted" aria-hidden="true" />
          </Link>
        )}
        {ending.length > 0 && user.role !== "owner" && (
          <section className="grid gap-1 rounded-card border-2 border-gold bg-gold-soft px-4 py-3" aria-label="Tikkas running out">
            <p className="flex items-center gap-2 text-[17px] font-bold">
              <Ticket size={18} aria-hidden="true" /> {ending.length === 1 ? "A Tikka runs out soon" : `${ending.length} Tikkas run out soon`}
            </p>
            {ending.slice(0, 5).map((e) => (
              <Link key={e.key} href={`/app/leads/${encodeURIComponent(e.key)}`} className="flex min-h-11 items-center gap-2 text-body">
                <span className="min-w-0 flex-1 truncate">
                  <b>{e.name}</b> <span className="text-ink-muted">· ends {e.when}{e.booked ? " · booked" : " · not booked"}</span>
                </span>
                <ChevronRight size={18} className="shrink-0 text-ink-muted" aria-hidden="true" />
              </Link>
            ))}
          </section>
        )}
        </div>
      )}
      <TrackOnce event={EVENTS.todayOpened} />
      <TodayScreen d={data} fullDay={fullDays?.next ? <FullDayCard w={fullDays} business={business.name} /> : undefined} />
    </>
  );
}
