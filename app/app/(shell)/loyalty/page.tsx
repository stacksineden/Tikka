import type { Metadata } from "next";
import { Sparkles } from "lucide-react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { LoadingGrid } from "@/components/ui/Loading";
import { LoyaltyCard } from "@/components/loyalty/LoyaltyCard";
import { LoyaltyOnSwitch, LoyaltyChange } from "@/components/loyalty/LoyaltyOwner";
import { LoyaltySetup, type PricedService } from "@/components/loyalty/LoyaltySetup";
import { SendCard } from "@/components/loyalty/SendCard";
import { getBusiness, isDbId } from "@/lib/data";
import { getClients } from "@/lib/clients-data";
import { watParts } from "@/lib/bookings";
import { formatPhone, relativeDay } from "@/lib/clients";
import { awayFromReward, closeToReward, countedVisits, nextLine, stampsText } from "@/lib/loyalty";
import { loyaltyBoard, loyaltyLive } from "@/lib/loyalty-data";
import { hasPlus } from "@/lib/plus";
import { getOwnerUser } from "@/lib/session";
import type { Business } from "@/lib/types";

// The loyalty card (Tikka Plus; lib/loyalty.ts, prototype design/prototypes/loyalty.html). Owners
// only. Without Plus: what a card would do for their own regulars. With Plus: one setup screen, then
// "Tell your regulars" (closest to a reward first, each sent from the owner's own WhatsApp), what the
// card brought in this month, and changing or pausing it.

export const metadata: Metadata = { title: "Loyalty card" };

const naira = (kobo: number) => "₦" + Math.round(kobo / 100).toLocaleString("en-NG");

function pricedServices(b: Business): PricedService[] {
  return b.services
    .filter((s) => s.id && s.priceKind !== "ask" && s.price !== null && (s.price ?? 0) > 0)
    .map((s) => ({ id: s.id!, name: s.name, priceKobo: Math.round((s.price ?? 0) * 100) }));
}

