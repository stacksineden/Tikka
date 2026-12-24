"use client";

import { Check, Loader2, UserRound } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { personToldAction, setWhoAction } from "@/app/app/booking-people-actions";
import { ActionIcon } from "@/components/tikka/ActionIcon";
import { whatsappLink } from "@/lib/booking";
import { timeLabel } from "@/lib/bookings";
import { clashOf, defaultPerson, needsTelling, offLabel, offThen, personChangedMessage, whoIsFree, worksAlone, type CalendarPerson, type Slot } from "@/lib/staff-calendar";
import { Sheet } from "./Sheet";

// "With Bisi" or "Who's doing it?" on a booking (docs/STAFF_CALENDARS.md): one tap opens the people, free
// ones first, and one tap picks. Someone busy then is still pickable: the owner is asked once more.

const PROBLEM: Record<string, string> = {
  needs_plus: "Giving out bookings is part of Tikka Plus.",
  no_person: "They're not on your list any more. Refresh and try again.",
  cancelled: "This booking is cancelled.",
};
const has = (c: Slot) => `has ${c.firstName} at ${timeLabel(c.startsAt)}`;

/** A booking on a card: who has it, and who the customer chose. */
export type WhoSlot = Slot & { personName?: string; phone?: string; askedId?: string; askedName?: string; askedTold?: boolean };

export function WhosDoingIt({ b, people, all, businessName, locked = false }: { b: WhoSlot; businessName: string; people: CalendarPerson[]; all: Slot[]; /** Tikka Plus is over: names show, but aren't given out. */ locked?: boolean }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [sure, setSure] = useState<{ id: string; name: string; line: string } | null>(null);
  const [error, setError] = useState("");
  const [pending, start] = useTransition();
  const [now] = useState(() => new Date());
  if (!people.length && !b.personName) return null;
  if (locked && !b.personName) return null;
  // Working alone, every booking is the owner's: the name shows, with nothing to decide.
  if (worksAlone(people) && (!b.personId || b.personId === people[0].id))
    return b.personName ? (
      <p className="text-label inline-flex items-center gap-1.5 text-ink-muted">
        <UserRound size={16} className="shrink-0" aria-hidden="true" /> With {b.personName}
      </p>
    ) : null;
  const clash = b.personId && (b.status === "booked" || b.status === "arrived") ? clashOf(b.personId, b.startsAt, b.endsAt, all, b.id) : null;

  const off = b.personId && b.status === "booked" ? offThen(people.find((p) => p.id === b.personId), b.startsAt, b.endsAt) : null;

  const close = () => (setOpen(false), setSure(null), setError(""));
  const pick = (id: string | null, name: string, force = false) =>
    start(async () => {
      setError("");
      const r = await setWhoAction(b.id, id, force).catch(() => ({ kind: "error" }) as Awaited<ReturnType<typeof setWhoAction>>);
      if (r.kind === "busy" && r.clash && id) return setSure({ id, name, line: `${name} has ${r.clash.firstName} (${r.clash.service}) at ${timeLabel(r.clash.startsAt)}.` });
      if (r.kind === "off" && id) return setSure({ id, name, line: `${name} is off then.` });
      if (r.kind !== "saved") return setError(PROBLEM[r.kind] ?? "That didn't work. Try again.");
      close();
      router.refresh();
    });

  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className={`text-label inline-flex min-h-11 w-fit items-center gap-1.5 text-left ${b.personName ? "text-ink" : "text-brand"}`}>
        <UserRound size={16} className="shrink-0" aria-hidden="true" />
        <span className="underline decoration-line-strong underline-offset-4">{b.personName ? `With ${b.personName}` : "Who's doing it?"}</span>
      </button>
      {b.askedName && b.askedId !== b.personId && (b.status === "booked" || b.status === "arrived") && (
        <p className="text-caption text-ink-muted">
          {b.firstName} booked with {b.askedName}
        </p>
      )}
      {/* They chose Tola and it's Ada's now: they should hear it from the business, not find out at the door. */}
      {b.phone && b.askedName && b.personName && needsTelling(b, now) && (
        <a
          href={whatsappLink(b.phone, personChangedMessage(businessName, b, b.askedName, b.personName))}
          target="_blank"
          rel="noopener noreferrer"
          onClick={() => void personToldAction(b.id).then(() => router.refresh())}
          className="btn btn-secondary mt-1 min-h-11 justify-self-start"
        >
          <ActionIcon kind="whatsapp" /> Tell {b.firstName} it&apos;s {b.personName} now
        </a>
      )}
      {clash && <p className="text-caption font-semibold text-gold-text">{b.personName} also {has(clash)}</p>}
      {off && (
        <p className="text-caption font-semibold text-gold-text">
          {b.personName} is off {offLabel(off)}
        </p>
      )}
      {open && (
        <Sheet open onClose={close} title={sure ? "Are you sure?" : "Who's doing it?"} sub={sure ? undefined : `${b.firstName} · ${b.service} · ${timeLabel(b.startsAt)}${b.askedName ? ` · booked with ${b.askedName}` : ""}`}>
          {sure ? (
            <div className="mt-4 grid gap-2">
              <p className="text-body">{sure.line} Give them this one too?</p>
              <button type="button" className="btn min-h-12" disabled={pending} onClick={() => pick(sure.id, sure.name, true)}>
                {pending && <Loader2 size={18} className="animate-spin" aria-hidden="true" />} Yes, give it to {sure.name}
              </button>
              <button type="button" className="btn btn-secondary min-h-12" onClick={() => setSure(null)}>
                Pick someone else
              </button>
            </div>
          ) : (
            <ul className="mt-4 divide-y divide-line overflow-hidden rounded-card border border-line">
              {(!locked || people.some((p) => p.owner)) &&
                whoIsFree(locked ? people.filter((p) => p.owner) : people, b.startsAt, b.endsAt, all, b.id).map(({ person, clash: c, off: o }) => (
                  <li key={person.id}>
                    <button type="button" disabled={pending} aria-pressed={person.id === b.personId} onClick={() => (person.id === b.personId ? close() : pick(person.id, person.name))} className="flex min-h-14 w-full items-center justify-between gap-3 px-4 py-2 text-left active:bg-surface-sunken">
                      <span className="text-body min-w-0 font-semibold">{person.name}</span>
                      <span className={`text-caption inline-flex shrink-0 items-center gap-1 ${c || o ? "text-ink-muted" : "font-semibold text-success"}`}>
                        {o ? "Off" : c ? has(c).replace(/^h/, "H") : "Free"}
                        {person.id === b.personId && <Check size={18} className="text-brand" aria-hidden="true" />}
                      </span>
                    </button>
                  </li>
                ))}
              {b.personName && (
                <li>
                  <button type="button" disabled={pending} onClick={() => pick(null, "")} className="text-body flex min-h-14 w-full items-center px-4 text-left text-ink-muted active:bg-surface-sunken">
                    Take {b.personName} off this booking
                  </button>
                </li>
              )}
            </ul>
          )}
          <p role="alert" className="text-caption mt-2 min-h-5 text-danger">
            {error}
          </p>
        </Sheet>
      )}
    </>
  );
}

