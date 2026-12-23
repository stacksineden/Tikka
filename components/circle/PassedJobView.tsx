import { BriefcaseBusiness, CalendarDays, MapPin } from "lucide-react";
import Link from "next/link";
import { ActionIcon } from "@/components/tikka/ActionIcon";
import { bizSerif } from "@/components/business/fonts";
import { whatsappLink } from "@/lib/booking";
import { naira } from "@/lib/format";
import { bookingNumber } from "@/lib/page";
import { low, type PassedJob } from "@/lib/pass-job";
import { quoteWhen } from "@/lib/quotes";
import type { Business } from "@/lib/types";
import { JobMine } from "./JobAnswer";
import { PassedAnswer } from "./PassedAnswer";

// A job passed to someone (lib/pass-job.ts), on their own link: what, when, the area and the money. The
// customer's name, number and address show only once the customer has agreed.

export function PassedJobView({ job: j, lead, mine }: { job: PassedJob; lead: Business; mine: string | null }) {
  const number = bookingNumber(lead);
  const n = (kobo: number) => naira(kobo / 100);
  const c = j.customer;
  const open = ["new", "asked", "accepted", "customer", "declined"].includes(j.state);
  const head =
    j.state === "moved"
      ? "It's your job now"
      : j.state === "cancelled" || j.state === "off"
        ? "This job isn't available any more"
        : j.state === "refused"
          ? `The customer is staying with ${lead.name}`
          : j.answer === "in"
            ? "You said yes. Thank you!"
            : j.answer === "out"
              ? "You said you can't take it"
              : `${lead.name} has a job for you`;
  const row = "flex justify-between gap-3";
  const over = j.state === "cancelled" || j.state === "off" || j.state === "refused";
  return (
    <div className={`${bizSerif.variable} mx-auto grid max-w-md gap-5 px-4 pb-16 pt-8`} style={{ "--biz": lead.brandColor, "--on-biz": lead.onBrandColor } as React.CSSProperties}>
      <Link href={`/${lead.slug}`} className="text-label text-ink-muted">
        ← {lead.name}
      </Link>
      <section className="overflow-hidden rounded-card border border-line bg-surface-raised shadow-raised">
        <div className="px-5 pb-5 pt-5" style={{ background: "var(--biz)", color: "var(--on-biz)" }}>
          <p className="text-label opacity-90">Hi {j.name}</p>
          <h1 className="biz-serif mt-1 text-[30px] leading-tight tracking-[-0.01em]">{head}</h1>
        </div>
        <div className="grid gap-4 px-5 py-4">
          <div className="grid gap-1.5">
            <p className="text-body flex items-start gap-2">
              <BriefcaseBusiness size={18} className="mt-0.5 shrink-0 text-ink-muted" aria-hidden="true" />
              <span>
                <b>{j.service}</b>
                {j.detail && ` · ${j.detail}`}
              </span>
            </p>
            <p className="text-body flex items-center gap-2">
              <CalendarDays size={18} className="shrink-0 text-ink-muted" aria-hidden="true" /> {quoteWhen(j)}
            </p>
            <p className="text-body flex items-start gap-2">
              <MapPin size={18} className="mt-0.5 shrink-0 text-ink-muted" aria-hidden="true" /> {j.home ? `You go to them: ${j.place ?? "their place"}` : `At your place${j.area ? `: ${j.area}` : ""}`}
            </p>
          </div>
          {!over && (
            <>
              <dl className="text-body grid gap-1.5 rounded-md bg-surface-sunken px-4 py-3">
                <div className={row}>
                  <dt>The price</dt>
                  <dd>{n(j.totalKobo)}</dd>
                </div>
                {j.shareKobo > 0 && (
                  <div className={row}>
                    <dt>
                      {lead.name} keeps {j.percent}%
                    </dt>
                    <dd>{n(j.shareKobo)}</dd>
                  </div>
                )}
                <div className={`${row} items-baseline border-t border-line pt-1.5`}>
                  <dt className="font-bold">You get</dt>
                  <dd className="text-[22px] font-bold">{n(j.totalKobo - j.shareKobo)}</dd>
                </div>
              </dl>
              <ul className="text-body grid gap-1">
                {j.leftKobo > 0 && (
                  <li>
                    {c ? c.name : "The customer"} pays you {n(j.leftKobo)}.
                  </li>
                )}
                {j.owedKobo > 0 && (
                  <li>
                    {j.settledAt ? `${lead.name} sent you ${n(j.owedKobo)}. Not seen it? Message them.` : `${lead.name} sends you ${n(j.owedKobo)}, from what the customer already paid.`}
                  </li>
                )}
                {j.owedKobo < 0 && <li>{j.settledAt ? `You sent ${lead.name} ${n(-j.owedKobo)}.` : `You send ${lead.name} ${n(-j.owedKobo)} after the job.`}</li>}
              </ul>
            </>
          )}
          {j.state === "refused" && <p className="text-body">The customer chose to stay. Your day is free.</p>}
          {(j.state === "cancelled" || j.state === "off") && <p className="text-body">Your day is free. Thank you for answering {lead.name}.</p>}
          {open && j.answer === "in" && <p className="text-body rounded-md bg-gold-soft px-4 py-3">Now the customer says if they&apos;re happy with it. If they agree, their name and number show here.</p>}
          {j.mine && j.clashes > 0 && open && (
            <p role="status" className="text-body rounded-md bg-gold-soft px-4 py-3">
              You already have something on your calendar {j.wholeDay ? "that day" : "at that time"}. Check it before you say yes. Only you can see this.
            </p>
          )}
          {c && (
            <div className="grid gap-3 rounded-md border border-line px-4 py-3">
              <p className="text-body">
                Your customer is <b>{c.name}</b>. Say hello{j.home ? "" : " and send them your address"}.
              </p>
              <a href={whatsappLink(c.phone, `Hi ${c.name}, it's ${j.name}. ${lead.name} told me about your ${low(j.service)} on ${quoteWhen(j)}. I'm looking forward to it!`)} target="_blank" rel="noopener noreferrer" className="biz-btn min-h-12 w-full" style={{ background: "var(--biz)", color: "var(--on-biz)" }}>
                <ActionIcon kind="whatsapp" />
                Message {c.name}
              </a>
            </div>
          )}
          {mine && j.canConnect && open && (
            <div className="grid gap-2 border-t border-line pt-4">
              <p className="text-body">Is this you, {mine}? The customer sees your Tikka page, and the job goes on your calendar if they agree.</p>
              <JobMine token={j.token} kind="connect" business={mine} />
            </div>
          )}
          {open && <PassedAnswer token={j.token} answer={j.answer} link={j.workLink} area={j.area} askLink={!j.connected} askArea={!j.connected && !j.home} />}
          {mine && j.mine && !over && (
            <div className="grid gap-2 border-t border-line pt-4">
              {j.state !== "moved" ? (
                <p className="text-body">It goes on your calendar if the customer agrees.</p>
              ) : (
                j.onCalendar && <p className="text-body">It&apos;s on your calendar, with what&apos;s left to pay.</p>
              )}
              {j.settledAt && j.owedKobo !== 0 && (j.inMoney ? <p className="text-body">{n(Math.abs(j.owedKobo))} is in your Money.</p> : <JobMine token={j.token} kind="passed-money" business={mine} />)}
              {j.state !== "moved" && <JobMine token={j.token} kind="disconnect" business={mine} />}
            </div>
          )}
          {!over && <p className="text-caption text-ink-muted">You and {lead.name} pay each other directly. Tikka doesn&apos;t hold the money.</p>}
        </div>
      </section>
      {number && (
        <a href={whatsappLink(number, `Hi ${lead.name}, it's ${j.name}, about the ${low(j.service)} job on ${quoteWhen(j)}.`)} target="_blank" rel="noopener noreferrer" className="biz-btn min-h-12 w-full border border-line-strong">
          <ActionIcon kind="whatsapp" />
          Message {lead.name}
        </a>
      )}
      {!mine && !j.connected && j.answer && (
        <Link href={j.ref ? `/join/${j.ref}` : "/"} className="grid gap-0.5 rounded-card border border-line bg-surface-raised px-4 py-3">
          <b>Want your own booking page?</b>
          <span className="text-caption text-ink-muted">Customers pick a time and pay you a deposit. It&apos;s free on Tikka.</span>
        </Link>
      )}
    </div>
  );
}