async function Loyalty() {
  await connection();
  const user = await getOwnerUser();
  if (!user) redirect("/app/redeem");
  const b = await getBusiness(user);
  if (!b) redirect("/app");
  const now = new Date();
  const plus = !isDbId(b.id) || hasPlus(b);
  const look = { name: b.name, brandColor: b.brandColor, onBrandColor: b.onBrandColor, logoUrl: b.logoUrl };
  const { data, rows, clients } = await loyaltyBoard(user, b, now);
  const program = data.program;

  // No card yet.
  if (!program) {
    if (!plus) {
      const all = await getClients(user);
      const regulars = all.filter((c) => c.phone && c.visits >= 3).length;
      const close = all.filter((c) => c.phone && c.visits >= 4).length;
      return (
        <Shell>
          <div className="grid gap-3 rounded-card border border-gold bg-surface-raised p-5">
            <span className="text-caption inline-flex w-fit items-center gap-1 rounded-pill bg-gold-soft px-2.5 py-0.5 font-bold text-gold-text">
              <Sparkles size={14} aria-hidden="true" /> Tikka Plus
            </span>
            <p className="text-title">{regulars ? `${regulars} of your customers have come 3 or more times` : "Give your customers a reason to come back"}</p>
            <p className="text-body text-ink-muted">
              A loyalty card on their phone: every visit fills it, and they get something free halfway and when it&apos;s full. Friends they bring earn them a thank-you.
              {close ? ` Their visits so far count, so ${close} of them would start close to a reward.` : ""}
            </p>
            <Link href="/app/plus" className="btn bg-gold text-on-gold min-h-12 rounded-pill">
              See Tikka Plus
            </Link>
          </div>
          <Preview look={look} />
        </Shell>
      );
    }
    return (
      <Shell intro="Pick the card's size and the rewards. Everyone in your customers list gets a card, with the visits they've made.">
        <LoyaltySetup look={look} services={pricedServices(b)} initial={null} />
      </Shell>
    );
  }

  const { live } = loyaltyLive(b, program);
  const month = watParts(now).day.slice(0, 7);
  const inMonth = (iso: string) => watParts(iso).day.slice(0, 7) === month;
  const visitsThisMonth = rows.reduce((n, r) => n + countedVisits(r.client.history, program, { now }).filter((v) => inMonth(v.at)).length, 0);
  const usedThisMonth = data.uses.filter((u) => inMonth(u.at)).length;
  const byPhone = new Map(clients.filter((c) => c.phone).map((c) => [c.phone!, c]));
  const friendsIn = data.referrals.filter((r) => {
    const f = byPhone.get(r.friend);
    const first = f ? countedVisits(f.history, { ...program, countFrom: r.at }, { now })[0] : undefined;
    return !!first && inMonth(first.at);
  });
  const friendsSpent = friendsIn.reduce((n, r) => n + (byPhone.get(r.friend)?.spentKobo ?? 0), 0);
  const close = closeToReward(rows).filter((r) => awayFromReward(r.state) <= 2).slice(0, 30);
  const sample = closeToReward(rows)[0];
  // Who's had their card: everyone with a stamp or a reward, those not sent yet first.
  const withCards = rows.filter((r) => r.client.phone && (r.state.total > 0 || r.state.ready.length > 0));
  const notSent = withCards.filter((r) => !data.sent[r.client.phone!]);
  const sentRows = withCards.filter((r) => data.sent[r.client.phone!]).sort((a, b) => data.sent[b.client.phone!].localeCompare(data.sent[a.client.phone!]));

  return (
    <Shell>
      {!plus && (
        <p role="status" className="text-body rounded-card border border-gold bg-gold-soft px-4 py-3">
          Your loyalty card is paused because Tikka Plus ended. Cards still show, and rewards already waiting can be used. New visits count again when you{" "}
          <Link href="/app/plus" className="font-semibold underline underline-offset-4">
            renew Tikka Plus
          </Link>
          .
        </p>
      )}
      <div className="grid gap-4 lg:grid-cols-[1fr_340px] lg:items-start">
        <div className="grid gap-4">
          <div className="grid gap-3 rounded-card border border-line bg-surface-raised p-4">
            <div className="flex items-center justify-between gap-3">
              <span className="text-label text-ink-muted">This month</span>
              <LoyaltyOnSwitch on={program.on} disabled={!plus} />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <Stat n={String(visitsThisMonth)} label="visits on cards" />
              <Stat n={String(usedThisMonth)} label="rewards used" />
              <Stat n={String(friendsIn.length)} label="new customers brought by friends" />
              <Stat n={naira(friendsSpent)} label={friendsIn.length === 1 ? "they spent" : "those friends spent"} />
            </div>
          </div>

          <section className="grid gap-2" aria-labelledby="close-h">
            <h2 id="close-h" className="text-title">
              {live ? "Close to a reward" : "Your customers"}
            </h2>
            <p className="text-caption text-ink-muted">Send each one their card from your WhatsApp. Closest to a reward first.</p>
            {close.length === 0 ? (
              <p className="text-body rounded-card border border-line bg-surface-raised px-4 py-3 text-ink-muted">Nobody is close to a reward yet. Cards fill as customers come in and pay.</p>
            ) : (
              <ul className="grid rounded-card border border-line bg-surface-raised px-4">
                {close.map(({ client, state }) => (
                  <li key={client.key} className="flex items-center gap-3 border-b border-line py-3 last:border-b-0">
                    <span className="grid size-10 shrink-0 place-items-center rounded-pill bg-brand-soft font-bold text-brand">{client.name.charAt(0).toUpperCase()}</span>
                    <span className="grid min-w-0 flex-1 gap-0.5">
                      <Link href={`/app/leads/${encodeURIComponent(client.key)}`} className="truncate font-semibold">
                        {client.name}
                      </Link>
                      <span className="text-caption text-ink-muted">
                        {state.ready.length ? `Waiting: ${state.ready.map((r) => r.label.toLowerCase()).join(", ")}` : `${stampsText(state)} · ${nextLine(state, program).replace(/^Next visit/, "next visit")}`}
                        {client.lastVisit ? ` · last visit ${relativeDay(client.lastVisit, now).toLowerCase()}` : ""}
                      </span>
                      <span className="text-caption text-ink-muted">{formatPhone(client.phone)}</span>
                    </span>
                    <SendCard phone={client.phone!} compact sentAt={data.sent[client.phone!]} />
                  </li>
                ))}
              </ul>
            )}
          </section>

          {withCards.length > 0 && (
            <section className="grid gap-2" aria-labelledby="sent-h">
              <h2 id="sent-h" className="text-title">
                Send everyone their card
              </h2>
              <p className="text-caption text-ink-muted">
                {notSent.length === 0
                  ? `All ${withCards.length} customers with stamps have had their card.`
                  : `${sentRows.length} of ${withCards.length} customers with stamps have had their card. ${notSent.length} ${notSent.length === 1 ? "hasn't" : "haven't"} yet.`}
              </p>
              {[
                { title: "Not sent yet", list: notSent, open: true },
                { title: "Sent", list: sentRows, open: notSent.length === 0 },
              ]
                .filter((g) => g.list.length > 0)
                .map((g) => (
                  <details key={g.title} open={g.open} className="rounded-card border border-line bg-surface-raised px-4">
                    <summary className="flex min-h-12 cursor-pointer items-center justify-between font-semibold">
                      {g.title} <span className="text-caption text-ink-muted">{g.list.length}</span>
                    </summary>
                    <ul className="grid">
                      {g.list.slice(0, 100).map(({ client, state }) => (
                        <li key={client.key} className="flex items-center gap-3 border-t border-line py-3">
                          <span className="grid min-w-0 flex-1 gap-0.5">
                            <Link href={`/app/leads/${encodeURIComponent(client.key)}`} className="truncate font-semibold">
                              {client.name}
                            </Link>
                            <span className="text-caption text-ink-muted">{state.ready.length ? "Reward waiting" : stampsText(state)}</span>
                          </span>
                          <SendCard phone={client.phone!} compact sentAt={data.sent[client.phone!]} />
                        </li>
                      ))}
                    </ul>
                  </details>
                ))}
            </section>
          )}
        </div>
        <div className="grid gap-3 lg:sticky lg:top-6">
          <span className="text-label text-ink-muted">Your card</span>
          <LoyaltyCard
            look={look}
            program={program}
            holder={sample ? sample.client.name.split(/\s+/)[0] : "Ada"}
            state={sample ? sample.state : { card: 1, onCard: 2, total: 2, friends: 0, halfUsed: false, ready: [] }}
          />
          <LoyaltyChange look={look} services={pricedServices(b)} initial={{ size: program.size, half: program.half, full: program.full, friend: program.friend, minNaira: Math.round(program.minKobo / 100), countPast: program.countPast, on: program.on }} />
        </div>
      </div>
    </Shell>
  );
}

