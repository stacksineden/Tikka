"use client";

import { Check, Copy, Loader2, Plus } from "lucide-react";
import Link from "next/link";
import { useState, useTransition } from "react";
import { invitePersonAction, removePersonAction, savePersonAction, setChooseAction } from "@/app/app/booking-people-actions";
import { Sheet } from "@/components/bookings/Sheet";
import { TimeOffCard } from "@/components/bookings/TimeOffCard";
import { ActionIcon } from "@/components/tikka/ActionIcon";
import { Chip } from "@/components/today/Sheet";
import { personInviteMessage } from "@/lib/staff-alert";
import { doesLine, doesService, serviceKey, type CalendarPerson } from "@/lib/staff-calendar";

// Settings → Team → Who does the work (docs/STAFF_CALENDARS.md): names, and whose sign-in is whose.

const PROBLEM: Record<string, string> = {
  bad_name: "Type a name, 2 to 30 letters.",
  name_taken: "That name is already on your list.",
  sign_in_taken: "That sign-in already belongs to someone on your list.",
  not_on_team: "They're not on your team any more. Refresh and try again.",
  needs_plus: "Adding people is part of Tikka Plus.",
  needs_pro: "Tikka Plus has room for you and one other. Tikka Pro has room for everyone.",
  only_you: "You're the only one on the list, so every booking is yours.",
  too_many: "That's 30 people, the most for now.",
};
const say = (kind: string) => PROBLEM[kind] ?? "That didn't work. Try again.";

