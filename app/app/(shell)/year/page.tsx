import type { Metadata } from "next";
import { CalendarHeart, Share2, Star, Users } from "lucide-react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { LoadingGrid } from "@/components/ui/Loading";
import { getClients } from "@/lib/clients-data";
import { getBusiness, getBusinessReviews, leadsNow } from "@/lib/data";
import { getOwnerUser } from "@/lib/session";
import { siteUrl } from "@/lib/supabase/env";
import { reviewYear, yearReview, type YearReview } from "@/lib/year";

// Your year on Tikka (22 Dec 2026, docs/PLUS_PHASES.md): free for every business. The year's
// customers, visits, money recorded and best moments, from the client book (lib/year.ts). Owners only
// (it has money). Today shows a card for it from 15 December to the end of January.

export const metadata: Metadata = { title: "Your year on Tikka" };

const naira = (kobo: number) => "₦" + Math.round(kobo / 100).toLocaleString("en-NG");
const n = (x: number) => x.toLocaleString("en-NG");
const MONTH_LETTERS = ["J", "F", "M", "A", "M", "J", "J", "A", "S", "O", "N", "D"];

/** The WhatsApp status words: business first, no money, no Tikka explanation. */
function shareText(r: YearReview, name: string, link: string): string {
  const lines = [`${r.year} at ${name}: ${n(r.customers)} ${r.customers === 1 ? "customer" : "customers"}, ${n(r.visits)} ${r.visits === 1 ? "visit" : "visits"}.`];
  if (r.reviews.count > 0) lines.push(`Rated ${r.reviews.average} out of 5 by our customers.`);
  lines.push("Thank you for choosing us. Book your next visit here:", link);
  return lines.join("\n");
}

