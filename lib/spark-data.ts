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
import { currentDropId } from "@/lib/follow-up";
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
import { sparkPeople } from "@/lib/spark-people";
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
    ask: { words: "It's been 5 weeks since your soft glam, so you might be due for the next one." },
  },
  {
    name: "Ngozi Eze",
    phone: "08000000102",
    why: "Hasn't used their Tikka · Free lash refill",
    rank: 2,
    ask: { words: "You still have a free lash refill with us." },
  },
  {
    name: "Halima Bello",
    phone: "08000000103",
    why: "Birthday next week · 3 visits",
    rank: 2,
    ask: { words: "Your birthday is coming up 🎉 Come and treat yourself." },
  },
  {
    name: "Ifeoma Obi",
    phone: "08000000104",
    why: "One visit from a free soft glam on her loyalty card",
    rank: 3,
    ask: { words: "You're one visit away from a free soft glam." },
  },
  {
    name: "Ruth Okon",
    phone: "08000000105",
    why: "4 visits · last one 9 weeks ago",
    rank: 4,
    ask: { words: "It's been a while since your last visit, how are you?" },
  },
];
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

  // Who to ask for a free time, and why now (lib/spark-people.ts).
  const people = sparkPeople({
    followUps: followUp?.items ?? [],
    clients,
    upcoming: new Set(bookings.filter((b) => b.status === "booked" && b.phone).map((b) => b.phone)),
    currentDrop,
    now,
  });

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