/** The same question on Add a booking, once a time is picked. The owner, unless someone else is picked; says so when they're busy then. */
export function WhoPicker({ service, people, startsAt, minutes, all, value, onChange }: { service: string; people: CalendarPerson[]; startsAt: string; minutes: number; all: Slot[]; value: string | null; onChange: (id: string) => void }) {
  const list = whoIsFree(people, startsAt, new Date(Date.parse(startsAt) + minutes * 60_000).toISOString(), all);
  const on = value ?? defaultPerson(people, service, startsAt, new Date(Date.parse(startsAt) + minutes * 60_000).toISOString(), all)?.id;
  const picked = list.find((x) => x.person.id === on);
  return (
    <div className="grid gap-2">
      <span className="text-label">Who&apos;s doing it?</span>
      <div className="flex flex-wrap gap-2" role="group" aria-label="Who's doing it">
        {list.map(({ person, clash, off }) => (
          <button key={person.id} type="button" aria-pressed={person.id === on} onClick={() => onChange(person.id)} className={`min-h-11 rounded-pill border px-4 text-sm font-semibold ${person.id === on ? "border-brand bg-brand text-on-brand" : "border-line bg-surface-raised text-ink"}`}>
            {person.name}
            <span className="ml-1.5 font-normal opacity-80">{off ? "off" : clash ? "busy" : "free"}</span>
          </button>
        ))}
      </div>
      {picked?.off && <p className="text-caption text-gold-text">{picked.person.name} is off then. You can still give them this one.</p>}
      {picked?.clash && !picked.off && (
        <p className="text-caption text-gold-text">
          {picked.person.name} {has(picked.clash)}. You can still give them this one.
        </p>
      )}
    </div>
  );
}
