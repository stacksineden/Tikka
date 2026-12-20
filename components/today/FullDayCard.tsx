// The next full day, under Your day on Today (lib/full-days.ts): shown only when one is booked.
// Worded from the booking's own service (Bridal makeup, Studio hire), never "wedding". Owners only.
import { CalendarDays, MessageCircle } from "lucide-react";
import Link from "next/link";
import { dayLabel, timeLabel, todayKey } from "@/lib/bookings";
import { waLink } from "@/lib/ledger";
import { inDaysText, type FullDaysAhead } from "@/lib/full-days";

const naira = (kobo: number) => "₦" + Math.round(kobo / 100).toLocaleString("en-NG");
const first = (name: string) => name.trim().split(/\s+/)[0] || name;

export function FullDayCard({ w, business }: { w: FullDaysAhead; business: string }) {
  const n = w.next;
  if (!n) return null;
  const day = dayLabel(n.startsAt);
  const name = first(n.name);
  const message = waLink(n.phone, `Hi ${name}, it's ${business}. Just checking in before ${day}. You're booked for ${timeLabel(n.startsAt)}. Is there anything you need from me before then?`);
  const money =
    n.priceKobo == null ? "No price yet" : n.leftKobo === 0 ? "Paid in full" : `${n.paidKobo > 0 ? `${naira(n.paidKobo)} paid · ` : ""}${naira(n.leftKobo)} left to collect`;
  return (
    <section aria-labelledby="t-fullday" className="mt-2 grid gap-3 rounded-card border border-line bg-surface-raised p-4">
      <div>
        <span className="text-caption flex items-center gap-1.5 font-semibold text-ink-muted">
          <CalendarDays size={16} aria-hidden="true" /> Next full day
        </span>
        <b id="t-fullday" className="text-title mt-0.5 block">
          {day} · {inDaysText(n.inDays)}
        </b>
        <p className="text-body mt-1">
          <b>{name}</b> · {n.detail ? `${n.service}, ${n.detail.toLowerCase()}` : n.service}
        </p>
        <p className="text-caption text-ink-muted">
          From {timeLabel(n.startsAt)}
          {n.homeArea ? ` · ${n.homeArea}` : ""}
        </p>
        <p className="text-body mt-1.5 font-semibold">{money}</p>
      </div>
      <div className="flex flex-wrap gap-2">
        {message && (
          <a href={message} target="_blank" rel="noreferrer" className="btn btn-secondary min-h-11 rounded-pill">
            <MessageCircle size={18} aria-hidden="true" /> Message {name}
          </a>
        )}
        <Link href={`/app/bookings#day-${todayKey(new Date(n.startsAt))}`} className="text-label inline-flex min-h-11 items-center px-2 text-brand">
          See it on your calendar
        </Link>
      </div>
      {w.soonCount > 1 && (
        <p className="text-caption border-t border-line pt-2.5 text-ink-muted">
          <b className="text-ink">{w.soonCount} full days in the next 30 days</b>
          {w.soonLeftKobo > 0 ? ` · ${naira(w.soonLeftKobo)} to collect` : " · all paid"}
        </p>
      )}
    </section>
  );
}
