import type { Metadata } from "next";
import { HandHeart, Sparkles } from "lucide-react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { LoadingGrid } from "@/components/ui/Loading";
import { FriendChange, FriendOnSwitch, FriendSetup, SendFriendLink } from "@/components/loyalty/FriendOwner";
import type { PricedService } from "@/components/loyalty/LoyaltySetup";
import { assistantName } from "@/lib/assistant-name";
import { getBusiness, isDbId } from "@/lib/data";
import { formatPhone, relativeDay, type Client } from "@/lib/clients";
import { friendDefaults, friendLive, rewardWords, welcomeWords } from "@/lib/bring-friend";
import { friendLinks, loyaltyBoard } from "@/lib/loyalty-data";
import { hasPlus } from "@/lib/plus";
import { getOwnerUser } from "@/lib/session";
import type { Business } from "@/lib/types";

// Bring a friend (Tikka Plus; lib/bring-friend.ts). Owners only. Without Plus: what it does. With
// Plus and nothing set: the ready-made rewards for their trade and Turn on. Once set: friends brought
// and who came in, then customers who've come in, each sent their own link from the owner's WhatsApp.

export const metadata: Metadata = { title: "Bring a friend" };

const naira = (kobo: number) => "₦" + Math.round(kobo / 100).toLocaleString("en-NG");

function pricedServices(b: Business): PricedService[] {
  return b.services
    .filter((s) => s.id && s.priceKind !== "ask" && s.price !== null && (s.price ?? 0) > 0)
    .map((s) => ({ id: s.id!, name: s.name, priceKobo: Math.round((s.price ?? 0) * 100) }));
}

/** Came in after being brought: any visit that day or later. */
const cameAfter = (c: Client | undefined, at: string) => !!c && c.history.some((v) => v.at >= at && (v.status === "came" || v.status === "used" || v.status === "paid"));

