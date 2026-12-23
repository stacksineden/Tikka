import { BadgeCheck, CalendarDays, MapPin } from "lucide-react";
import Link from "next/link";
import { ActionIcon } from "@/components/tikka/ActionIcon";
import { bizSerif } from "@/components/business/fonts";
import { whatsappLink } from "@/lib/booking";
import type { TeamJob } from "@/lib/circle";
import { naira } from "@/lib/format";
import { bookingNumber } from "@/lib/page";
import { quoteWhen } from "@/lib/quotes";
import type { Business } from "@/lib/types";
import { JobAnswer, JobMine } from "./JobAnswer";

// Someone's own job on a team (lib/circle.ts), in the lead's colours: what, when, where and what they
// get. Never the customer's name or number, the total, or anyone else on the job. `mine`: the signed-in
// owner's own business, for its calendar and Money.

export function JobView({ job: j, lead, mine }: { job: TeamJob; lead: Business; mine: string | null }) {
  const number = bookingNumber(lead);
  const open = !j.removed && !j.paidAt && j.job !== "off" && !j.past;
  const head = j.paidAt
    ? `${lead.name} marked you as paid`
    : j.removed
      ? "You're not needed on this one"
      : j.job === "off"
        ? "This job isn't going ahead"
        : j.answer === "in"
          ? j.job === "booked"
            ? "It's booked. You're on."
            : "You're in. Thank you!"
          : j.answer === "out"
            ? "You said you can't make it"
            : `${lead.name} wants you on a job`;
  const row = "flex justify-between gap-3";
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
            <p className="text-body flex items-center gap-2">
              <CalendarDays size={18} className="shrink-0 text-ink-muted" aria-hidden="true" /> {quoteWhen(j)}
            </p>
            {j.place && (
              <p className="text-body flex items-center gap-2">
                <MapPin size={18} className="shrink-0 text-ink-muted" aria-hidden="true" /> {j.place}
              </p>
            )}
          </div>
          <dl className="text-body grid gap-1.5 rounded-md bg-surface-sunken px-4 py-3">
            <div className={row}>
              <dt>You do</dt>
              <dd className="font-bold">{j.does}</dd>
            </div>
            <div className={`${row} items-baseline`}>
              <dt>{j.paidAt ? "Paid" : "You get"}</dt>
              <dd className="text-[22px] font-bold">{naira(j.kobo / 100)}</dd>
            </div>
          </dl>
          {j.paidAt ? (
            <p className="text-body flex items-center gap-2 font-semibold text-success">
              <BadgeCheck size={20} aria-hidden="true" /> Paid. Not seen it? Message {lead.name}.
            </p>
          ) : j.removed ? (
            <p className="text-body">{lead.name} has changed who&apos;s on this job.</p>
          ) : j.job === "off" ? (
            <p className="text-body">Your day is free. {lead.name} will message you if it comes back.</p>
          ) : j.answer === "in" && j.job === "waiting" ? (
            <p className="text-body">{lead.name} is confirming with the customer, so it isn&apos;t booked yet. This page changes when it is.</p>
          ) : (
            <p className="text-caption text-ink-muted">{lead.name} pays you directly. Tikka doesn&apos;t hold the money.</p>
          )}
          {j.mine && !j.removed && j.clashes > 0 && open && (
            <p role="status" className="text-body rounded-md bg-gold-soft px-4 py-3">
              You already have something on your calendar {j.wholeDay ? "that day" : "at that time"}. Check it before you say yes. Only you can see this.
            </p>
          )}
          {open && <JobAnswer token={j.token} answer={j.answer} lead={lead.name} />}
          {mine && j.canConnect && open && (
            <div className="grid gap-2 border-t border-line pt-4">
              <p className="text-body">Is this you, {mine}? Put it on your Tikka calendar, so nobody books you at the same time.</p>
              <JobMine token={j.token} kind="connect" business={mine} />
            </div>
          )}
          {mine && j.mine && !j.removed && (
            <div className="grid gap-2 border-t border-line pt-4">
              {j.paidAt ? (
                j.inMoney ? (
                  <p className="text-body">It&apos;s in your Money.</p>
                ) : (
                  <JobMine token={j.token} kind="money" business={mine} />
                )
              ) : (
                <p className="text-body">
                  {j.job === "booked" && j.answer === "in"
                    ? `${j.wholeDay ? "The whole day" : "This time"} is kept on your calendar. You can free it on Calendar.`
                    : "It goes on your calendar once it's booked."}
                </p>
              )}
              <JobMine token={j.token} kind="disconnect" business={mine} />
            </div>
          )}
        </div>
      </section>
      {number && (
        <a href={whatsappLink(number, `Hi ${lead.name}, it's ${j.name}, about ${j.does.toLowerCase()} on ${quoteWhen(j)}.`)} target="_blank" rel="noopener noreferrer" className="biz-btn min-h-12 w-full border border-line-strong">
          <ActionIcon kind="whatsapp" />
          Message {lead.name}
        </a>
      )}
      {!mine && !j.connected && (j.answer || j.paidAt) && (
        <Link href={j.ref ? `/join/${j.ref}` : "/"} className="grid gap-0.5 rounded-card border border-line bg-surface-raised px-4 py-3">
          <b>Want your own booking page?</b>
          <span className="text-caption text-ink-muted">Customers pick a time and pay you a deposit. It&apos;s free on Tikka.</span>
        </Link>
      )}
    </div>
  );
}
