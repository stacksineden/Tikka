import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { BizCard } from "@/components/home/BizCard";
import { HomeHeader } from "@/components/home/HomeHeader";
import { SearchBox } from "@/components/home/SearchBox";
import { TRADE_ICONS } from "@/components/home/tradeIcons";
import { SiteFooter } from "@/components/site/SiteChrome";
import { TRADES } from "@/lib/presets";
import { searchHref } from "@/lib/search";
import { searchBusinesses, type BizCard as Card } from "@/lib/search-db";
import { LoadingCards } from "@/components/ui/Loading";

// The customer homepage at /find (docs/HOMEPAGE_PLAN.md, prototype design/prototypes/homepage.html). Since
// 5 Dec 2026 usetikka.com is the business page (docs/PLAN_DEC_2026.md, Step 2b); swap back when a city has
// about 50 active businesses. The
// search first (what, where, when), then the kinds of business, rows of businesses with their next
// free time, how it works, and the way in for businesses.

// The homepage's words (decided 26 Nov 2026). One open idea, like Fresha's "selfcare": everything on
// Tikka makes people look good or feel good (beauty first since 27 Dec 2026),
// so no kind of business reads it as "not for me". It starts with "Book" so it's clear what the site
// does; the subline shows the range and what only Tikka does in Nigeria (prices and free times
// upfront, no "How much?" in the DMs). "Stop asking 'How much?'" is kept for ads and posters.
const TITLE = "Tikka · Book what makes you look and feel good";
const HEADLINE = "Book what makes you look and feel good";
const SUBLINE = "Makeup, lashes, nails, hair, gele, barbers and spas near you, with prices and free times upfront. No more \u201cHow\u00a0much?\u201d in the\u00a0DMs.";
// For search engines and link previews: what's on Tikka, in plain words.
const DESCRIPTION = "Book makeup artists, lash and nail techs, hairstylists, gele artists, barbers and spas anywhere in Nigeria. See their work, real prices and free times, and book in a minute.";

export const metadata: Metadata = {
  title: { absolute: TITLE },
  description: DESCRIPTION,
  alternates: { canonical: "/find" },
  openGraph: { title: TITLE, description: DESCRIPTION, siteName: "Tikka", type: "website" },
  twitter: { card: "summary_large_image", title: TITLE, description: DESCRIPTION },
};

function Row({ title, sub, more, cards, now }: { title: string; sub?: string; more?: string; cards: Card[]; now: Date }) {
  if (!cards.length) return null;
  return (
    <section className="mt-10">
      <div className="mb-3.5 flex items-end justify-between gap-3">
        <div>
          <h2 className="text-[22px] leading-tight font-bold tracking-tight">{title}</h2>
          {sub && <p className="mt-1 text-[14px] text-ink-muted">{sub}</p>}
        </div>
        {more && (
          <Link href={more} className="text-label inline-flex min-h-11 shrink-0 items-center underline underline-offset-4">
            See all
          </Link>
        )}
      </div>
      {/* Swipe on a phone, four across on a computer. */}
      <div className="-mx-4 grid snap-x snap-mandatory scroll-px-4 auto-cols-[72%] grid-flow-col gap-3.5 overflow-x-auto px-4 pb-2 [scrollbar-width:none] sm:auto-cols-[42%] lg:mx-0 lg:scroll-px-0 lg:auto-cols-[calc((100%-42px)/4)] lg:px-0">
        {cards.map((b) => (
          <BizCard key={b.slug} b={b} now={now} />
        ))}
      </div>
    </section>
  );
}