function Stat({ n, label }: { n: string; label: string }) {
  return (
    <div className="grid gap-0.5">
      <b className="text-[24px] leading-tight">{n}</b>
      <span className="text-caption text-ink-muted">{label}</span>
    </div>
  );
}

function Preview({ look }: { look: { name: string; brandColor: string; onBrandColor: string; logoUrl?: string } }) {
  return (
    <div className="grid gap-2">
      <span className="text-label text-ink-muted">What your customers would see</span>
      <LoyaltyCard
        look={look}
        program={{ size: 6, half: { kind: "amount", kobo: 200_000 }, full: { kind: "percent", percent: 50 } }}
        holder="Ada"
        state={{ card: 1, onCard: 4, total: 4, friends: 0, halfUsed: true, ready: [] }}
      />
    </div>
  );
}

function Shell({ children, intro }: { children: React.ReactNode; intro?: string }) {
  return (
    <div className="mx-auto grid max-w-4xl gap-5 px-4 pb-10 pt-4 sm:px-6 lg:pt-8">
      <div className="grid gap-1">
        <h1 className="text-heading">Loyalty card</h1>
        <p className="text-body text-ink-muted">{intro ?? "Their visits fill their card. Friends they bring earn them a thank-you. Their WhatsApp number is their card, so nobody signs up."}</p>
      </div>
      {children}
    </div>
  );
}

export default function LoyaltyPage() {
  return (
    <Suspense fallback={<LoadingGrid />}>
      <Loyalty />
    </Suspense>
  );
}
