import "@/components/business/site.css";
import { statSync } from "node:fs";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { BottomBar, MobileHeader, type AccountSummary } from "@/components/dashboard/Nav";
import { ClientFilesPage } from "@/components/files/ClientFilesPage";
import { FollowUpScreen } from "@/components/follow-up/FollowUpScreen";
import { TodayHeader, TodayScreen, type TodayAppt, type TodayData } from "@/components/today/TodayScreen";
import { birthdayMessage, birthdayReward, birthdaySoon, dayMonth } from "@/lib/birthdays";
import type { ClientPage } from "@/lib/client-files-data";

// DEV ONLY: the screens in Bisi's story on the homepage (components/landing/BisiStory.tsx) that the
// hero doesn't have. The real components, with the hero's made-up Glow Studio. scripts/story-screens.mjs
// takes the pictures. /dev/story/today | files | birthday

const account: AccountSummary = { businessName: "Glow Studio", initials: "GS", email: "owner@example.com", rating: 4.8, dropLive: false, newDirection: true, plusUntil: "2027-02-08T00:00:00Z" };

const appt = (id: string, hour: number, time: string, first: string, service: string, price: number, deposit: number, more: Partial<TodayAppt> = {}): TodayAppt => ({
  id, at: `2027-01-09T${String(hour - 1).padStart(2, "0")}:00:00Z`, endsAt: `2027-01-09T${String(hour).padStart(2, "0")}:30:00Z`, billText: "", time, first, service,
  dueKobo: (price - deposit) * 100, depositKobo: deposit * 100, priceKobo: price * 100, depositCounts: true, status: "booked", paid: null, ...more,
});

function Today() {
  const d: TodayData = {
    people: [], peopleLocked: false, rewards: {}, payLinks: true, greetingName: "Amaka", businessName: "Glow Studio", category: "Beauty", slug: "glowstudio", dateLabel: "Saturday 9 January", hour: 14,
    appts: [appt("a2", 13, "1:00pm", "Bisi", "Creative glam", 35000, 10500, { status: "arrived" }), appt("a3", 16, "4:00pm", "Tolu", "Birthday glam", 40000, 12000)],
    walkIns: [], packages: [], tomorrow: { count: 2, first: "11:00am" }, owed: [], services: [], upcoming: [], customers: [], takenTodayKobo: 5_250_000, takenBy: { transfer: 5_250_000 }, bills: [], demo: false,
  };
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

function Birthday() {
  const today = "2027-02-21";
  const reward = birthdayReward({ birthday: "03-14" }, { on: true, days: 7, reward: { kind: "own", text: "Free lashes with your birthday glam" }, startedAt: "2027-01-01T09:00:00Z" }, today)!;
  const message = birthdayMessage({ name: "Bisi", business: "Glow Studio", days: 21, day: reward.day, reward, link: "usetikka.com/glowstudio" });
  return (
    <div className="min-h-dvh bg-surface pb-24">
      <MobileHeader account={account} />
      <main className="grid gap-5 px-4 pt-4">
        <FollowUpScreen
          items={[{ phone: "2348030000005", clientKey: null, name: "Bisi", kind: "birthday", ref: `${reward.day}:21`, also: [], why: `${dayMonth(reward.day)}, ${birthdaySoon(21)} · ${reward.label}`, message }]}
          cameBack={{ sent: 0, came: 0 }}
          backOffer={null}
          defaultOffer=""
          services={[]}
        />
      </main>
      <BottomBar account={account} path="/app/follow-up" />
    </div>
  );
}

function Files() {
  const dir = "public/dev/hero/src";
  const files = ["glow-service.webp", "glow.webp"].map((id) => ({ id, name: id, kind: "photo", mime: "image/webp", bytes: statSync(`${dir}/${id}`).size * 40, preview: true }));
  const page = { name: "Bisi", what: "Creative glam", sentAt: "2027-01-09T16:00:00Z", live: true, files } as unknown as ClientPage;
  return <ClientFilesPage token="../../dev/hero/src" page={page} from={{ name: "Glow Studio", slug: "glowstudio", color: "#9C3B5C", onColor: "#FFFFFF", made: true }} now="2027-01-09T16:00:00Z" />;
}

async function View({ params }: PageProps<"/dev/story/[view]">) {
  await connection();
  const { view } = await params;
  if (view === "today") return <Today />;
  if (view === "birthday") return <Birthday />;
  if (view === "files") return <Files />;
  notFound();
}

export default function Page(props: PageProps<"/dev/story/[view]">) {
  if (process.env.NODE_ENV === "production") notFound();
  return (
    <Suspense>
      <View {...props} />
    </Suspense>
  );
}
