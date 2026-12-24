import "server-only";

// What Spark knows (lib/spark.ts): the business's own facts, read through
// the same loaders Today uses. Owners only: it holds customers' numbers (rule 4).
import { bookingBill } from "@/lib/bill";
import { bestDays } from "@/lib/best-days";
import { getBookings } from "@/lib/bookings-data";
import { watInstant, watParts } from "@/lib/bookings";
import { getClients } from "@/lib/clients-data";
import { nameFor, namesByPhone } from "@/lib/clients";
import { getFollowUp } from "@/lib/follow-up-data";
import { currentDropId, kindLabel } from "@/lib/follow-up";
import { getLedger } from "@/lib/ledger-data";
import { getDrops, isDbId } from "@/lib/data";
import { depositsOf, moneyBetween, owedList, weekStart } from "@/lib/ledger";
import { priceText } from "@/lib/page";
import { siteUrl } from "@/lib/supabase/env";
import { place } from "@/lib/format";
import { assistantName } from "@/lib/assistant-name";
import { getJobMarks } from "@/lib/jobs-data";
import { plusUnlocked } from "@/lib/plus";
import { setupJobs } from "@/lib/spark-setup";
import { getSavedReplies } from "@/lib/spark-replies-data";
import type { SparkFacts, SparkPerson } from "@/lib/spark";
import type { Business, SessionUser } from "@/lib/types";

const DAY = 86_400_000;

/** Demo only: one of each reason Spark has for asking someone (numbers no one has). */
const EXAMPLE_PEOPLE: SparkPerson[] = [
  {
    name: "Kemi Adeyemi",
    phone: "08000000101",
    why: "Due back · soft glam 5 weeks ago",
    rank: 1,
  },
  {
    name: "Ngozi Eze",
    phone: "08000000102",
    why: "Hasn't used their Tikka · Free lash refill",
    rank: 2,
    offer: "free lash refill",
  },
  {
    name: "Halima Bello",
    phone: "08000000103",
    why: "Asked you to tell her when a time opens",
    rank: 2,
  },
  {
    name: "Ifeoma Obi",
    phone: "08000000104",
    why: "One visit from a free soft glam on her loyalty card",
    rank: 3,
  },
  {
    name: "Ruth Okon",
    phone: "08000000105",
    why: "4 visits · last one 9 weeks ago",
    rank: 4,
  },
];
/** Follow up's reasons, most worth a free time first. */
const RANK: Record<string, number> = {
  started: 0,
  due: 1,
  next_visit: 2,
  expiring: 2,
  unused: 2,
  friend: 3,
  back: 4,
  claimed: 5,
  card: 6,
  review: 9,
};

