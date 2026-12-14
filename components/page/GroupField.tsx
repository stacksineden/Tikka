"use client";

import { useEffect, useRef, useState } from "react";
import { OTHER_GROUP, PAGE_LIMITS } from "@/lib/page";

/**
 * Which group a service sits in ("Bridal", "Makeup", "Photography"): tap one the business already
 * uses, or type a new one. On the page each group is a tab; services without one show under
 * "Other" (withGroups()).
 *
 * A typed name is kept here and only saved when the owner finishes (leaves the box or presses
 * Enter): the list re-sorts services by group, so saving each letter moved the service into a new
 * "M" group, redrew it and closed the phone's keyboard after one letter (29 Nov 2026).
 */
export function GroupField({ id, value, groups, onChange }: { id: string; value: string; groups: string[]; onChange: (v: string) => void }) {
  const [draft, setDraft] = useState(value);
  const typing = useRef(false);
  // A chip tap (or a reset) changes the value from outside: show it, unless they're mid-word.
  useEffect(() => {
    if (!typing.current) setDraft(value);
  }, [value]);
  const current = value.trim();
  const commit = () => {
    typing.current = false;
    if (draft.trim() !== current) onChange(draft.trim());
  };
  return (
    <div className="grid gap-1.5">
      <label htmlFor={id} className="text-label">
        Group (optional)
      </label>
      <span className="text-caption text-ink-muted">
        Services in the same group show together under one tab on your page, like Makeup or Hair. Pick one{groups.length ? "" : " later"} or type a new one.
      </span>
      {groups.length > 0 && (
        <div className="flex flex-wrap gap-2" role="group" aria-label="Your groups">
          {groups.map((g) => (
            <button
              key={g}
              type="button"
              aria-pressed={g === current}
              onClick={() => {
                typing.current = false;
                setDraft(g);
                onChange(g);
              }}
              className={`inline-flex min-h-11 items-center rounded-pill border px-4 font-semibold ${g === current ? "border-brand bg-brand text-on-brand" : "border-line-strong bg-surface-raised"}`}
            >
              {g}
            </button>
          ))}
        </div>
      )}
      <input
        id={id}
        className="input"
        value={draft}
        maxLength={PAGE_LIMITS.group}
        placeholder={groups.length ? "Or type a new group" : "e.g. Bridal, Makeup, Photography"}
        enterKeyHint="done"
        onChange={(e) => {
          typing.current = true;
          setDraft(e.target.value);
        }}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            e.preventDefault();
            commit();
            e.currentTarget.blur();
          }
        }}
        autoComplete="off"
      />
      <span className="text-caption text-ink-muted">No group? It shows under &quot;{OTHER_GROUP}&quot;.</span>
    </div>
  );
}