export function PeopleEditor({
  people,
  signIns,
  me,
  locked,
  business,
  choose,
  services,
}: {
  /** "Let customers choose who they want", and how many customers at once; null until bookings are set up. */
  choose: { on: boolean; capacity: number } | null;
  /** Services customers book a time for (never whole days or quotes). */
  services: string[];
  business: string; people: CalendarPerson[]; /** Staff who sign in. */ signIns: { userId: string; name: string }[]; me: { userId: string; name: string }; locked: boolean }) {
  const [name, setName] = useState("");
  const [edit, setEdit] = useState<CalendarPerson | null>(null);
  const [invite, setInvite] = useState<{ p: CalendarPerson; link?: string } | null>(null);
  const [error, setError] = useState("");
  const [note, setNote] = useState("");
  const [pending, start] = useTransition();
  const add = (n: string, userId: string | null) =>
    start(async () => {
      setError("");
      setNote("");
      const r = await savePersonAction(null, n, userId).catch(() => ({ kind: "error" }));
      if (r.kind !== "saved") return setError(say(r.kind));
      setName("");
    });
  const choosing = !locked && !!choose?.on;
  const signInOf = (p: CalendarPerson) => (p.owner ? "You · every booking is yours unless you change it" : signIns.find((s) => s.userId === p.userId) ? "Joined · sees their own bookings" : p.invited ? "Invited · hasn't joined yet" : "Can't see their bookings yet");
  const openInvite = (p: CalendarPerson) => {
    setError("");
    setNote("");
    setInvite({ p });
    start(async () => {
      const r = await invitePersonAction(p.id).catch(() => ({ ok: false as const, error: say("") }));
      if (r.ok) setInvite({ p, link: r.link });
      else setError(r.error);
    });
  };

  return (
    <div className="mt-4 grid gap-3">
      {people.length > 0 && (
        <ul className="divide-y divide-line overflow-hidden rounded-md border border-line">
          {people.map((p) => (
            <li key={p.id} className="flex min-h-14 items-center gap-3 px-4 py-2">
              <span className="min-w-0 flex-1">
                <span className="text-body block truncate font-semibold">{p.name}</span>
                <span className="text-caption block text-ink-muted">{signInOf(p)}</span>
                {choosing && <span className="text-caption block text-ink-muted">{doesLine(p, services)}</span>}
              </span>
              {!p.userId && (
                <button type="button" className="btn min-h-11 shrink-0 px-4 text-label" onClick={() => openInvite(p)}>
                  {p.invited ? "Send again" : "Invite"}
                </button>
              )}
              <button type="button" className="text-label min-h-11 px-2 text-brand" onClick={() => (setError(""), setNote(""), setEdit(p))} aria-label={`Change ${p.name}`}>
                Change
              </button>
            </li>
          ))}
        </ul>
      )}
      {!locked && (
        <form
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            add(name, null);
          }}
        >
          <input className="input min-w-0 flex-1" aria-label="Their name" placeholder="Their name, like Bisi" value={name} maxLength={30} onChange={(e) => setName(e.target.value)} autoComplete="off" />
          <button type="submit" className="btn shrink-0" disabled={pending || name.trim().length < 2}>
            {pending ? <Loader2 className="animate-spin" aria-hidden="true" /> : <Plus aria-hidden="true" />} Add
          </button>
        </form>
      )}
      {!locked && !people.some((p) => p.userId === me.userId) && (
        <button type="button" className="text-label min-h-11 justify-self-start text-brand underline underline-offset-4" disabled={pending} onClick={() => add(me.name, me.userId)}>
          Add myself too
        </button>
      )}
      {!locked && choose && (people.length >= 2 || choose.on) && (
        <div className="grid gap-2 border-t border-line pt-3">
          <label className="flex min-h-12 cursor-pointer items-center justify-between gap-3">
            <span>
              <span className="text-body block font-semibold">Let clients choose who they want</span>
              <span className="text-caption block text-ink-muted">They see these names when they pick a time. You&apos;re picked first. If they tap Anyone, it&apos;s yours when you&apos;re free.</span>
            </span>
            <input
              type="checkbox"
              role="switch"
              checked={choose.on}
              disabled={pending}
              onChange={(e) => {
                const on = e.target.checked;
                start(async () => {
                  setError("");
                  setNote("");
                  const r = await setChooseAction(on).catch(() => "error");
                  if (r !== "saved") setError(r === "needs_plus" ? "Letting clients choose is part of Tikka Plus." : say(r));
                });
              }}
              className="peer sr-only"
            />
            <span
              className="relative h-7 w-12 shrink-0 rounded-pill bg-line-strong/50 transition-colors peer-checked:bg-success peer-focus-visible:outline peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-brand after:absolute after:left-1 after:top-1 after:size-5 after:rounded-pill after:bg-surface-raised after:transition-transform peer-checked:after:translate-x-5"
              aria-hidden="true"
            />
          </label>
          {choosing && <p className="text-caption text-ink-muted">Tap Change next to a name to say what they do. Clients only choose when two or more people do the service.</p>}
          {choosing && choose.capacity < people.length && (
            <p className="text-caption rounded-md bg-gold-soft px-3 py-2.5 text-gold-text">
              You take {choose.capacity === 1 ? "1 client" : `${choose.capacity} clients`} at a time, but {people.length} people do the work. When {choose.capacity === 1 ? "one of them is" : `${choose.capacity} of them are`} busy, clients can&apos;t book the others.{" "}
              <Link href="/app/bookings?edit=1" className="inline-block py-1 font-semibold underline underline-offset-4">
                Change it
              </Link>
            </p>
          )}
        </div>
      )}
      {!edit && !invite && error && (
        <p role="alert" className="text-caption font-semibold text-danger">
          {error}
        </p>
      )}
      {note && (
        <p role="status" className="text-caption text-ink-muted">
          {note}
        </p>
      )}
      {invite && (
        <Sheet open onClose={() => setInvite(null)} title={`Invite ${invite.p.name}`}>
          <div className="mt-4 grid gap-4">
            <p className="text-body text-ink-muted">Send {invite.p.name} this link. Once they join, they see their own bookings, get told about new ones, and can add their days off. They never see clients&apos; numbers or your money.</p>
            {error ? (
              <p role="alert" className="text-body text-danger">
                {error}
              </p>
            ) : invite.link ? (
              <SendInvite name={invite.p.name} business={business} link={invite.link} />
            ) : (
              <Loader2 className="mx-auto my-3 animate-spin text-ink-muted" aria-label="Making the link" />
            )}
          </div>
        </Sheet>
      )}
      {edit && (
        <Sheet open onClose={() => setEdit(null)} title={edit.name}>
          <EditPerson
            key={edit.id}
            // Fresh from the list, so a day off just added shows.
            p={people.find((x) => x.id === edit.id) ?? edit}
            // Sign-ins nobody else on the list has.
            signIns={[...signIns, { userId: me.userId, name: `${me.name} (you)` }].filter((s) => !people.some((x) => x.id !== edit.id && x.userId === s.userId))}
            locked={locked}
            services={choosing ? services : []}
            pending={pending}
            error={error}
            alone={people.length === 1}
            onSave={(n, userId, does) =>
              start(async () => {
                setError("");
                const r = await savePersonAction(edit.id, n, userId, does).catch(() => ({ kind: "error" }));
                if (r.kind !== "saved") return setError(say(r.kind));
                setEdit(null);
              })
            }
            onRemove={() =>
              start(async () => {
                setError("");
                const r = await removePersonAction(edit.id).catch(() => ({ kind: "error" }) as Awaited<ReturnType<typeof removePersonAction>>);
                if (r.kind !== "removed") return setError(say(r.kind));
                setNote(`${edit.name} is off your list.${r.given ? ` ${r.given === 1 ? "1 booking" : `${r.given} bookings`} to come ${r.given === 1 ? "is" : "are"} yours now.` : ""}${r.cleared ? ` ${r.cleared === 1 ? "1 booking to come has" : `${r.cleared} bookings to come have`} nobody on ${r.cleared === 1 ? "it" : "them"} now.` : ""}`);
                setEdit(null);
              })
            }
          />
        </Sheet>
      )}
    </div>
  );
}

