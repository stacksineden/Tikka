"use client";

// "Before you come" on Your page (lib/before-visit.ts): one tap uses Tikka's ready-made notes for every
// service that has one; each can be changed, or left out. Clients see them on their booking pass.

import { Check, Loader2 } from "lucide-react";
import { useState, useTransition } from "react";
import { saveBeforeAction } from "@/app/app/before-visit-actions";
import { splitTips } from "@/lib/aftercare";
import { BEFORE_MAX, type BeforeRow } from "@/lib/before-visit";

const FIRST = 5;

export function BeforeYouCome({ rows }: { rows: BeforeRow[] }) {
  const [editing, setEditing] = useState<string | null>(null);
  const [text, setText] = useState("");
  const [said, setSaid] = useState("");
  const [error, setError] = useState("");
  const [all, setAll] = useState(false);
  const [pending, start] = useTransition();
  const waiting = rows.filter((r) => r.own === null && r.ready.length);
  const shown = all ? rows : rows.slice(0, FIRST);

  const save = (list: { service: string; notes: string }[], done: string) =>
    start(async () => {
      setError("");
      setSaid("");
      const r = await saveBeforeAction(list).catch(() => ({ ok: false as const, error: "That didn't save. Try again." }));
      if (!r.ok) return setError(r.error);
      setEditing(null);
      setSaid(done);
    });

  return (
    <div className="grid gap-3">
      <p className="text-body text-ink-muted">Tell clients how to get ready. They see it on their booking pass.</p>
      {said && (
        <p role="status" className="text-label flex items-center gap-1.5 rounded-md bg-success-soft px-3 py-2.5 text-success">
          <Check size={16} aria-hidden="true" /> {said}
        </p>
      )}
      {waiting.length > 0 && editing === null && (
        <div className="grid gap-1.5">
          <button type="button" className="btn min-h-12 w-full rounded-pill" disabled={pending} onClick={() => save(waiting.map((r) => ({ service: r.service, notes: r.ready.join("\n") })), "Saved. Clients see them on their booking pass.")}>
            {pending && <Loader2 className="animate-spin" aria-hidden="true" />} Use these notes
          </button>
          <p className="text-caption text-center text-ink-muted">We wrote them for you. Change any you like. Clients don&apos;t see them until you tap this.</p>
        </div>
      )}
      <ul className="grid gap-2">
        {shown.map((r) => {
          const lines = r.own === null ? r.ready : splitTips(r.own);
          const open = editing === r.service;
          return (
            <li key={r.service} className="grid gap-2 rounded-md border border-line p-3">
              <div className="flex items-start gap-2">
                <div className="min-w-0 flex-1">
                  <p className="text-body font-semibold">{r.service}</p>
                  {!open &&
                    (lines.length ? (
                      <ul className="text-caption mt-1 grid gap-0.5 text-ink-muted">
                        {lines.map((l) => (
                          <li key={l}>• {l}</li>
                        ))}
                      </ul>
                    ) : (
                      <p className="text-caption text-ink-muted">No note</p>
                    ))}
                </div>
                {!open && (
                  <button type="button" className="text-label min-h-11 shrink-0 px-2 text-brand" aria-label={`${lines.length ? "Change" : "Add"} the note for ${r.service}`} onClick={() => (setEditing(r.service), setText(lines.join("\n")), setError(""), setSaid(""))}>
                    {lines.length ? "Change" : "Add"}
                  </button>
                )}
              </div>
              {open && (
                <div className="grid gap-2">
                  <textarea
                    className="input min-h-32 resize-y py-2.5 leading-6"
                    aria-label={`What clients should do before ${r.service}`}
                    value={text}
                    maxLength={BEFORE_MAX}
                    placeholder="e.g. Come with a bare face"
                    onChange={(e) => setText(e.target.value)}
                  />
                  <p className="text-caption text-ink-muted">One thing on each line, the way you&apos;d say it. Leave it empty for no note.</p>
                  <div className="grid grid-cols-2 gap-2">
                    <button type="button" className="btn btn-secondary min-h-12 rounded-pill" disabled={pending} onClick={() => setEditing(null)}>
                      Cancel
                    </button>
                    <button type="button" className="btn min-h-12 rounded-pill" disabled={pending} onClick={() => save([{ service: r.service, notes: text }], text.trim() ? "Saved. Clients see it on their booking pass." : `Saved. No note for ${r.service}.`)}>
                      {pending && <Loader2 className="animate-spin" aria-hidden="true" />} Save
                    </button>
                  </div>
                </div>
              )}
            </li>
          );
        })}
      </ul>
      {error && (
        <p role="alert" className="text-caption font-semibold text-danger">
          {error}
        </p>
      )}
      {rows.length > FIRST && (
        <button type="button" className="text-label min-h-11 justify-self-start text-brand underline underline-offset-4" onClick={() => setAll(!all)}>
          {all ? "Show fewer" : `See ${rows.length - FIRST} more`}
        </button>
      )}
    </div>
  );
}
