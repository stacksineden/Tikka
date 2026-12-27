import "@/components/business/site.css";
import type { Metadata } from "next";
import { BadgeCheck, CalendarDays, ShieldCheck } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { bizSerif } from "@/components/business/fonts";
import { VisitDots } from "@/components/packages/VisitDots";
import { ActionIcon } from "@/components/tikka/ActionIcon";
import { LoadingGrid } from "@/components/ui/Loading";
import { whatsappLink } from "@/lib/booking";
import { naira } from "@/lib/format";
import { longDay, monthsWord, packageSaving, packageService, visitsWord } from "@/lib/packages";
import { dateBlock } from "@/lib/bookings";
import { getBusinessBySlug } from "@/lib/data";
import { getPackageBooker, getPackagePage, packageForSheet } from "@/lib/packages-data";
import { bookingNumber } from "@/lib/page";
import { siteUrl } from "@/lib/supabase/env";

// The customer's package (lib/packages.ts), from the owner's WhatsApp: what they're paying for and the
// last day before they pay, then how many visits are left. The business's colours; never the number;
// never indexed. Paying goes through the usual payment page.

export async function generateMetadata({ params }: PageProps<"/pk/[token]">): Promise<Metadata> {
  const { token } = await params;
  const p = await getPackagePage(token);
  if (!p) return { title: "Your prepaid visits", robots: { index: false, follow: false } };
  const title = `Your prepaid visits at ${p.business.name}`;
  const description = `${visitsWord(p.visits)} for ${packageService(p)}.`;
  return { title: { absolute: title }, description, openGraph: { title, description, type: "website" }, robots: { index: false, follow: false } };
}