async function Rows() {
  await connection();
  const now = new Date();
  const [soon, top, fresh, wide] = await Promise.all([
    searchBusinesses({ sort: "soonest", limit: 12 }, now),
    searchBusinesses({ sort: "rating", limit: 12 }, now),
    searchBusinesses({ sort: "new", limit: 12 }, now),
    searchBusinesses({ sort: "soonest", limit: 60 }, now),
  ]);
  // Running a drop: book with a reward (16 Dec 2026), open ones first.
  const rewards = wide.filter((b) => b.rewards).sort((a, b) => Number(b.rewards!.status === "live") - Number(a.rewards!.status === "live"));
  return (
    <>
      <Row title="Rewards on now" sub="Claim a reward from these businesses, then book" cards={rewards} now={now} />
      <Row title="Free soon" sub="Book a time this week" more={searchHref({ when: "any" })} cards={soon.filter((b) => b.nextFree)} now={now} />
      <Row title="Top rated" cards={top.filter((b) => b.rating)} now={now} />
      <Row title="New on Tikka" cards={fresh.filter((b) => b.isNew)} now={now} />
    </>
  );
}

export default function FindPage() {
  return (
    <>
      <HomeHeader />
      <main className="overflow-x-clip">
        <div className="mx-auto max-w-6xl px-4 pt-7 pb-2 text-center sm:px-6 md:pt-16">
          <h1 className="mx-auto max-w-[19ch] text-[clamp(34px,7vw,64px)] leading-[1.02] font-bold tracking-[-0.03em]">{HEADLINE}</h1>
          <p className="mx-auto mt-3.5 max-w-[46ch] text-[clamp(16px,2.2vw,20px)] leading-normal text-ink-muted">{SUBLINE}</p>
          <SearchBox />
        </div>

        <div className="mx-auto max-w-6xl px-4 sm:px-6">
          <nav aria-label="Kinds of business" className="-mx-4 flex snap-x gap-2 overflow-x-auto px-4 pt-6 pb-1 [scrollbar-width:none] md:mx-0 md:flex-wrap md:justify-center md:px-0 md:pt-9">
            {TRADES.filter((t) => t.inSetup !== false).map((t) => {
              const Icon = TRADE_ICONS[t.id];
              return (
                <Link key={t.id} href={searchHref({ trade: t.id })} className="grid min-w-21 shrink-0 snap-start justify-items-center gap-1.5 rounded-md px-1.5 py-2.5 text-[13px] font-semibold text-ink-muted hover:text-ink">
                  <Icon size={26} className="text-ink" aria-hidden="true" />
                  {t.name}
                </Link>
              );
            })}
          </nav>

          <Suspense fallback={<LoadingCards className="mt-10" />}>
            <Rows />
          </Suspense>

          <div aria-label="How it works" className="mt-14 grid gap-3.5 md:grid-cols-3">
            {[
              ["Find your person", "See their work, real reviews and prices, near you or coming to you."],
              ["Pick a free time", "Only free times show. A small deposit holds your place and goes straight to them."],
              ["Show up and glow", "Your booking pass has the time, the place and what you've paid. Need to move? Do it from the pass."],
            ].map(([h, p], i) => (
              <div key={h} className="rounded-card border border-line bg-surface-raised p-5.5">
                <span className="grid size-9 place-items-center rounded-pill bg-brand-soft font-bold text-brand">{i + 1}</span>
                <h3 className="mt-3.5 mb-1.5 text-[18px] font-bold">{h}</h3>
                <p className="text-[15px] leading-normal text-ink-muted">{p}</p>
              </div>
            ))}
          </div>

          <section className="mt-14 mb-14 grid gap-4 rounded-[28px] bg-brand-soft p-6 md:grid-cols-[1fr_auto] md:items-center md:p-10">
            <div>
              <h2 className="text-[clamp(22px,3.5vw,30px)] leading-tight font-bold tracking-tight">Do you do makeup, lashes, nails, hair or gele?</h2>
              <p className="mt-2 leading-normal text-ink-muted">Turn &ldquo;How much?&rdquo; into paid bookings: a free website people book from, deposits that stop no-shows, and what you made each week.</p>
            </div>
            <Link href="/" className="btn btn-lg rounded-pill">
              For businesses
            </Link>
          </section>
        </div>
      </main>
      <SiteFooter />
    </>
  );
}
