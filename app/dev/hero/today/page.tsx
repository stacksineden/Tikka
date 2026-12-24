import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { BottomBar, MobileHeader, type AccountSummary } from "@/components/dashboard/Nav";
import { TodayHeader, TodayScreen, type TodayAppt, type TodayData } from "@/components/today/TodayScreen";

// DEV ONLY: the real Today screen with a made-up business's day, to take the homepage hero's picture
// from. Nothing here is a real customer.

const appt = (id: string, hour: number, time: string, first: string, service: string, price: number, deposit: number, status: TodayAppt["status"] = "booked"): TodayAppt => ({
  id,
  at: `2027-01-09T${String(hour - 1).padStart(2, "0")}:00:00Z`,
  endsAt: `2027-01-09T${String(hour).padStart(2, "0")}:30:00Z`,
  billText: "",
  time,
  first,
  service,
  dueKobo: (price - deposit) * 100,
  depositKobo: deposit * 100,
  priceKobo: price * 100,
  depositCounts: true,
  status,
  paid: null,
});

// Two studios, each before (?after=0) and after the booking the hero shows landing.
const STUDIOS = {
  glow: {
    name: "Glow Studio", initials: "GS", greeting: "Amaka", category: "Beauty", slug: "glowstudio", came: 0,
    appts: [appt("a1", 10, "10:00am", "Ada", "Bridal trial", 60000, 18000), appt("a3", 16, "4:00pm", "Tolu", "Birthday glam", 40000, 12000)],
    lands: appt("a2", 13, "1:00pm", "Bisi", "Creative glam", 35000, 10500),
  },
  imole: {
    name: "Imọlẹ Studio", initials: "IS", greeting: "Dayo", category: "Photography", slug: "imole-studio", came: 0,
    appts: [appt("b1", 11, "11:00am", "Ife", "Family portraits", 90000, 27000), appt("b2", 13, "1:00pm", "Chidi", "Headshots", 35000, 10500)],
    lands: appt("b3", 15, "3:00pm", "Kunle", "Birthday portraits", 60000, 18000),
  },
} as const;

function dayOf(who: keyof typeof STUDIOS, after: boolean): TodayData {
  const x = STUDIOS[who];
  const came = after ? x.lands.depositKobo : 0;
  return {
    people: [], peopleLocked: false, rewards: {}, payLinks: true, greetingName: x.greeting, businessName: x.name, category: x.category, slug: x.slug,
    dateLabel: "Saturday 9 January", hour: 9, appts: after ? [...x.appts, x.lands] : [...x.appts], walkIns: [], packages: [], tomorrow: { count: 2, first: "11:00am" },
    owed: [{ saleId: "s1", name: "Ngozi", item: "Lash set", owedKobo: 1200000, totalKobo: 2500000, paidKobo: 1300000, since: "4 Jan" }],
    services: [], upcoming: [], customers: [], takenTodayKobo: came, takenBy: came ? { transfer: came } : {}, bills: [], demo: false,
  };
}

export default function Page({ searchParams }: { searchParams: Promise<{ who?: string; after?: string }> }) {
  if (process.env.NODE_ENV === "production") notFound();
  return (
    <Suspense>
      <Today searchParams={searchParams} />
    </Suspense>
  );
}

async function Today({ searchParams }: { searchParams: Promise<{ who?: string; after?: string }> }) {
  await connection();
  const sp = await searchParams;
  const who = sp.who === "imole" ? "imole" : "glow";
  const d = dayOf(who, sp.after === "1");
  const account: AccountSummary = { businessName: d.businessName, initials: STUDIOS[who].initials, email: "owner@example.com", rating: 4.8, dropLive: false, newDirection: true, plusUntil: "2027-02-08T00:00:00Z" };
  return (
    <div className="min-h-dvh bg-surface pb-24">
      <MobileHeader account={account} />
      <main className="grid gap-1 pt-5">
        <div className="px-4">
          <TodayHeader d={d} />
        </div>
        <TodayScreen d={d} />
      </main>
      <BottomBar account={account} path="/app" />
    </div>
  );
}
