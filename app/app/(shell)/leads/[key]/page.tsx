import type { Metadata } from "next";
import { ChevronRight } from "lucide-react";
import Link from "next/link";
import { notFound,redirect } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { todayKey } from "@/lib/bookings";
import { longDay,packageService,soldState,visitsLeft } from "@/lib/packages";
import { getPackages } from "@/lib/packages-data";
import { ClientDetail } from "@/components/clients/ClientDetail";
import { getClient } from "@/lib/clients-data";
import { BirthdayCard } from "@/components/birthdays/BirthdayCard";
import { birthdayReward,birthdaySoon,dayMonth,daysText } from "@/lib/birthdays";
import { daysToBirthday,possibleMatches } from "@/lib/clients";
import { getBusiness } from "@/lib/data";
import { payLinkLimit } from "@/lib/paylinks-data";
import { getOwnerUser } from "@/lib/session";
import { LoadingGrid } from "@/components/ui/Loading";
import { billServices } from "@/lib/bill";
import { getNoShowStatus } from "@/lib/bookings-data";
import { LoyaltyCard } from "@/components/loyalty/LoyaltyCard";
import { SendCard } from "@/components/loyalty/SendCard";
import { getLoyalty,loyaltyRows } from "@/lib/loyalty-data";
import { nextLine,stampsText } from "@/lib/loyalty";
import { siteUrl } from "@/lib/supabase/env";

export const metadata: Metadata = { title: "Client" };

// NEW DIRECTION: one customer in the client book. Owners only (rule 4).
async function Customer({ params, searchParams }: { params: PageProps<"/app/leads/[key]">["params"]; searchParams: PageProps<"/app/leads/[key]">["searchParams"] }) {
  const user = await getOwnerUser();
  if (!user) redirect("/app/redeem");
  const [{ key }, sp, b] = await Promise.all([params, searchParams, getBusiness(user)]);
  if (!b) redirect("/app/start");
  await connection();
  const [found, limit] = await Promise.all([getClient(user, decodeURIComponent(key)), payLinkLimit(user)]);
  if (!found) notFound();
  // No-show protection: whether they pay in full to book, and "Forgive missed bookings".
  const noShow = found.client.phone ? await getNoShowStatus(user, found.client.phone).catch(() => null) : null;
  const matches = possibleMatches(found.client, found.all).map((m) => ({ key: m.key, name: m.name, phone: m.phone!, visits: m.visits }));
  // Pay links: real once payments are ready (lib/paylinks-data.ts), else the demo store.
  // Their loyalty card (Tikka Plus), when the business has one.
  const loyalty = found.client.phone ? await getLoyalty(user).catch(() => null) : null;
  const row = loyalty?.program ? loyaltyRows(found.all, loyalty, b, new Date()).find((r) => r.client.phone === found.client.phone) : undefined;
  // Prepaid packages with visits still to use (lib/packages.ts).
  const today = todayKey(new Date());
  const packages = found.client.phone ? (await getPackages(user, b).catch(() => ({ sold: [] }))).sold.filter((s) => s.phone === found.client.phone && soldState(s, today) === "active") : [];
  // Their birthday and the reward saved for it (lib/birthdays.ts).
  const note = found.client.note;
  const uses = loyalty?.uses.filter((u) => u.phone === found.client.phone) ?? [];
  const reward = note.birthday ? birthdayReward(note, loyalty?.birthday ?? null, today, uses) : null;
  return (
    <>
      {packages.map((s) => (
        <Link key={s.id} href="/app/packages" className="flex min-h-14 items-center gap-3 rounded-card border border-line bg-surface-raised px-4 py-3">
          <span className="min-w-0 flex-1">
            <b className="text-body block">
              {visitsLeft(s)} of {s.visits} prepaid visits left
            </b>
            <span className="text-caption block text-ink-muted">
              {packageService(s)} · use by {longDay(s.lastDay!)}
            </span>
          </span>
          <ChevronRight size={18} className="shrink-0 text-ink-muted" aria-hidden="true" />
        </Link>
      ))}
      <ClientDetail client={found.client} matches={matches} businessName={b.name} link={`${siteUrl()}/${b.slug}`} now={new Date().toISOString()} payMaxKobo={limit.ready ? limit.maxKobo : undefined} services={billServices(b.services)} noShow={noShow ?? undefined}
        serviceNames={b.services.map((s) => s.name).filter(Boolean)}
        loyalty={loyalty?.program ? { countFrom: loyalty.program.countFrom, minKobo: loyalty.program.minKobo } : undefined}
        justAdded={sp.added === "1"}
        birthday={
          note.birthday && found.client.phone ? (
            <BirthdayCard
              phone={found.client.phone}
              first={found.client.name.split(/\s+/)[0]}
              date={dayMonth(note.birthday)}
              soon={birthdaySoon(daysToBirthday(note.birthday, today))}
              reward={reward?.label}
              when={reward ? (reward.from === reward.to ? (reward.to === today ? "today only" : `only on ${dayMonth(reward.to)}`) : reward.from <= today ? `ready now, until ${dayMonth(reward.to)}` : `from ${daysText(reward)}`) : undefined}
              off={!!note.birthdayOff}
              usedThisYear={uses.some((u) => u.slot === "birthday" && new Date().getTime() - new Date(u.at).getTime() < 180 * 86_400_000)}
            />
          ) : undefined
        }
      />
      {row && loyalty?.program && (
        <section className="grid gap-3 rounded-card border border-line bg-surface-raised p-4" aria-labelledby="loyalty-h">
          <div className="flex items-center justify-between gap-3">
            <h2 id="loyalty-h" className="text-title">
              Loyalty card
            </h2>
            <SendCard phone={row.client.phone!} label="Send their card" compact sentAt={loyalty.sent[row.client.phone!]} />
          </div>
          <p className="text-caption text-ink-muted">
            {row.state.ready.length ? `Waiting for them: ${row.state.ready.map((r) => r.label.toLowerCase()).join(", ")}. Tick it at Take payment.` : `${stampsText(row.state)} · ${nextLine(row.state, loyalty.program).replace(/^Next visit/, "next visit")}`}
          </p>
          <div className="max-w-sm">
            <LoyaltyCard look={{ name: b.name, brandColor: b.brandColor, onBrandColor: b.onBrandColor, logoUrl: b.logoUrl }} program={loyalty.program} holder={row.client.name.split(/\s+/)[0]} state={row.state} />
          </div>
        </section>
      )}
    </>
  );
}

export default function Page(props: PageProps<"/app/leads/[key]">) {
  return (
    <div className="mx-auto grid max-w-3xl grid-cols-1 gap-4 px-4 pb-10 pt-6 sm:px-6 lg:px-8 lg:pt-8">
      <Suspense fallback={<LoadingGrid />}>
        <Customer params={props.params} searchParams={props.searchParams} />
      </Suspense>
    </div>
  );
}
