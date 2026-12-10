"use client";

// "Add a past visit" (10 Dec 2026): a visit from before Tikka recorded it. It counts as a visit, in
// what they've spent and for the loyalty card (same rules as any visit), never in Money. Only visits
// the owner added can be changed or removed here; bookings and sales keep their own controls.

import { Loader2, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { addPastVisitAction, editPastVisitAction, removePastVisitAction } from "@/app/app/client-actions";
import { Chip, NairaInput, Sheet } from "@/components/today/Sheet";
import { watParts } from "@/lib/bookings";

/** The loyalty card's counting rules, so the sheet can say when a visit won't add a stamp. */
export type LoyaltyRule = { countFrom: string; minKobo: number };

const MESSAGES: Record<string, string> = {
  same_day: "There's already a past visit on that day. Pick another day, or change that one.",
  bad_day: "Pick a day that's already happened.",
  bad: "Say what they had (at least 2 letters).",
  too_many: "That's as many past visits as one customer can have.",
  not_found: "That visit isn't there any more.",
};

const naira = (kobo: number) => "₦" + Math.round(kobo / 100).toLocaleString("en-NG");
const longDay = (day: string) => new Date(`${day}T12:00:00+01:00`).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "Africa/Lagos" });

export function PastVisitSheet({
  phone,
  first,
  services,
  loyalty,
  editing,
  onClose,
  onDone,
}: {
  phone: string;
  first: string;
  /** Service names to pick from. */
  services: string[];
  loyalty?: LoyaltyRule;
  /** A past visit to change (or remove). */
  editing?: { id: string; day: string; title: string; paidKobo?: number };
  onClose: () => void;
  onDone: (message: string) => void;
}) {
  const router = useRouter();
  const today = watParts(new Date()).day;
  const [day, setDay] = useState(editing?.day ?? "");
  const [title, setTitle] = useState(editing?.title ?? "");
  const [amount, setAmount] = useState(editing?.paidKobo ? Math.round(editing.paidKobo / 100) : 0);
  const [error, setError] = useState("");
  const [pending, start] = useTransition();
  const ok = /^\d{4}-\d{2}-\d{2}$/.test(day) && day <= today && title.trim().length >= 2;

  // Whether this visit will add a stamp to their loyalty card, in plain words.
  const countFromDay = loyalty ? watParts(loyalty.countFrom).day : null;
  const stampNote = !loyalty || !day
    ? null
    : countFromDay && day < countFromDay
      ? `Too old for the loyalty card: it counts visits from ${longDay(countFromDay)}. It still shows as a visit.`
      : loyalty.minKobo > 0 && amount * 100 < loyalty.minKobo
        ? `Adds a loyalty stamp only if they paid at least ${naira(loyalty.minKobo)}. Type what they paid.`
        : "Adds a stamp to their loyalty card.";

  function save() {
    const v = { day, title, paidKobo: amount > 0 ? amount * 100 : undefined };
    start(async () => {
      const r = await (editing ? editPastVisitAction(editing.id, v) : addPastVisitAction(phone, v)).catch(() => ({ kind: "error" as const }));
      if (r.kind !== "saved") return setError(MESSAGES[r.kind] ?? "Couldn't save. Try again.");
      router.refresh();
      onDone(editing ? `Saved. ${first}'s visit on ${longDay(day)} is changed.` : `Saved. ${title.trim()} on ${longDay(day)} is in ${first}'s visits.`);
    });
  }

  function remove() {
    if (!editing) return;
    start(async () => {
      const r = await removePastVisitAction(editing.id).catch(() => ({ ok: false }));
      if (!r.ok) return setError("Couldn't remove it. Try again.");
      router.refresh();
      onDone(`Removed ${first}'s visit on ${longDay(editing.day)}.`);
    });
  }

  return (
    <Sheet title={editing ? "Change this visit" : `Add a past visit for ${first}`} onClose={onClose}>
      {!editing && <p className="text-body text-ink-muted">A visit from before you used Tikka. It counts in their visits and for their loyalty card, not in Money.</p>}
      <label className="grid gap-1.5">
        <span className="text-label">When did they come?</span>
        <input type="date" aria-label="When they came" className="input h-12" value={day} max={today} onChange={(e) => (setDay(e.target.value), setError(""))} />
      </label>
      <div className="grid gap-1.5">
        <span className="text-label">What did they have?</span>
        {services.length > 0 && (
          <div className="flex flex-wrap gap-2">
            {services.slice(0, 12).map((s) => (
              <Chip key={s} on={title === s} onClick={() => (setTitle(s), setError(""))}>
                {s}
              </Chip>
            ))}
          </div>
        )}
        <input aria-label="What they had" className="input h-12" value={title} onChange={(e) => (setTitle(e.target.value.slice(0, 60)), setError(""))} autoComplete="off" placeholder={services.length ? "Or type it" : "e.g. Knotless braids"} />
      </div>
      <div className="grid gap-1.5">
        <label htmlFor="past-paid" className="text-label">
          What did they pay? <span className="font-normal text-ink-muted">(if you know)</span>
        </label>
        <NairaInput id="past-paid" value={amount} onChange={setAmount} label="What they paid" />
      </div>
      {stampNote && <p className="text-caption rounded-md bg-surface-sunken px-3 py-2.5 text-ink-muted">{stampNote}</p>}
      <button type="button" className="btn btn-lg w-full rounded-pill" disabled={!ok || pending} onClick={save}>
        {pending && <Loader2 className="animate-spin" aria-hidden="true" />}
        {editing ? "Save changes" : "Add visit"}
      </button>
      {editing && (
        <button type="button" className="btn btn-ghost min-h-12 w-full rounded-pill text-danger" disabled={pending} onClick={remove}>
          <Trash2 size={18} aria-hidden="true" /> Remove this visit
        </button>
      )}
      {error && (
        <p role="alert" className="text-caption text-danger">
          {error}
        </p>
      )}
    </Sheet>
  );
}
