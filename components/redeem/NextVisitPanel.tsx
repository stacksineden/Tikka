"use client";

import { CalendarPlus, Loader2 } from "lucide-react";
import { useEffect, useState } from "react";
import { bookNextVisitAction, nextVisitAction, type NextVisitPrompt } from "@/app/app/next-visit-actions";
import { ChoicePicker } from "@/components/bookings/ChoicePicker";
import { TimePicker } from "@/components/bookings/TimePicker";
import { needsChoice, priceBooking, type BookingChoice } from "@/lib/booking-price";
import { whenLabel } from "@/lib/bookings";
import { shortDate } from "@/lib/format";

/**
 * After a Tikka is used at the counter: "Book Ada's next visit" before she leaves (the second visit,
 * phase 1). Owners and staff; never the number. Shows the next-visit reward waiting for them, a visit
 * they already booked, or, with bookings on, a service and a free time from the suggested day.
 * `onOpen` stops the screen moving on to the next code while someone is booking.
 */
export function NextVisitPanel({ code, service, onOpen }: { code: string; service?: string; onOpen: () => void }) {
  const [prompt, setPrompt] = useState<NextVisitPrompt | null | undefined>(undefined);
  const [open, setOpen] = useState(false);
  const [serviceId, setServiceId] = useState("");
  const [choice, setChoice] = useState<BookingChoice>({});
  const [at, setAt] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [booked, setBooked] = useState<{ at: string; service: string; reward: string | null } | null>(null);

  useEffect(() => {
    let live = true;
    nextVisitAction(code, service)
      .then((p) => live && setPrompt(p))
      .catch(() => live && setPrompt(null));
    return () => {
      live = false;
    };
  }, [code, service]);

  if (!prompt) return null;
  const reward = prompt.reward;
  const rewardLine = reward ? `Their next-visit reward: ${reward.title}, until ${shortDate(reward.until)}.` : null;

  if (booked || prompt.next) {
    const n = booked ?? { at: prompt.next!.at, service: prompt.next!.service, reward: null };
    return (
      <div className="mt-5 rounded-md bg-surface-raised p-4 text-left text-ink" role="status">
        <p className="text-body font-semibold">
          {booked ? "Booked. " : ""}
          {prompt.name}&apos;s next visit: {whenLabel(n.at)}, {n.service}.
        </p>
        <p className="text-caption mt-1 text-ink-muted">
          {booked ? "Tell them before they go. " : ""}
          {booked?.reward ? `Their ${booked.reward} is on this booking.` : rewardLine}
        </p>
      </div>
    );
  }

  if (!prompt.book) {
    return rewardLine ? (
      <div className="mt-5 rounded-md bg-surface-raised p-4 text-left text-ink">
        <p className="text-body font-semibold">Tell {prompt.name} before they go</p>
        <p className="text-caption mt-1 text-ink-muted">{rewardLine} It&apos;s on their card.</p>
      </div>
    ) : null;
  }

  const book = prompt.book;
  const svc = book.services.find((s) => s.id === serviceId);
  const asks = svc?.item && needsChoice(svc.item) ? svc.item : null;
  const minutes = asks ? priceBooking(asks, choice, 0, undefined).minutes : (svc?.minutes ?? 60);

  if (!open) {
    return (
      <div className="mt-5 grid gap-2 rounded-md bg-surface-raised p-4 text-left text-ink">
        <p className="text-body font-semibold">Book {prompt.name}&apos;s next visit before they go</p>
        {rewardLine && <p className="text-caption text-ink-muted">{rewardLine}</p>}
        <button
          type="button"
          className="btn btn-primary btn-lg w-full"
          onClick={() => {
            onOpen();
            setServiceId(book.services[0]?.id ?? "");
            setOpen(true);
          }}
        >
          <CalendarPlus />
          Book their next visit
        </button>
      </div>
    );
  }

  return (
    <form
      className="mt-5 grid gap-3 rounded-md bg-surface-raised p-4 text-left text-ink"
      onSubmit={async (e) => {
        e.preventDefault();
        if (!at || !serviceId || saving) return;
        setSaving(true);
        setError("");
        try {
          const r = await bookNextVisitAction({ code, serviceId, startsAt: at, ...(asks ? { choice } : {}) });
          if (r.ok) setBooked({ at: r.at, service: r.service, reward: r.reward });
          else setError(r.error);
        } catch {
          setError("No connection. Check your data and try again.");
        }
        setSaving(false);
      }}
    >
      <p className="text-body font-semibold">{prompt.name}&apos;s next visit</p>
      <label className="grid gap-1">
        <span className="text-label">Service</span>
        <select className="input" value={serviceId} onChange={(e) => (setServiceId(e.target.value), setChoice({}), setAt(null))}>
          {book.services.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </select>
      </label>
      {asks && <ChoicePicker service={asks} choice={choice} onChange={setChoice} />}
      <TimePicker key={serviceId} rules={book.rules} minutes={minutes} force={false} onPick={setAt} startDay={book.startDay ?? undefined} />
      {error && (
        <p role="alert" className="text-body text-danger">
          {error}
        </p>
      )}
      <button type="submit" className="btn btn-primary btn-lg w-full" disabled={!at || saving}>
        {saving ? <Loader2 className="animate-spin" /> : <CalendarPlus />}
        {at ? `Book ${whenLabel(at)}` : "Pick a time"}
      </button>
      <p className="text-caption text-ink-muted">{rewardLine ? `${rewardLine} It goes on this booking.` : "It goes in the calendar. The owner can send their pass."}</p>
    </form>
  );
}
