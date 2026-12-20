// Today's top card for wedding businesses (lib/wedding-today.ts): the next wedding, when and
// where, the call time and what's still to collect, then the next 30 days in one line.
import { CalendarHeart, ChevronRight, MessageCircle } from "lucide-react";
import Link from "next/link";
import { dayLabel, timeLabel, todayKey } from "@/lib/bookings";
import { waLink } from "@/lib/ledger";
import { inDaysText, type WeddingsAhead } from "@/lib/wedding-today";

const naira = (kobo: number) => "₦" + Math.round(kobo / 100).toLocaleString("en-NG");
const first = (name: string) => name.trim().split(/\s+/)[0] || name;

export function WeddingCard({ w, business }: { w: WeddingsAhead; business: string }) {
  const n = w.next;
  if (!n) {
    return (
      <section aria-labelledby="t-wedding" className="grid gap-3 rounded-card bg-brand p-5 text-on-brand">
        <span className="flex items-center gap-2 text-[15px] font-semibold opacity-90">
          <CalendarHeart size={18} aria-hidden="true" /> Weddings and events
        </span>
        <b id="t-wedding" className="text-[22px] leading-tight">No weddings booked yet</b>
        <p className="text-[15px] opacity-90">Share your page on your WhatsApp status and Instagram so brides can hold their date.</p>
        <Link href="/app/page" className="btn min-h-11 justify-self-start rounded-pill bg-on-brand text-brand hover:bg-on-brand">
          Share your page <ChevronRight size={18} aria-hidden="true" />
        </Link>
      </section>
    );
  }
  const day = dayLabel(n.startsAt);
  const name = first(n.name);
  const message = waLink(
    n.phone,
    `Hi ${name}, it's ${business}. Just checking in before your day on ${day}. Your call time is ${timeLabel(n.startsAt)}. Is there anything you need from me before then?`,
  );
  return (
    <section aria-labelledby="t-wedding" className="grid gap-4 rounded-card bg-brand p-5 text-on-brand">
      <div>
        <span className="flex items-center gap-2 text-[15px] font-semibold opacity-90">
          <CalendarHeart size={18} aria-hidden="true" /> Next wedding
        </span>
        <div className="mt-1 flex flex-wrap items-baseline gap-x-3 gap-y-1">
          <b id="t-wedding" className="text-[32px] leading-none lg:text-[38px]">{day}</b>
          <span className="rounded-pill bg-on-brand/15 px-2.5 py-0.5 text-[14px] font-semibold">{inDaysText(n.inDays)}</span>
        </div>
        <p className="mt-2 text-[17px] font-semibold">
          {name} · {n.detail ? `${n.service}, ${n.detail.toLowerCase()}` : n.service}
        </p>
        <p className="text-[15px] opacity-90">
          Call time {timeLabel(n.startsAt)}
          {n.homeArea ? ` · ${n.homeArea}` : ""}
        </p>
      </div>
      <div className="grid grid-cols-2 gap-2.5">
        <span className="rounded-md bg-on-brand/15 px-3.5 py-3 text-[15px] font-semibold">
          <b className="block text-[22px] leading-tight">{n.paidKobo > 0 ? naira(n.paidKobo) : "₦0"}</b>paid so far
        </span>
        <span className="rounded-md bg-on-brand/15 px-3.5 py-3 text-[15px] font-semibold">
          <b className="block text-[22px] leading-tight">{n.priceKobo == null ? "–" : naira(n.leftKobo)}</b>
          {n.priceKobo == null ? "no price yet" : n.leftKobo === 0 ? "paid in full" : "left to collect"}
        </span>
      </div>
      <div className="flex flex-wrap gap-2.5">
        {message && (
          <a href={message} target="_blank" rel="noreferrer" className="btn min-h-11 rounded-pill bg-on-brand text-brand hover:bg-on-brand">
            <MessageCircle size={18} aria-hidden="true" /> Message {name}
          </a>
        )}
        <Link href={`/app/bookings#day-${todayKey(new Date(n.startsAt))}`} className="btn min-h-11 rounded-pill border border-on-brand/40 bg-transparent text-on-brand hover:bg-on-brand/10">
          See it on your calendar
        </Link>
      </div>
      {(w.soonCount > 1 || w.allCount > 1) && (
        <p className="border-t border-on-brand/25 pt-3 text-[15px]">
          {w.soonCount > 1 ? (
            <>
              <b>Next 30 days: {w.soonCount} weddings</b>
              {w.soonLeftKobo > 0 ? ` · ${naira(w.soonLeftKobo)} to collect before them` : " · all paid"}
            </>
          ) : (
            <b>{w.allCount} weddings booked ahead</b>
          )}
        </p>
      )}
    </section>
  );
}
