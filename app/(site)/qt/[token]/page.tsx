import "@/components/business/site.css";
import type { Metadata } from "next";
import { BadgeCheck, CalendarDays, Check, MapPin, ShieldCheck } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { bizSerif } from "@/components/business/fonts";
import { AcceptQuote } from "@/components/quotes/AcceptQuote";
import { ActionIcon } from "@/components/tikka/ActionIcon";
import { LoadingGrid } from "@/components/ui/Loading";
import { whatsappLink } from "@/lib/booking";
import { dayLabel } from "@/lib/bookings";
import { naira } from "@/lib/format";
import { bookingNumber } from "@/lib/page";
import { quoteUrl, quoteWhen } from "@/lib/quotes";
import { dueLabel, stepName } from "@/lib/quote-parts";
import { getQuotePage } from "@/lib/quotes-data";

// The bride's quote (lib/quotes.ts), from the owner's WhatsApp: the business's colours and name,
// who it's for, the day, every line with its price, the total, the deposit that holds the date and
// what's left. One button holds the date and opens her booking pass to pay. Never her number; never
// indexed.

export async function generateMetadata({ params }: PageProps<"/qt/[token]">): Promise<Metadata> {
  const { token } = await params;
  const q = await getQuotePage(token);
  if (!q) return { title: "Your quote", robots: { index: false, follow: false } };
  const title = `Your price from ${q.business.name}`;
  const description = `${q.title}, ${dayLabel(q.startsAt)}: ${naira(q.totalKobo / 100)}.`;
  return { title: { absolute: title }, description, openGraph: { title, description, type: "website" }, robots: { index: false, follow: false } };
}