async function Friends() {
  await connection();
  const user = await getOwnerUser();
  if (!user) redirect("/app/redeem");
  const b = await getBusiness(user);
  if (!b) redirect("/app");
  const now = new Date();
  const plus = !isDbId(b.id) || hasPlus(b);
  const { data, clients } = await loyaltyBoard(user, b, now);
  const p = data.friend;
  const defaults = friendDefaults(b.category);

  if (!p || !p.welcome) {
    if (!plus) {
      return (
        <Shell>
          <div className="grid gap-3 rounded-card border border-gold bg-surface-raised p-5">
            <span className="text-caption inline-flex w-fit items-center gap-1 rounded-pill bg-gold-soft px-2.5 py-0.5 font-bold text-gold-text">
              <Sparkles size={14} aria-hidden="true" /> Tikka Plus
            </span>
            <p className="text-title">Your customers bring their friends</p>
            <p className="text-body text-ink-muted">
              Each customer who&apos;s come in gets their own link to share. A friend who&apos;s new to you gets {welcomeWords(defaults.welcome, "their")}, and when they come in and pay, your customer gets {rewardWords(defaults.thanks)}.
            </p>
            <p className="text-body text-ink-muted">
              Tikka Plus also gives you {assistantName(b)}&apos;s full list every day, Follow up, the loyalty card, as many drops as you like, Money as a business manager and room for more photos.
            </p>
            <Link href="/app/plus" className="btn bg-gold text-on-gold min-h-12 rounded-pill">
              See Tikka Plus
            </Link>
          </div>
        </Shell>
      );
    }
    return (
      <Shell intro="Pick what a friend gets and what your customer gets. We filled in what works for your trade; change anything.">
        <FriendSetup services={pricedServices(b)} initial={{ welcome: p?.welcome ?? defaults.welcome, thanks: p?.thanks ?? defaults.thanks }} turnOn />
      </Shell>
    );
  }

  const live = friendLive(p, plus);
  const links = await friendLinks(user);
  const byPhone = new Map(clients.filter((c) => c.phone).map((c) => [c.phone!, c]));
  const brought = data.referrals.filter((r) => r.at >= p.startedAt).sort((x, y) => y.at.localeCompare(x.at));
  const came = brought.filter((r) => cameAfter(byPhone.get(r.friend), r.at));
  const spent = came.reduce((n, r) => n + (byPhone.get(r.friend)?.spentKobo ?? 0), 0);
  const thanksUsed = data.uses.filter((u) => u.slot === "friend").length;
  // Customers who've come in: regulars first, then the most recent.
  const sharers = clients
    .filter((c) => c.phone && c.visits >= 1)
    .sort((x, y) => y.visits - x.visits || (y.lastVisit ?? "").localeCompare(x.lastVisit ?? ""));
  const notSent = sharers.filter((c) => !links[c.phone!]);
  const hasLink = sharers.filter((c) => links[c.phone!]);

  return (
    <Shell>
      {!plus && (
        <p role="status" className="text-body rounded-card border border-gold bg-gold-soft px-4 py-3">
          Bring a friend is paused because Tikka Plus ended. Rewards already earned still work. Friends get their reward again when you{" "}
          <Link href="/app/plus" className="font-semibold underline underline-offset-4">
            renew Tikka Plus
          </Link>
          .
        </p>
      )}
      <div className="grid gap-4 lg:grid-cols-[1fr_340px] lg:items-start">
        <div className="grid gap-4">
          <div className="grid grid-cols-2 gap-3 rounded-card border border-line bg-surface-raised p-4">
            <Stat n={String(brought.length)} label={brought.length === 1 ? "friend booked with a link" : "friends booked with a link"} />
            <Stat n={String(came.length)} label="came in" />
            <Stat n={naira(spent)} label="they spent" />
            <Stat n={String(thanksUsed)} label={thanksUsed === 1 ? "thank-you given" : "thank-yous given"} />
          </div>

          {brought.length > 0 && (
            <section className="grid gap-2" aria-labelledby="brought-h">
              <h2 id="brought-h" className="text-title">
                Friends brought
              </h2>
              <ul className="grid rounded-card border border-line bg-surface-raised px-4">
                {brought.slice(0, 20).map((r) => {
                  const sender = byPhone.get(r.referrer);
                  const friend = byPhone.get(r.friend);
                  return (
                    <li key={r.id} className="grid gap-0.5 border-b border-line py-3 last:border-b-0">
                      <span className="font-semibold">
                        {friend?.name ?? r.friendName} <span className="font-normal text-ink-muted">· sent by {sender?.name ?? "a customer"}</span>
                      </span>
                      <span className="text-caption text-ink-muted">
                        {cameAfter(friend, r.at) ? "Came in" : "Hasn't come in yet"} · {relativeDay(r.at, now)}
                      </span>
                    </li>
                  );
                })}
              </ul>
            </section>
          )}

          <section className="grid gap-2" aria-labelledby="share-h">
            <h2 id="share-h" className="text-title">
              Send customers their link
            </h2>
            <p className="text-caption text-ink-muted">
              {live ? "Only customers who've come in. Each link is theirs, so you know who sent whom." : "Turn Bring a friend on to send links."}
            </p>
            {sharers.length === 0 ? (
              <p className="text-body rounded-card border border-line bg-surface-raised px-4 py-3 text-ink-muted">Once customers come in, they show here.</p>
            ) : (
              [
                { title: "Not sent yet", list: notSent, open: true },
                { title: "Have their link", list: hasLink, open: notSent.length === 0 },
              ]
                .filter((g) => g.list.length > 0)
                .map((g) => (
                  <details key={g.title} open={g.open} className="rounded-card border border-line bg-surface-raised px-4">
                    <summary className="flex min-h-12 cursor-pointer items-center justify-between font-semibold">
                      {g.title} <span className="text-caption text-ink-muted">{g.list.length}</span>
                    </summary>
                    <ul className="grid">
                      {g.list.slice(0, 100).map((c) => (
                        <li key={c.key} className="flex items-center gap-3 border-t border-line py-3">
                          <span className="grid min-w-0 flex-1 gap-0.5">
                            <Link href={`/app/leads/${encodeURIComponent(c.key)}`} className="truncate font-semibold">
                              {c.name}
                            </Link>
                            <span className="text-caption text-ink-muted">
                              {c.visits} {c.visits === 1 ? "visit" : "visits"}
                              {c.lastVisit ? ` · last ${relativeDay(c.lastVisit, now).toLowerCase()}` : ""}
                            </span>
                            <span className="text-caption text-ink-muted">{formatPhone(c.phone)}</span>
                          </span>
                          {live && <SendFriendLink phone={c.phone!} />}
                        </li>
                      ))}
                    </ul>
                  </details>
                ))
            )}
          </section>
        </div>
        <div className="grid gap-3 lg:sticky lg:top-6">
          <FriendOnSwitch on={p.on} />
          <div className="grid gap-2 rounded-card border border-line bg-surface-raised p-4">
            <span className="text-label text-ink-muted">How it works</span>
            <p className="text-body">
              A friend who&apos;s new to you gets <b>{welcomeWords(p.welcome, "their")}</b>.
            </p>
            <p className="text-body">
              When they come in and pay, your customer gets <b>{rewardWords(p.thanks)}</b> on their next visit.
            </p>
            <p className="text-caption text-ink-muted">Both show up in Take payment on Today. Each friend counts once; up to 3 thank-yous can wait at a time; rewards last 90 days.</p>
          </div>
          <FriendChange services={pricedServices(b)} initial={{ welcome: p.welcome, thanks: p.thanks }} on={p.on} />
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

function Shell({ children, intro }: { children: React.ReactNode; intro?: string }) {
  return (
    <div className="mx-auto grid max-w-4xl gap-5 px-4 pb-10 pt-4 sm:px-6 lg:pt-8">
      <div className="grid gap-1">
        <h1 className="text-heading inline-flex items-center gap-2">
          <HandHeart size={26} aria-hidden="true" /> Bring a friend
        </h1>
        <p className="text-body text-ink-muted">{intro ?? "Your customers send friends to you. Friends get a reward for their first visit, and your customer gets a thank-you."}</p>
      </div>
      {children}
    </div>
  );
}

export default function FriendsPage() {
  return (
    <Suspense fallback={<LoadingGrid />}>
      <Friends />
    </Suspense>
  );
}
