import type { Metadata } from "next";
import { Cake } from "lucide-react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { BirthdayChange, BirthdayLink, BirthdaySetup, SendBirthday } from "@/components/birthdays/BirthdayOwner";
import { ClientPhoto } from "@/components/clients/ClientPhoto";
import { PlusGate } from "@/components/plus/PlusGate";
import { LoadingGrid } from "@/components/ui/Loading";
import { BIRTHDAY_WINDOWS, birthdayIdeas, birthdayMessage, birthdayReward, birthdaySoon, dayMonth, REMIND_DAYS, reminderDue } from "@/lib/birthdays";
import { birthdayMemory } from "@/lib/birthday-memory";
import { watParts } from "@/lib/bookings";
import { getLooks } from "@/lib/client-files-data";
import { daysToBirthday } from "@/lib/clients";
import { getClients } from "@/lib/clients-data";
import { getBusiness } from "@/lib/data";
import { getFollowUpMarks } from "@/lib/follow-up-data";
import { rewardLabel } from "@/lib/loyalty";
import { getLoyalty } from "@/lib/loyalty-data";
import { plusUnlocked } from "@/lib/plus";
import { getOwnerUser } from "@/lib/session";
import { siteUrl } from "@/lib/supabase/env";

// Birthdays (lib/birthdays.ts). Owners only. First the reward; then the link to share and who has a
// birthday coming up. Collecting birthdays is free; who's next and the reminders are Tikka Plus.

export const metadata: Metadata = { title: "Birthdays" };

const AHEAD_DAYS = 60;

async function Birthdays() {
  await connection();
  const user = await getOwnerUser();
  if (!user) redirect("/app/redeem");
  const b = await getBusiness(user);
  if (!b) redirect("/app");
  const now = new Date();
  const today = watParts(now).day;
  const [data, clients, marks] = await Promise.all([getLoyalty(user), getClients(user), getFollowUpMarks(user, b)]);
  const p = data.birthday;
  const ideas = birthdayIdeas(b.category);
  const known = clients.filter((c) => c.phone && c.note.birthday);
  const soon = known
    .map((c) => ({ c, days: daysToBirthday(c.note.birthday!, today) }))
    .filter((x) => x.days <= AHEAD_DAYS)
    .sort((x, y) => x.days - y.days || x.c.name.localeCompare(y.c.name));
  const plus = plusUnlocked(b, now);
  const link = `${siteUrl()}/${b.slug}`;
  // Photos in the gallery of those whose reminder could be due: the message can go with one.
  const looks = plus ? await getLooks(user, b.id, soon.filter((x) => x.days <= REMIND_DAYS && !x.c.next).map((x) => x.c.phone!)).catch((): Awaited<ReturnType<typeof getLooks>> => ({})) : {};

  const list = (
    <section className="grid gap-2" aria-labelledby="bd-soon">
      <h2 id="bd-soon" className="text-title">
        Coming up
      </h2>
      {known.length === 0 ? (
        <p className="text-body rounded-card border border-dashed border-line-strong bg-surface-raised p-4 text-ink-muted">No birthdays yet. Share your link, or ask when they come in: Today asks you after they&apos;ve paid.</p>
      ) : !plus ? (
        <PlusGate
          title={soon.length ? `${soon.length} ${soon.length === 1 ? "client has a birthday" : "clients have birthdays"} in the next 2 months` : `${known.length} ${known.length === 1 ? "birthday" : "birthdays"} saved`}
          lines={["See whose birthday is next", "A reminder about 3 weeks before, with the message written for you"]}
        />
      ) : soon.length === 0 ? (
        <p className="text-body rounded-card border border-line bg-surface-raised p-4 text-ink-muted">Nobody in the next 2 months. {known.length} saved so far.</p>
      ) : (
        <ul className="grid rounded-card border border-line bg-surface-raised px-4">
          {soon.slice(0, 60).map(({ c, days }) => {
            const uses = data.uses.filter((u) => u.phone === c.phone);
            const due = c.next ? null : reminderDue(c.note.birthday!, today, marks.filter((m) => m.phone === c.phone && m.kind === "birthday"));
            const r = birthdayReward(c.note, p, today, uses);
            const reward = r && due && r.day === due.day ? r : null;
            const used = due && uses.some((u) => u.slot === "birthday" && u.card === Number(due.day.slice(0, 4)));
            const words = due && { name: c.name, business: b.name, days: due.days, day: due.day, reward, link };
            return (
              <li key={c.key} className="flex items-center gap-3 border-b border-line py-3 last:border-b-0">
                <ClientPhoto id={c.photo} name={c.name} className="size-10 text-sm font-bold" />
                <Link href={`/app/leads/${encodeURIComponent(c.key)}`} className="grid min-w-0 flex-1 gap-0.5">
                  <b className="truncate">{c.name}</b>
                  <span className="text-caption text-ink-muted">
                    {dayMonth(c.note.birthday!)}, {birthdaySoon(days)}
                  </span>
                  <span className="text-caption text-ink-muted">
                    {c.next ? "Booked in" : c.visits ? `${c.visits} ${c.visits === 1 ? "visit" : "visits"}` : "Hasn't come in yet"}
                  </span>
                </Link>
{due && !used && <SendBirthday name={c.name} phone={c.phone!} refId={due.ref} message={birthdayMessage(words!)} memory={birthdayMemory(looks[c.phone!] ?? [], c.photo, words!, now)} />}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );

  if (!p)
    return (
      <Shell>
        <div className="max-w-xl rounded-card border border-line bg-surface-raised p-4 sm:p-5">
          <BirthdaySetup initial={null} ideas={ideas} on turnOn />
        </div>
        {known.length > 0 && list}
      </Shell>
    );
  return (
    <Shell>
      <div className="grid gap-5 lg:grid-cols-[1fr_340px] lg:items-start">
        <div className="grid gap-5">
          {p.on && <BirthdayLink link={`${link}/birthday`} gift={p} />}
          {list}
        </div>
        <BirthdayChange gift={{ reward: p.reward, days: p.days }} ideas={ideas} on={p.on} label={rewardLabel(p.reward)} when={BIRTHDAY_WINDOWS.find((w) => w.days === p.days)?.label ?? ""} />
      </div>
    </Shell>
  );
}

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <div className="mx-auto grid max-w-4xl gap-5 px-4 pb-10 pt-4 sm:px-6 lg:pt-8">
      <div className="grid gap-1">
        <h1 className="text-heading inline-flex items-center gap-2">
          <Cake size={26} aria-hidden="true" /> Birthdays
        </h1>
        <p className="text-body text-ink-muted">Clients tell you their birthday and get something special for it. You message them before they book anywhere else.</p>
      </div>
      {children}
    </div>
  );
}

export default function BirthdaysPage() {
  return (
    <Suspense fallback={<LoadingGrid />}>
      <Birthdays />
    </Suspense>
  );
}