export async function getSparkFacts(
  user: SessionUser,
  business: Business,
  now = new Date(),
): Promise<SparkFacts> {
  const today = watParts(now).day;
  const start = new Date(watInstant(today, 0));
  const monthKey = today.slice(0, 7);
  const monthStart = new Date(watInstant(`${monthKey}-01`, 0));
  const [y, m] = monthKey.split("-").map(Number);
  const lastMonthStart = new Date(
    watInstant(
      `${m === 1 ? y - 1 : y}-${String(m === 1 ? 12 : m - 1).padStart(2, "0")}-01`,
      0,
    ),
  );
  const lastMonthSameDay = new Date(
    lastMonthStart.getTime() + (now.getTime() - monthStart.getTime()),
  );

  const [coming, ledger, clients, older, drops] = await Promise.all([
    // A year ahead: a wedding's deposit or part payment counts in this month's money.
    getBookings(user, start, new Date(start.getTime() + 370 * DAY)),
    getLedger(user),
    getClients(user),
    getBookings(user, lastMonthStart, start),
    getDrops(user, now).catch(() => []),
  ]);
  const bookings = coming.filter((b) => new Date(b.startsAt).getTime() < start.getTime() + 8 * DAY);
  // Only the current drop's unused Tikkas are worth asking about (like Follow up).
  const currentDrop = currentDropId(drops);
  const names = namesByPhone(clients);
  const who = (phone: string | undefined, typed: string) =>
    nameFor(names, phone, typed);
  const paidFor = new Map(
    ledger.sales.filter((s) => s.bookingId).map((s) => [s.bookingId!, s]),
  );
  const [followUp, saved, marks] = await Promise.all([
    getFollowUp(user, business, now, clients).catch(() => null),
    getSavedReplies(business.id).catch(() => []),
    getJobMarks(user, business).catch(() => []),
  ]);

  // Who to ask for a free time: Follow up's people, then open Tikkas and regulars not back lately.
  const people: SparkPerson[] = [];
  const seen = new Set<string>();
  const upcoming = new Set(
    bookings
      .filter((b) => b.status === "booked" && b.phone)
      .map((b) => b.phone),
  );
  for (const f of followUp?.items ?? []) {
    if (
      !f.phone ||
      seen.has(f.phone) ||
      upcoming.has(f.phone) ||
      f.kind === "review" ||
      f.kind === "card"
    )
      continue;
    seen.add(f.phone);
    people.push({
      name: f.name,
      phone: f.phone,
      why: `${kindLabel(f.kind)} · ${f.why}`,
      rank: RANK[f.kind] ?? 7,
    });
  }
  for (const c of clients) {
    if (
      !c.phone ||
      seen.has(c.phone) ||
      upcoming.has(c.phone) ||
      c.owedKobo > 0
    )
      continue;
    if (c.openTikka && !c.openTikka.booked && !!currentDrop && c.openTikka.dropId === currentDrop) {
      seen.add(c.phone);
      people.push({
        name: c.name,
        phone: c.phone,
        why: `Hasn't used their Tikka · ${c.openTikka.reward}`,
        rank: 2,
        offer: c.openTikka.reward.toLowerCase(),
      });
    } else if (
      c.visits >= 2 &&
      c.lastVisit &&
      now.getTime() - new Date(c.lastVisit).getTime() > 35 * DAY
    ) {
      seen.add(c.phone);
      const weeks = Math.round(
        (now.getTime() - new Date(c.lastVisit).getTime()) / (7 * DAY),
      );
      people.push({
        name: c.name,
        phone: c.phone,
        why: `${c.visits} visits · last one ${weeks} weeks ago`,
        rank: 4,
      });
    }
  }

  // The demo's sample day has few past customers: made-up ones show what Spark picks (labelled as examples).
  const examplePeople = !isDbId(business.id) && people.length < 3;
  if (examplePeople) people.push(...EXAMPLE_PEOPLE);

  const all = [...older, ...coming];
  const month = moneyBetween(ledger, depositsOf(all), monthStart, now);
  const last = moneyBetween(
    ledger,
    depositsOf(all),
    lastMonthStart,
    lastMonthSameDay,
  );
  const week = moneyBetween(ledger, depositsOf(all), weekStart(now), now);

  const counts = (b: (typeof coming)[number]) => b.status !== "cancelled" && b.status !== "held";
  const fact = (b: (typeof coming)[number]) => ({
    id: b.id,
    name: who(b.phone, b.firstName),
    phone: b.phone,
    service: b.service,
    startsAt: b.startsAt,
    endsAt: b.endsAt,
    status: b.status,
    leftKobo: bookingBill(b, paidFor.get(b.id)).leftKobo,
    token: b.viewToken,
    saleId: paidFor.get(b.id)?.id,
  });

  return {
    business: business.name,
    owner: (user.name && user.name !== "there"
      ? user.name
      : business.name
    ).split(/\s+/)[0],
    link: `${siteUrl()}/${business.slug}`.replace(/^https?:\/\//, ""),
    now: now.toISOString(),
    hours: business.hours,
    services: business.services
      .filter((s) => !s.quote)
      .map((s) => ({ name: s.name, price: priceText(s), minutes: s.minutes })),
    bookings: bookings.filter(counts).map(fact),
    // Further ahead: only so a wedding in March can be found when the owner asks to move it.
    later: coming.filter((b) => b.status === "booked" && new Date(b.startsAt).getTime() >= start.getTime() + 8 * DAY).map(fact),
    owed: owedList(ledger)
      .filter(({ sale }) => watParts(sale.at).day < today)
      .map(({ sale, owedKobo }) => ({
        name: who(sale.phone, sale.name),
        phone: sale.phone,
        item: sale.item,
        owedKobo,
        at: sale.at,
        saleId: sale.id,
      })),
    people,
    examplePeople,
    place: place(business.area, business.city),
    assistant: assistantName(business),
    goesToCustomers: business.workPlace === "home" || business.workPlace === "both",
    saved,
    best: bestDays(clients, business.hours, now),
    setup:
      followUp && plusUnlocked(business)
        ? setupJobs({ business, gaps: followUp.services, aftercare: followUp.aftercare, backOffer: followUp.backOffer, marks, now: new Date() })
        : [],
    money: {
      monthInKobo: month.inKobo,
      monthSpentKobo: month.spentKobo,
      lastMonthInKobo: last.inKobo,
      weekInKobo: week.inKobo,
    },
  };
}
