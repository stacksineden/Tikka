"use client";

import { Loader2, Plus } from "lucide-react";
import { useState, useTransition } from "react";
import { removePersonAction, savePersonAction } from "@/app/app/booking-people-actions";
import { Sheet } from "@/components/bookings/Sheet";
import { Chip } from "@/components/today/Sheet";
import type { CalendarPerson } from "@/lib/staff-calendar";

// Settings → Team → Who does the work (docs/STAFF_CALENDARS.md): names, and whose sign-in is whose.

const PROBLEM: Record<string, string> = {
  bad_name: "Type a name, 2 to 30 letters.",
  name_taken: "That name is already on your list.",
  sign_in_taken: "That sign-in already belongs to someone on your list.",
  not_on_team: "They're not on your team any more. Refresh and try again.",
  needs_plus: "Adding people is part of Tikka Plus.",
  too_many: "That's 30 people, the most for now.",
};
const say = (kind: string) => PROBLEM[kind] ?? "That didn't work. Try again.";

export function PeopleEditor({ people, signIns, me, locked }: { people: CalendarPerson[]; /** Staff who sign in. */ signIns: { userId: string; name: string }[]; me: { userId: string; name: string }; locked: boolean }) {
  const [name, setName] = useState("");
  const [edit, setEdit] = useState<CalendarPerson | null>(null);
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
  const signInOf = (p: CalendarPerson) => (p.userId === me.userId ? "You" : signIns.find((s) => s.userId === p.userId) ? "Signs in and sees their own day" : "No sign-in");

  return (
    <div className="mt-4 grid gap-3">
      {people.length > 0 && (
        <ul className="divide-y divide-line overflow-hidden rounded-md border border-line">
          {people.map((p) => (
            <li key={p.id} className="flex min-h-14 items-center gap-3 px-4 py-2">
              <span className="min-w-0 flex-1">
                <span className="text-body block truncate font-semibold">{p.name}</span>
                <span className="text-caption block text-ink-muted">{signInOf(p)}</span>
              </span>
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
      {!edit && error && (
        <p role="alert" className="text-caption font-semibold text-danger">
          {error}
        </p>
      )}
      {note && (
        <p role="status" className="text-caption text-ink-muted">
          {note}
        </p>
      )}
      {edit && (
        <Sheet open onClose={() => setEdit(null)} title={edit.name}>
          <EditPerson
            key={edit.id}
            p={edit}
            // Sign-ins nobody else on the list has.
            signIns={[...signIns, { userId: me.userId, name: `${me.name} (you)` }].filter((s) => !people.some((x) => x.id !== edit.id && x.userId === s.userId))}
            locked={locked}
            pending={pending}
            error={error}
            onSave={(n, userId) =>
              start(async () => {
                setError("");
                const r = await savePersonAction(edit.id, n, userId).catch(() => ({ kind: "error" }));
                if (r.kind !== "saved") return setError(say(r.kind));
                setEdit(null);
              })
            }
            onRemove={() =>
              start(async () => {
                setError("");
                const r = await removePersonAction(edit.id).catch(() => ({ kind: "error" }) as Awaited<ReturnType<typeof removePersonAction>>);
                if (r.kind !== "removed") return setError(say(r.kind));
                setNote(`${edit.name} is off your list.${r.cleared ? ` ${r.cleared === 1 ? "1 booking to come has" : `${r.cleared} bookings to come have`} nobody on ${r.cleared === 1 ? "it" : "them"} now.` : ""}`);
                setEdit(null);
              })
            }
          />
        </Sheet>
      )}
    </div>
  );
}

function EditPerson({ p, signIns, locked, pending, error, onSave, onRemove }: { p: CalendarPerson; signIns: { userId: string; name: string }[]; locked: boolean; pending: boolean; error: string; onSave: (name: string, userId: string | null) => void; onRemove: () => void }) {
  const [name, setName] = useState(p.name);
  const [userId, setUserId] = useState<string | null>(p.userId ?? null);
  return (
    <div className="mt-4 grid gap-4">
      {!locked && (
        <>
          <label className="grid gap-1">
            <span className="text-label">Name</span>
            <input className="input" value={name} maxLength={30} onChange={(e) => setName(e.target.value)} autoComplete="off" />
          </label>
          <div className="grid gap-2">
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
            <span className="text-caption text-ink-muted">With one, they sign in on their own phone and see their own bookings. Invite them below first if they&apos;re not here.</span>
          </div>
          <button type="button" className="btn min-h-12" disabled={pending || name.trim().length < 2} onClick={() => onSave(name, userId)}>
            {pending ? "Saving…" : "Save"}
          </button>
        </>
      )}
      <button type="button" className="btn btn-ghost min-h-12 text-danger" disabled={pending} onClick={onRemove}>
        Take {p.name} off the list
      </button>
      <p className="text-caption -mt-2 text-ink-muted">Bookings to come will have nobody on them. Past ones keep the name.</p>
      <p role="alert" className="text-caption min-h-5 text-danger">
        {error}
      </p>
    </div>
  );
}
