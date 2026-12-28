"use client";

// "Before you come" on Your page (lib/before-visit.ts): the owner writes what clients should do before
// they come, once, and taps the services it's for. Tikka suggests nothing. Clients see it on their pass.

import { Check, Loader2, Plus } from "lucide-react";
import { useState, useTransition } from "react";
import { saveBeforeAction } from "@/app/app/before-visit-actions";
import { splitTips } from "@/lib/aftercare";
import { BEFORE_MAX, type BeforeNote } from "@/lib/before-visit";

export function BeforeYouCome({ notes, without }: { notes: BeforeNote[]; without: string[] }) {
  // The note being written: `was` is the services it had, `choices` those it can be for.
  const [form, setForm] = useState<{ key: string; was: string[]; choices: string[] } | null>(null);
  const [text, setText] = useState("");
  const [picked, setPicked] = useState<string[]>([]);
  const [said, setSaid] = useState("");
  const [error, setError] = useState("");
  const [pending, start] = useTransition();

  const open = (n: BeforeNote | null) => {
    const was = n?.services ?? [];
    const choices = [...was, ...without];
    setForm({ key: n?.notes ?? "", was, choices });
    setText(n?.notes ?? "");
    setPicked(n ? was : choices.length === 1 ? choices : []);
    setSaid("");
    setError("");
  };
  const save = (list: { service: string; notes: string }[], done: string) =>
    start(async () => {
      setError("");
      const r = await saveBeforeAction(list).catch(() => ({ ok: false as const, error: "That didn't save. Try again." }));
      if (!r.ok) return setError(r.error);
      setForm(null);
      setSaid(done);
    });
  const submit = () => {
    if (!text.trim()) return setError("Write the note first.");
    if (!picked.length) return setError("Tap the services it's for.");
    save(
      form!.choices.filter((s) => picked.includes(s) || form!.was.includes(s)).map((service) => ({ service, notes: picked.includes(service) ? text : "" })),
      "Saved. Clients see it on their booking pass.",
    );
  };

  const editor = form && (
    <div className="grid gap-4 rounded-md border border-line p-3">
      <label className="grid gap-1.5">
        <span className="text-label">What should they do before they come?</span>
        <textarea className="input min-h-28 resize-y py-2.5 leading-6" value={text} maxLength={BEFORE_MAX} onChange={(e) => (setText(e.target.value), setError(""))} />
        <span className="text-caption text-ink-muted">Write it the way you&apos;d tell a client. One thing on each line.</span>
      </label>
      <fieldset className="grid gap-2">
        <legend className="text-label mb-2">Which services is it for?</legend>
        <div className="flex flex-wrap gap-2">
          {form.choices.length > 1 && (
            <Chip on={picked.length === form.choices.length} onClick={() => (setPicked(picked.length === form.choices.length ? [] : form.choices), setError(""))}>
              {notes.some((n) => n.notes !== form.key) ? "All the rest" : "All of them"}
            </Chip>
          )}
          {form.choices.map((s) => (
            <Chip key={s} on={picked.includes(s)} onClick={() => (setPicked(picked.includes(s) ? picked.filter((x) => x !== s) : [...picked, s]), setError(""))}>
              {s}
            </Chip>
          ))}
        </div>
      </fieldset>
      {error && (
        <p role="alert" className="text-caption font-semibold text-danger">
          {error}
        </p>
      )}
      <div className="grid grid-cols-2 gap-2">
        <button type="button" className="btn btn-secondary min-h-12 rounded-pill" disabled={pending} onClick={() => setForm(null)}>
          Cancel
        </button>
        <button type="button" className="btn min-h-12 rounded-pill" disabled={pending} onClick={submit}>
          {pending && <Loader2 className="animate-spin" aria-hidden="true" />} Save
        </button>
      </div>
      {form.was.length > 0 && (
        <button type="button" className="btn btn-ghost min-h-11 text-label text-danger" disabled={pending} onClick={() => save(form.was.map((service) => ({ service, notes: "" })), "Removed.")}>
          Remove this note
        </button>
      )}
    </div>
  );

  return (
    <div className="grid gap-3">
      <p className="text-body text-ink-muted">Anything clients should do or bring before they come. They see it on their booking pass.</p>
      {said && (
        <p role="status" className="text-label flex items-center gap-1.5 rounded-md bg-success-soft px-3 py-2.5 text-success">
          <Check size={16} aria-hidden="true" /> {said}
        </p>
      )}
      {notes.map((n) =>
        form?.key === n.notes ? (
          <div key={n.notes}>{editor}</div>
        ) : (
          <div key={n.notes} className="flex items-start gap-2 rounded-md border border-line p-3">
            <div className="min-w-0 flex-1">
              <ul className="text-body grid gap-0.5">
                {splitTips(n.notes).map((l, i) => (
                  <li key={i} className="break-words">{l}</li>
                ))}
              </ul>
              <p className="text-caption mt-1.5 text-ink-muted">For {n.services.length > 3 ? `${n.services.slice(0, 2).join(", ")} and ${n.services.length - 2} more` : n.services.join(", ")}</p>
            </div>
            <button type="button" className="text-label -my-1 min-h-11 shrink-0 px-2 text-brand" onClick={() => open(n)}>
              Change
            </button>
          </div>
        ),
      )}
      {form?.key === "" && editor}
      {!form && without.length > 0 && (
        <button type="button" className="btn btn-secondary min-h-12 w-full rounded-pill" onClick={() => open(null)}>
          <Plus aria-hidden="true" /> {notes.length ? "Add another note" : "Write a note"}
        </button>
      )}
    </div>
  );
}

function Chip({ on, onClick, children }: { on: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button type="button" aria-pressed={on} onClick={onClick} className={`text-label inline-flex min-h-11 items-center gap-1.5 rounded-pill border px-4 text-left ${on ? "border-brand bg-brand-soft text-brand" : "border-line-strong"}`}>
      {on && <Check size={15} aria-hidden="true" />}
      {children}
    </button>
  );
}