async function Package({ params }: { params: PageProps<"/pk/[token]">["params"] }) {
  const { token } = await params;
  const p = await getPackagePage(token);
  if (!p) notFound();
  const b = p.business;
  const number = bookingNumber(b);
  const style = { "--biz": b.brandColor, "--on-biz": b.onBrandColor } as React.CSSProperties;
  const left = Math.max(0, p.visits - p.uses.length);
  const today = new Date(new Date().getTime() + 3_600_000).toISOString().slice(0, 10);
  const over = p.status === "paid" && left > 0 && p.lastDay < today;
  const { usualKobo, savedKobo } = packageSaving(p);
  const good = p.status === "paid" && left > 0 && !over;
  // Book a visit opens their booking page with the package on; without online booking it's a WhatsApp message.
  const [booker, found] = good ? await Promise.all([getPackageBooker(token), getBusinessBySlug(b.slug)]) : [null, null];
  const booked = booker?.booked ?? [];
  const online = good && found ? !!(await packageForSheet(token, found.ownerId, found.business)) : false;
  const url = `${siteUrl()}/pk/${token}`;
  const what = packageService(p);
  const message = good && !online && booked.length < left
    ? `Hi ${b.name}, it's ${p.name}. I'd like to book one of my prepaid visits (${what}). ${url}`
    : `Hi ${b.name}, it's ${p.name}. I have a question about my prepaid visits (${what}). ${url}`;

  return (
    <div className={`${bizSerif.variable} mx-auto grid max-w-md gap-5 px-4 pb-16 pt-8`} style={style}>
      <Link href={`/${b.slug}`} className="text-label text-ink-muted">
        ← {b.name}
      </Link>
      <section className="overflow-hidden rounded-card border border-line bg-surface-raised shadow-raised">
        <div className="px-5 pb-5 pt-5" style={{ background: "var(--biz)", color: "var(--on-biz)" }}>
          <p className="text-label opacity-90">
            {p.name}, your prepaid visits at {b.name}
          </p>
          <p className="biz-serif mt-1 text-[40px] leading-none tracking-[-0.01em]">
            {p.status !== "paid" ? visitsWord(p.visits) : left > 0 ? `${left} of ${p.visits} left` : "All used"}
          </p>
          <p className="mt-2 text-[16px] font-semibold">{what}</p>
          {p.status === "paid" && (
            <div className="mt-3">
              <VisitDots visits={p.visits} used={p.uses.length} color="var(--on-biz)" size={18} />
            </div>
          )}
        </div>
        <div className="grid gap-4 px-5 py-4">
          {p.status === "waiting" && (
            <>
              <dl className="text-body grid gap-1.5 rounded-md bg-surface-sunken px-4 py-3">
                {savedKobo > 0 && (
                  <div className="flex justify-between gap-3 text-ink-muted">
                    <dt>Paying each time</dt>
                    <dd className="text-code">{naira(usualKobo / 100)}</dd>
                  </div>
                )}
                <div className="flex justify-between gap-3 font-bold">
                  <dt>You pay once</dt>
                  <dd className="text-code">{naira(p.priceKobo / 100)}</dd>
                </div>
                {savedKobo > 0 && (
                  <div className="flex justify-between gap-3 font-semibold text-success">
                    <dt>You save</dt>
                    <dd className="text-code">{naira(savedKobo / 100)}</dd>
                  </div>
                )}
              </dl>
              <p className="text-body flex items-start gap-2">
                <CalendarDays size={18} className="mt-0.5 shrink-0 text-ink-muted" aria-hidden="true" />
                <span>
                  You have {monthsWord(p.months)} to use it. Pay today, and your last day is <b>{longDay(p.lastDay)}</b>.
                </span>
              </p>
              {p.sent ? (
                <p className="text-body rounded-md bg-gold-soft px-4 py-3">{b.name} is checking your payment. Your visits show here once they confirm it.</p>
              ) : (
                p.payToken && (
                  <Link href={`/pay/${p.payToken}`} className="biz-btn min-h-14 w-full" style={{ background: "var(--biz)", color: "var(--on-biz)" }}>
                    Pay {naira(p.priceKobo / 100)}
                  </Link>
                )
              )}
              <p className="text-body">Keep this link. It&apos;s where you see your visits and book them.</p>
              <p className="text-caption text-ink-muted">
                The money goes to {b.name}: Tikka doesn&apos;t hold it, and can&apos;t refund it. Your visits are for you and this service, and stop after the last day. For anything about them, message {b.name}.
              </p>
            </>
          )}
          {p.status === "cancelled" && <p className="text-body">{b.name} cancelled these visits. Message them if you still want them.</p>}
          {p.status === "paid" && (
            <>
              <p className="text-body flex items-start gap-2">
                {left === 0 ? <BadgeCheck size={18} className="mt-0.5 shrink-0 text-success" aria-hidden="true" /> : <CalendarDays size={18} className="mt-0.5 shrink-0 text-ink-muted" aria-hidden="true" />}
                <span>
                  {left === 0 ? (
                    "You've used all your visits. Thank you!"
                  ) : over ? (
                    <>Your last day was {longDay(p.lastDay)}. Message {b.name} about the visits you have left.</>
                  ) : (
                    <>
                      Use {left === 1 ? "it" : "them"} by <b>{longDay(p.lastDay)}</b>. Paid in full, so there&apos;s nothing to pay when you come.
                    </>
                  )}
                </span>
              </p>
              {booked.length > 0 && (
                <div>
                  <h2 className="text-label mb-1">Booked</h2>
                  <ul className="divide-y divide-line">
                    {booked.map((x) => {
                      const d = dateBlock(x.startsAt);
                      return (
                        <li key={x.token}>
                          <Link href={`/bk/${x.token}`} className="text-body flex min-h-11 items-center justify-between gap-3">
                            <span className="font-semibold">
                              {d.weekday.slice(0, 3)} {d.day} {d.month}, {d.time}
                            </span>
                            <span className="text-ink-muted">See booking</span>
                          </Link>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              )}
              {online && (
                <Link href={`/${b.slug}?package=${token}`} className="biz-btn min-h-14 w-full" style={{ background: "var(--biz)", color: "var(--on-biz)" }}>
                  Book a visit
                </Link>
              )}
              {good && !online && booked.length >= left && <p className="text-body text-ink-muted">All your visits are booked. You can move one from its booking.</p>}
              {p.uses.length > 0 && (
                <div>
                  <h2 className="text-label mb-1">Your visits</h2>
                  <ul className="divide-y divide-line">
                    {p.uses.map((u, i) => (
                      <li key={i} className="text-body flex justify-between gap-3 py-2">
                        <span>Visit {i + 1}</span>
                        <span className="text-ink-muted">
                          {longDay(u.day)}
                          {u.missed ? " · missed" : ""}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              {p.receiptToken && (
                <Link href={`/r/${p.receiptToken}`} className="biz-btn min-h-12 w-full border border-line-strong">
                  See your receipt
                </Link>
              )}
            </>
          )}
          {p.status === "waiting" && b.idChecked && (
            <p className="text-caption flex items-start gap-2 text-ink-muted">
              <ShieldCheck size={14} className="mt-0.5 shrink-0" aria-hidden="true" />
              ID checked by Tikka: we checked the ID of the person who runs {b.name}.
            </p>
          )}
        </div>
      </section>
      {number && (
        <a href={whatsappLink(number, message)} target="_blank" rel="noopener noreferrer" className="biz-btn min-h-12 w-full border border-line-strong">
          <ActionIcon kind="whatsapp" />
          {good && !online && booked.length < left ? "Book a visit" : `Message ${b.name}`}
        </a>
      )}
    </div>
  );
}

export default function Page(props: PageProps<"/pk/[token]">) {
  return (
    <main data-theme="light" className="min-h-dvh bg-surface-sunken text-ink">
      <Suspense fallback={<LoadingGrid bare tiles={0} rows={4} className="mx-auto max-w-md px-4 py-8" />}>
        <Package params={props.params} />
      </Suspense>
    </main>
  );
}