async function Quote({ params }: { params: PageProps<"/qt/[token]">["params"] }) {
  const { token } = await params;
  const q = await getQuotePage(token);
  if (!q) notFound();
  const b = q.business;
  const number = bookingNumber(b);
  const style = { "--biz": b.brandColor, "--on-biz": b.onBrandColor } as React.CSSProperties;
  const rest = q.totalKobo - q.depositKobo;
  const open = q.status === "waiting" && !q.taken;

  const message =
    q.status === "booked"
      ? `Hi ${b.name}, it's ${q.firstName}. I've booked my ${q.title} for ${dayLabel(q.startsAt)}. ${quoteUrl(token)}`
      : q.status === "ended"
        ? `Hi ${b.name}, it's ${q.firstName}. My quote for ${dayLabel(q.startsAt)} has ended. Can you send me a new one? ${quoteUrl(token)}`
        : `Hi ${b.name}, it's ${q.firstName}. I have a question about my quote for ${dayLabel(q.startsAt)}. ${quoteUrl(token)}`;

  return (
    <div className={`${bizSerif.variable} mx-auto grid max-w-md gap-5 px-4 pb-16 pt-8`} style={style}>
      <Link href={`/${b.slug}`} className="text-label text-ink-muted">
        ← {b.name}
      </Link>
      <section className="overflow-hidden rounded-card border border-line bg-surface-raised shadow-raised">
        <div className="px-5 pb-4 pt-5" style={{ background: "var(--biz)", color: "var(--on-biz)" }}>
          <p className="text-label opacity-90">
            {q.firstName}, your price from {b.name}
          </p>
          <p className="biz-serif mt-1 text-[40px] leading-none tracking-[-0.01em]">{naira(q.totalKobo / 100)}</p>
          <p className="mt-2 text-[16px] font-semibold">{q.title}</p>
        </div>
        <div className="relative h-0 border-t border-dashed border-line" aria-hidden="true" />
        <div className="grid gap-4 px-5 py-4">
          <div className="grid gap-1.5">
            <p className="text-body flex items-center gap-2">
              <CalendarDays size={18} className="shrink-0 text-ink-muted" aria-hidden="true" /> {quoteWhen(q)}
            </p>
            {q.place && (
              <p className="text-body flex items-center gap-2">
                <MapPin size={18} className="shrink-0 text-ink-muted" aria-hidden="true" /> {q.place}
              </p>
            )}
          </div>

          {/* Bringing a team (lib/circle.ts): what's included and who's coming, at one price. */}
          {q.onePrice && (
            <div className="grid gap-2">
              <h2 className="text-label">What&apos;s included</h2>
              <ul className="text-body grid gap-1.5">
                {[...q.lines.map((l) => ({ what: l.label, by: b.name as string | undefined })), ...q.team.map((t) => ({ what: t.does, by: t.name }))].map((x, i) => (
                  <li key={i} className="flex items-start gap-2">
                    <Check size={18} className="mt-0.5 shrink-0 text-success" aria-hidden="true" />
                    <span>
                      {x.what}
                      {x.by && <span className="text-ink-muted"> by {x.by}</span>}
                    </span>
                  </li>
                ))}
              </ul>
              {q.team.length > 0 && <p className="text-caption text-ink-muted">You book and pay {b.name}, who brings the whole team.</p>}
            </div>
          )}

          <dl className="text-body grid gap-1.5 rounded-md bg-surface-sunken px-4 py-3">
            {!q.onePrice &&
              q.lines.map((l, i) => (
                <div key={i} className="flex justify-between gap-3">
                  <dt>{l.label}</dt>
                  <dd className="text-code shrink-0">{naira(l.kobo / 100)}</dd>
                </div>
              ))}
            <div className={`flex justify-between gap-3 font-bold ${q.onePrice ? "" : "border-t border-line pt-1.5"}`}>
              <dt>Total</dt>
              <dd className="text-code">{naira(q.totalKobo / 100)}</dd>
            </div>
            {q.depositKobo > 0 && (
              <>
                <div className="flex justify-between gap-3">
                  <dt>Deposit to hold your date</dt>
                  <dd className="text-code">{naira(q.depositKobo / 100)}</dd>
                </div>
                {q.parts.map((p, i) => (
                  <div key={i} className="flex justify-between gap-3">
                    <dt>
                      {stepName(i + 1, q.parts.length)} <span className="text-caption block text-ink-muted">by {dueLabel(p.due)}</span>
                    </dt>
                    <dd className="text-code shrink-0">{naira(p.kobo / 100)}</dd>
                  </div>
                ))}
                {!q.parts.length && rest > 0 && (
                  <div className="flex justify-between gap-3 text-ink-muted">
                    <dt>Then on the day</dt>
                    <dd className="text-code">{naira(rest / 100)}</dd>
                  </div>
                )}
              </>
            )}
          </dl>

          {q.note && <p className="text-body whitespace-pre-line">{q.note}</p>}

          {q.status === "booked" ? (
            <>
              <p className="text-body flex items-center gap-2 font-semibold text-success">
                <BadgeCheck size={20} aria-hidden="true" /> Your date is booked.
              </p>
              {q.bookingToken && (
                <Link href={`/bk/${q.bookingToken}`} className="biz-btn min-h-12 w-full border border-line-strong">
                  See your booking pass
                </Link>
              )}
            </>
          ) : q.status === "paying" ? (
            <>
              <p className="text-body">Your date is held while you pay the deposit.</p>
              {q.bookingToken && (
                <Link href={`/bk/${q.bookingToken}`} className="biz-btn min-h-[52px] w-full" style={{ background: "var(--biz)", color: "var(--on-biz)" }}>
                  Finish paying
                </Link>
              )}
            </>
          ) : q.status === "cancelled" ? (
            <p className="text-body">{b.name} cancelled this quote. Message them if you still want to book.</p>
          ) : q.status === "ended" ? (
            <p className="text-body">This price ended on {dayLabel(q.validUntil)}. Ask {b.name} for a new one.</p>
          ) : q.taken ? (
            <p className="text-body">This date is no longer free. Message {b.name} to talk about another day.</p>
          ) : q.depositKobo > 0 && !q.payBy ? (
            <p className="text-body rounded-md bg-gold-soft px-4 py-3">
              To hold your date, pay the {naira(q.depositKobo / 100)} deposit to {b.name} directly. Message them for their account details; they&apos;ll book you in once it&apos;s paid.
            </p>
          ) : (
            <>
              <p className="text-caption text-ink-muted">
                {q.depositKobo > 0
                  ? `Your date isn't held until the deposit is paid. This price is good until ${dayLabel(q.validUntil)}.`
                  : `This price is good until ${dayLabel(q.validUntil)}.`}
              </p>
              {q.demo ? (
                <AcceptQuote token={token} label={q.depositKobo > 0 ? `Pay ${naira(q.depositKobo / 100)} to hold your date (demo)` : "Book it (demo)"} askEmail={false} />
              ) : (
                <AcceptQuote
                  token={token}
                  label={q.depositKobo > 0 ? `Pay ${naira(q.depositKobo / 100)} to hold your date` : "Book it"}
                  askEmail={q.depositKobo > 0 && q.payBy === "paystack"}
                />
              )}
              {q.depositKobo > 0 && (
                <p className="text-caption text-ink-muted">
                  {q.payBy === "transfer"
                    ? `You'll pay by bank transfer, straight to ${b.name}.`
                    : "You'll see the total, with any service fee, before you pay."}{" "}
                  Deposits aren&apos;t refundable through Tikka; for anything about this booking, message {b.name}.
                </p>
              )}
            </>
          )}

          {open && b.idChecked && (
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
          Message {b.name}
        </a>
      )}
    </div>
  );
}

export default function Page(props: PageProps<"/qt/[token]">) {
  return (
    <main data-theme="light" className="min-h-dvh bg-surface-sunken text-ink">
      <Suspense fallback={<LoadingGrid bare tiles={0} rows={4} className="mx-auto max-w-md px-4 py-8" />}>
        <Quote params={props.params} />
      </Suspense>
    </main>
  );
}
