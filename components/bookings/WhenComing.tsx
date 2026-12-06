"use client";

import { CalendarDays, ChevronRight, UserCheck } from "lucide-react";

/**
 * "When are they coming?": the first question of Add booking, on Today and on Calendar alike.
 * They're here now books a walk-in for now (Today's sheet); Another time opens Add a booking.
 */
export function WhenComing({ onNow, onLater }: { onNow: () => void; onLater: () => void }) {
  return (
    <div className="grid gap-3">
      <p className="text-body text-ink-muted">When are they coming?</p>
      <button type="button" className="flex min-h-16 w-full items-center gap-3.5 rounded-card border-2 border-brand bg-brand-soft px-4 py-3.5 text-left" onClick={onNow}>
        <UserCheck size={22} className="shrink-0 text-brand" aria-hidden="true" />
        <span className="grid min-w-0 flex-1 gap-0.5">
          <b className="text-[17px] leading-snug">They&apos;re here now</b>
          <span className="text-caption leading-snug text-ink-muted">A walk-in, or someone who came without booking</span>
        </span>
        <ChevronRight size={20} className="shrink-0 text-brand" aria-hidden="true" />
      </button>
      <button type="button" className="flex min-h-16 w-full items-center gap-3.5 rounded-card border border-line bg-surface-raised px-4 py-3.5 text-left" onClick={onLater}>
        <CalendarDays size={22} className="shrink-0 text-ink-muted" aria-hidden="true" />
        <span className="grid min-w-0 flex-1 gap-0.5">
          <b className="text-[17px] leading-snug">Another time</b>
          <span className="text-caption leading-snug text-ink-muted">They booked with you on WhatsApp, a DM or a call</span>
        </span>
        <ChevronRight size={20} className="shrink-0 text-ink-muted" aria-hidden="true" />
      </button>
      <p className="text-caption text-ink-muted">Bookings customers make on your page come in by themselves.</p>
    </div>
  );
}
