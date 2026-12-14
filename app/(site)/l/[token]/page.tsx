import type { Metadata } from "next";
import { CalendarDays, Gift, HandHeart } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { bizSerif } from "@/components/business/fonts";
import { BringFriend } from "@/components/loyalty/BringFriend";
import { welcomeWords } from "@/lib/bring-friend";
import { LoyaltyCard } from "@/components/loyalty/LoyaltyCard";
import { LoadingGrid } from "@/components/ui/Loading";
import { friendLink, halfAt, rewardLabel } from "@/lib/loyalty";
import { getCardPage } from "@/lib/loyalty-data";
import { siteUrl } from "@/lib/supabase/env";

// A customer's loyalty card (/l/[token]), sent from the owner's own WhatsApp: the business's own
// look, their visits on this card, rewards waiting, thank-yous for friends, Book and Bring a friend.
// Never the number; nothing to show at the counter (their number is their card). Not indexed.

export async function generateMetadata({ params }: PageProps<"/l/[token]">): Promise<Metadata> {
  const { token } = await params;
  const found = await getCardPage(token);
  return {
    title: { absolute: found ? `${found.state.first_name}'s loyalty card · ${found.business.name}` : "Loyalty card" },
    robots: { index: false, follow: false },
  };
}

const day = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "Africa/Lagos" });

async function Card({ params }: { params: PageProps<"/l/[token]">["params"] }) {
  await connection();
  const { token } = await params;
  const found = await getCardPage(token);
  if (!found) notFound();
  const { business: b, program: p, state: s } = found;
  const style = { "--lyp": b.brandColor, "--lyp-on": b.onBrandColor } as React.CSSProperties;
  const friends = s.ready.filter((r) => r.slot === "friend");
  const rewards = s.ready.filter((r) => r.slot !== "friend" && r.slot !== "welcome");
  const thanks = p.friend ? rewardLabel(p.friend).replace(/^Free /, "a free ") : undefined;
  const welcome = p.friend && p.welcome ? welcomeWords(p.welcome) : undefined;
  const half = p.half ? halfAt(p.size) : null;

  return (
    <div className={`${bizSerif.variable} lyp min-h-dvh`} style={style}>
      <style>{`
        .lyp { background: color-mix(in srgb, var(--lyp) 8%, var(--surface)); }
        .lyp-solid { background: var(--lyp); color: var(--lyp-on); }
        .lyp-ghost { background: var(--surface-raised); color: var(--ink); border: 1.5px solid var(--lyp); }
        .lyp-note { border-left: 4px solid var(--lyp); }
        .lyp-ic { background: var(--lyp); color: var(--lyp-on); }
      `}</style>
      <div className="mx-auto grid max-w-md gap-4 px-4 pb-14 pt-6">
        <LoyaltyCard
          look={{ name: b.name, brandColor: b.brandColor, onBrandColor: b.onBrandColor, logoUrl: b.logoUrl }}
          program={p}
          holder={s.first_name}
          state={{ card: s.card, onCard: s.on_card, total: s.total, friends: s.friends, halfUsed: s.half_used, ready: rewards.map((r) => ({ slot: r.slot, label: r.label, until: r.until, reward: p.full })) }}
          since={s.since}
        />

        {!p.on && <p className="text-caption rounded-md bg-surface-raised px-4 py-3 text-ink-muted">{b.name} has paused its loyalty card for now. Rewards waiting for you can still be used.</p>}

        {rewards.map((r) => (
          <div key={`${r.slot}-${r.until}`} className="lyp-note flex items-center gap-3 rounded-card bg-surface-raised px-4 py-3 shadow-card">
            <span className="lyp-ic grid size-10 shrink-0 place-items-center rounded-pill">
              <Gift size={18} aria-hidden="true" />
            </span>
            <span className="grid gap-0.5">
              <b>{r.label} is waiting for you</b>
              <span className="text-caption text-ink-muted">Tell them at the counter. Use it by {day(r.until)}.</span>
            </span>
          </div>
        ))}
        {friends.map((r) => (
          <div key={`f-${r.friend}-${r.until}`} className="lyp-note flex items-center gap-3 rounded-card bg-surface-raised px-4 py-3 shadow-card">
            <span className="lyp-ic grid size-10 shrink-0 place-items-center rounded-pill">
              <Gift size={18} aria-hidden="true" />
            </span>
            <span className="grid gap-0.5">
              <b>{r.friend ? `${r.friend} came in. Thank you!` : "Your friend came in. Thank you!"}</b>
              <span className="text-caption text-ink-muted">
                You&apos;ve got {r.label.toLowerCase()} on your next visit. Use it by {day(r.until)}.
              </span>
            </span>
          </div>
        ))}
        {s.invited.length > 0 && (
          <div className="lyp-note flex items-center gap-3 rounded-card bg-surface-raised px-4 py-3">
            <span className="lyp-ic grid size-10 shrink-0 place-items-center rounded-pill">
              <HandHeart size={18} aria-hidden="true" />
            </span>
            <span className="grid gap-0.5">
              <b>You invited {s.invited.join(", ")}</b>
              {thanks && <span className="text-caption text-ink-muted">When they come in, you get {thanks}.</span>}
            </span>
          </div>
        )}

        <Link href={`/${b.slug}#book`} className="lyp-solid flex min-h-13 items-center justify-center gap-2 rounded-pill text-[16px] font-bold">
          <CalendarDays size={20} aria-hidden="true" /> Book your next visit
        </Link>
        <BringFriend url={friendLink(siteUrl(), b.slug, token)} business={b.name} thanks={thanks} welcome={welcome} />

        {s.visits.length > 0 && (
          <section className="grid gap-1 rounded-card bg-surface-raised px-4 py-1" aria-label="Visits on this card">
            {s.visits.map((v) => (
              <div key={v.at} className="flex items-center justify-between gap-3 border-b border-line py-3 last:border-b-0">
                <span className="grid gap-0.5">
                  <b className="text-[15px]">{v.title}</b>
                  <span className="text-caption text-ink-muted">{day(v.at)}</span>
                </span>
                <span aria-hidden="true">✓</span>
              </div>
            ))}
          </section>
        )}

        <div className="text-caption grid gap-1 text-center text-ink-muted">
          <p>Nothing to show at the counter. Your number is your card.</p>
          <p>
            {p.size} visits on a card{half && p.half ? `: ${rewardLabel(p.half).toLowerCase()} on visit ${half}` : ""}
            {`${half && p.half ? " and" : ":"} ${rewardLabel(p.full).toLowerCase()} on visit ${p.size}`}.
            {p.minKobo ? ` Visits of ₦${Math.round(p.minKobo / 100).toLocaleString("en-NG")} or more count.` : ""} One visit a day counts. Rewards last 90 days.
          </p>
        </div>
        <Link href="/" className="text-caption justify-self-center text-ink-muted">
          Made with Tikka
        </Link>
      </div>
    </div>
  );
}

export default function LoyaltyCardPage({ params }: PageProps<"/l/[token]">) {
  return (
    <Suspense fallback={<LoadingGrid />}>
      <Card params={params} />
    </Suspense>
  );
}