async function Year() {
  await connection();
  const user = await getOwnerUser();
  if (!user) redirect("/app/redeem");
  const b = await getBusiness(user);
  if (!b) redirect("/app");
  const now = await leadsNow(user);
  const year = reviewYear(now);
  const [clients, reviews] = await Promise.all([getClients(user), getBusinessReviews(user.id, { ownerView: true }).catch(() => [])]);
  const r = yearReview(clients, reviews, year, now);
  const link = `${siteUrl().replace(/^https?:\/\//, "")}/${b.slug}`;
  const max = Math.max(1, ...r.months);

  if (r.customers === 0) {
    return (
      <Shell>
        <section className="grid gap-2 rounded-card bg-night p-5 text-on-night" data-theme="light">
          <p className="text-label text-gold">Your {year} on Tikka</p>
          <p className="text-[22px] leading-snug font-bold">Your year on Tikka starts with your first customer.</p>
          <p className="text-body text-on-night-muted">Share your page on your WhatsApp status, and mark customers as they come in on Today. Your year fills in here.</p>
        </section>
        <Link href="/app" className="btn btn-lg rounded-pill">
          Go to Today
        </Link>
      </Shell>
    );
  }

  const tiles: { label: string; value: string; note?: string }[] = [
    { label: "New customers", value: n(r.newCustomers), note: "came in for the first time" },
    { label: "Recorded in Tikka", value: naira(r.moneyKobo), note: "deposits, payments and payment links" },
    { label: "Regulars", value: n(r.regulars), note: "came in 3 times or more" },
  ];
  if (r.busiestMonth) tiles.push({ label: "Busiest month", value: r.busiestMonth.name, note: `${n(r.busiestMonth.visits)} ${r.busiestMonth.visits === 1 ? "visit" : "visits"}` });
  if (r.topService) tiles.push({ label: "Most booked", value: r.topService.name, note: `${n(r.topService.times)} times` });
  if (r.tikkasUsed > 0) tiles.push({ label: "Tikkas used", value: n(r.tikkasUsed), note: "people who came in with a reward" });

  return (
    <Shell>
      <section className="grid gap-1.5 rounded-card bg-night p-5 text-on-night" data-theme="light" aria-labelledby="year-h">
        <p id="year-h" className="text-label flex items-center gap-1.5 text-gold">
          <CalendarHeart size={16} aria-hidden="true" /> {b.name}&apos;s {year} on Tikka
        </p>
        <p className="mt-1 font-mono text-[44px] leading-none font-bold tabular-nums">{n(r.customers)}</p>
        <p className="text-[19px] leading-snug font-bold">{r.customers === 1 ? "customer came in" : "customers came in"}</p>
        <p className="text-body text-on-night-muted">
          {n(r.visits)} {r.visits === 1 ? "visit" : "visits"} in all
          {r.reviews.count > 0 ? ` · rated ${r.reviews.average} out of 5 in ${n(r.reviews.count)} ${r.reviews.count === 1 ? "review" : "reviews"}` : ""}
        </p>
      </section>

      <ul className="grid grid-cols-2 gap-3">
        {tiles.map((t) => (
          <li key={t.label} className="grid content-start gap-0.5 rounded-card border border-line bg-surface-raised p-4">
            <span className="text-caption text-ink-muted">{t.label}</span>
            <b className="text-[19px] leading-snug break-words">{t.value}</b>
            {t.note && <span className="text-caption text-ink-muted">{t.note}</span>}
          </li>
        ))}
      </ul>

      <section className="rounded-card border border-line bg-surface-raised p-4" aria-labelledby="months-h">
        <p id="months-h" className="text-label flex items-center gap-1.5 text-ink-muted">
          <Users size={16} aria-hidden="true" /> Visits each month
        </p>
        <ol className="mt-3 flex h-20 items-end gap-1.5">
          {r.months.map((v, i) => (
            <li key={i} className="flex h-full flex-1 flex-col items-center justify-end gap-1">
              <span className="sr-only">
                {MONTH_LETTERS[i]}: {v} {v === 1 ? "visit" : "visits"}
              </span>
              <span aria-hidden="true" className={`block w-full rounded-t-[4px] ${v ? "bg-brand" : "bg-line"}`} style={{ height: v ? `${Math.max(8, (v / max) * 100)}%` : "2px" }} />
            </li>
          ))}
        </ol>
        <p className="text-caption mt-1 flex gap-1.5 text-ink-muted" aria-hidden="true">
          {MONTH_LETTERS.map((m, i) => (
            <span key={i} className="flex-1 text-center">
              {m}
            </span>
          ))}
        </p>
      </section>

      {r.reviews.count > 0 && (
        <Link href="/app/reviews" className="flex min-h-14 items-center gap-3 rounded-card border border-line bg-surface-raised px-4 py-3">
          <Star size={20} className="shrink-0 text-brand" aria-hidden="true" />
          <span className="text-body min-w-0 flex-1">
            <b>{n(r.reviews.count)} {r.reviews.count === 1 ? "review" : "reviews"} this year</b>, {r.reviews.average} out of 5 on average.
          </span>
        </Link>
      )}

      <a
        href={`https://wa.me/?text=${encodeURIComponent(shareText(r, b.name, link))}`}
        target="_blank"
        rel="noopener noreferrer"
        className="btn btn-lg rounded-pill"
      >
        <Share2 size={18} aria-hidden="true" /> Thank your customers on WhatsApp
      </a>
      <p className="text-caption text-ink-muted">
        It shares how many customers you had and your link, never money. Worked out from what&apos;s recorded in Tikka; visits you added from before Tikka and bookings
        still to come aren&apos;t counted.
      </p>
    </Shell>
  );
}

function Shell({ children }: { children: React.ReactNode }) {
  return <div className="mx-auto grid max-w-2xl gap-4 px-4 pb-10 pt-4 sm:px-6 lg:pt-8">{children}</div>;
}

export default function YearPage() {
  return (
    <Suspense fallback={<LoadingGrid className="mx-auto max-w-2xl px-4 pt-4" />}>
      <Year />
    </Suspense>
  );
}
