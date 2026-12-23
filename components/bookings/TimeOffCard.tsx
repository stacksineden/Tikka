"use client";

import { CalendarOff, Check, Loader2, Plus } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { addTimeOffAction, removeTimeOffAction } from "@/app/app/booking-people-actions";
import { Chip, Sheet } from "@/components/today/Sheet";
import { offLabel, type TimeOff } from "@/lib/staff-calendar";

// Days off (docs/STAFF_CALENDARS.md): staff say when they can't work; the owner can too, for anyone.

const PROBLEM: Record<string, string> = {
  bad_time: "Check the day and times. It can't be over already, or longer than 60 days.",
  already: "That's already on the list.",
  too_many: "That's a lot of days off. Remove some old ones first.",
};
const mins = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));

export function TimeOffCard({ off, person }: { off: TimeOff[]; /** The owner, for someone on the list; unset: staff, for themself. */ person?: { id: string; name: string } }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [note, setNote] = useState("");
  const [pending, start] = useTransition();
  const remove = (id: string) =>
    start(async () => {
      setNote("");
      if (!(await removeTimeOffAction(id).catch(() => false))) return setNote("That didn't work. Try again.");
      router.refresh();
    });
  return (
    <section className="grid gap-3 rounded-card border border-line bg-surface-raised p-4" aria-label={person ? `${person.name}'s days off` : "Your days off"}>
      <h2 className="text-title flex items-center gap-2 text-[17px] leading-6">
        <CalendarOff size={20} className="shrink-0 text-brand" aria-hidden="true" />
        {person ? `${person.name}'s days off` : "Your days off"}
      </h2>
      {off.length > 0 ? (
        <ul className="divide-y divide-line">
          {off.map((o) => (
            <li key={o.id} className="flex min-h-12 items-center justify-between gap-3">
              <span className="text-body">{offLabel(o)}</span>
              <button type="button" className="text-label min-h-11 px-2 text-ink-muted" disabled={pending} onClick={() => remove(o.id)} aria-label={`Remove ${offLabel(o)}`}>
                Remove
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-body text-ink-muted">{person ? "None added." : "Can't work on a day? Add it here, so you aren't given a booking then."}</p>
      )}
      {note && (
        <p role="status" className="text-body rounded-md bg-surface-sunken px-3 py-2.5">
          {note}
        </p>
      )}
      <button type="button" className="btn btn-secondary min-h-12 w-full" onClick={() => (setNote(""), setOpen(true))}>
        <Plus aria-hidden="true" /> Add a day off
      </button>
      {open && (
        <Sheet title={person ? `When is ${person.name} off?` : "When are you off?"} onClose={() => setOpen(false)}>
          <OffForm
            personId={person?.id ?? null}
            onSaved={(bookings) => {
              setOpen(false);
              const them = bookings === 1 ? "1 booking" : `${bookings} bookings`;
              setNote(bookings === 0 ? "Saved." : person ? `Saved. ${person.name} still has ${them} then. Give ${bookings === 1 ? "it" : "them"} to someone else on Calendar.` : `Saved. You still have ${them} then. Message the owner so someone else can take ${bookings === 1 ? "it" : "them"}.`);
              router.refresh();
            }}
          />
        </Sheet>
      )}
    </section>
  );
}

function OffForm({ personId, onSaved }: { personId: string | null; onSaved: (bookings: number) => void }) {
  const [kind, setKind] = useState<"day" | "days" | "part">("day");
  const [day, setDay] = useState("");
  const [last, setLast] = useState("");
  const [from, setFrom] = useState("09:00");
  const [to, setTo] = useState("13:00");
  const [error, setError] = useState("");
  const [pending, start] = useTransition();
  const ready = !!day && (kind !== "days" || !!last) && (kind !== "part" || (!!from && !!to));
  const save = () =>
    start(async () => {
      setError("");
      const r = await addTimeOffAction(personId, { day, last: kind === "days" ? last : undefined, ...(kind === "part" ? { fromMin: mins(from), toMin: mins(to) } : {}) }).catch(() => ({ kind: "error", bookings: 0 }));
      if (r.kind !== "saved") return setError(PROBLEM[r.kind] ?? "That didn't save. Try again.");
      onSaved(r.bookings ?? 0);
    });
  return (
    <>
      <div className="flex flex-wrap gap-2" role="group" aria-label="How long">
        <Chip on={kind === "day"} onClick={() => setKind("day")}>
          One day
        </Chip>
        <Chip on={kind === "days"} onClick={() => setKind("days")}>
          Several days
        </Chip>
        <Chip on={kind === "part"} onClick={() => setKind("part")}>
          Some hours
        </Chip>
      </div>
      <div className={kind === "days" ? "grid grid-cols-2 gap-3" : "grid"}>
        <Input label={kind === "days" ? "First day" : "Day"} type="date" value={day} onChange={setDay} />
        {kind === "days" && <Input label="Last day" type="date" value={last} min={day} onChange={setLast} />}
      </div>
      {kind === "part" && (
        <div className="grid grid-cols-2 gap-3">
          <Input label="From" type="time" value={from} onChange={setFrom} />
          <Input label="To" type="time" value={to} onChange={setTo} />
        </div>
      )}
      {error && (
        <p role="alert" className="text-body text-danger">
          {error}
        </p>
      )}
      <button type="button" className="btn btn-lg w-full rounded-pill" disabled={!ready || pending} onClick={save}>
        {pending ? <Loader2 className="animate-spin" aria-hidden="true" /> : <Check aria-hidden="true" />} Save
      </button>
    </>
  );
}

function Input({ label, value, onChange, ...rest }: { label: string; type: "date" | "time"; value: string; min?: string; onChange: (v: string) => void }) {
  return (
    <label className="grid min-w-0 gap-1.5">
      <span className="text-label">{label}</span>
      <input className="input min-w-0" value={value} onChange={(e) => onChange(e.target.value)} {...rest} />
    </label>
  );
}