function EditPerson({ alone, p, services, signIns, locked, pending, error, onSave, onRemove }: { /** The only one on the list: can't come off it. */ alone: boolean; /** Empty: customers don't choose, so it isn't asked. */ services: string[]; p: CalendarPerson; signIns: { userId: string; name: string }[]; locked: boolean; pending: boolean; error: string; onSave: (name: string, userId: string | null, services?: string[] | null) => void; onRemove: () => void }) {
  const [name, setName] = useState(p.name);
  const [userId, setUserId] = useState<string | null>(p.userId ?? null);
  // What they do, for customers choosing: null is everything.
  const [does, setDoes] = useState<string[] | null>(p.services ? services.filter((s) => doesService(p, s)).map(serviceKey) : null);
  return (
    <div className="mt-4 grid gap-4">
      {(!locked || p.owner) && (
        <>
          <label className="grid gap-1">
            <span className="text-label">{p.owner ? "Your name, as clients know you" : "Name"}</span>
            <input className="input" value={name} maxLength={30} onChange={(e) => setName(e.target.value)} autoComplete="off" />
          </label>
          {!p.owner && <div className="grid gap-2">
            <span className="text-label">Which sign-in is theirs?</span>
            <div className="flex flex-wrap gap-2" role="group" aria-label="Their sign-in">
              <Chip on={!userId} onClick={() => setUserId(null)}>
                None
              </Chip>
              {signIns.map((s) => (
                <Chip key={s.userId} on={userId === s.userId} onClick={() => setUserId(s.userId)}>
                  {s.name}
                </Chip>
              ))}
            </div>
            <span className="text-caption text-ink-muted">Inviting them by name sets this for you. Pick one only if they already sign in.</span>
          </div>}
          {services.length > 0 && (
            <div className="grid gap-2">
              <span className="text-label">What can clients book {p.name} for?</span>
              <div className="flex flex-wrap gap-2" role="group" aria-label={`What ${p.name} does`}>
                <Chip on={!does} onClick={() => setDoes(null)}>
                  Everything
                </Chip>
                <Chip on={!!does} onClick={() => setDoes(does ?? [])}>
                  Only some
                </Chip>
              </div>
              {does && (
                <ul className="divide-y divide-line rounded-md border border-line px-4">
                  {services.map((s) => (
                    <li key={s}>
                      <label className="flex min-h-12 cursor-pointer items-center gap-3 py-2">
                        <input type="checkbox" className="size-5 shrink-0 accent-brand" checked={does.includes(serviceKey(s))} onChange={(e) => setDoes(e.target.checked ? [...does, serviceKey(s)] : does.filter((x) => x !== serviceKey(s)))} />
                        <span className="text-body">{s}</span>
                      </label>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
          <button type="button" className="btn min-h-12" disabled={pending || name.trim().length < 2} onClick={() => onSave(name, userId, services.length ? does : undefined)}>
            {pending ? "Saving…" : "Save"}
          </button>
        </>
      )}
      {!alone && (
        <>
      <TimeOffCard off={p.off ?? []} person={{ id: p.id, name: p.name }} />
      <button type="button" className="btn btn-ghost min-h-12 text-danger" disabled={pending} onClick={onRemove}>
        Take {p.name} off the list
      </button>
      <p className="text-caption -mt-2 text-ink-muted">{p.owner ? "New bookings won't come to you by themselves, and the ones you have to come will have nobody on them." : "Their bookings to come go to you when you're free."} Past ones keep the name.</p>
        </>
      )}
      <p role="alert" className="text-caption min-h-5 text-danger">
        {error}
      </p>
    </div>
  );
}

function SendInvite({ name, business, link }: { name: string; business: string; link: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <>
      <a className="btn btn-lg w-full" href={`https://wa.me/?text=${encodeURIComponent(personInviteMessage(name, business, link))}`} target="_blank" rel="noopener noreferrer">
        <ActionIcon kind="whatsapp" />
        Send on WhatsApp
      </a>
      <button
        type="button"
        className="btn btn-secondary min-h-12"
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(link);
            setCopied(true);
            setTimeout(() => setCopied(false), 1800);
          } catch {}
        }}
      >
        {copied ? <Check aria-hidden="true" /> : <Copy aria-hidden="true" />}
        <span aria-live="polite">{copied ? "Copied" : "Copy the link"}</span>
      </button>
      <p className="text-caption text-ink-muted">Only {name} should open it. It works once, for 7 days.</p>
    </>
  );
}
