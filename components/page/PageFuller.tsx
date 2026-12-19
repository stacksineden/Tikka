"use client";

// "Make your page fuller" on Your page (lib/page-fuller.ts): the first 3 things still to do, one
// button each, the rest behind "See N more". Gone once everything's done.
import { ArrowRight, Check } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import type { FullerStep } from "@/lib/page-fuller";

export function PageFuller({ steps }: { steps: FullerStep[] }) {
  const [all, setAll] = useState(false);
  const todo = steps.filter((s) => !s.done);
  if (!todo.length) return null;
  const done = steps.length - todo.length;
  const shown = all ? todo : todo.slice(0, 3);
  return (
    <section aria-labelledby="fuller-title" className="grid gap-3 rounded-card border border-line bg-surface-raised p-4">
      <div>
        <h2 id="fuller-title" className="text-title">
          Make your page fuller
        </h2>
        <p className="text-caption text-ink-muted">
          {done} of {steps.length} done. A full page gets more bookings.
        </p>
        <div className="mt-2 flex gap-1" aria-hidden="true">
          {steps.map((s) => (
            <span key={s.id} className={`h-1.5 flex-1 rounded-pill ${s.done ? "bg-success" : "bg-surface-sunken"}`} />
          ))}
        </div>
      </div>
      <ul className="grid gap-2">
        {shown.map((s) => (
          <li key={s.id} className="flex items-center gap-3 rounded-md border border-line p-3">
            <span className="min-w-0 flex-1">
              <span className="text-label block">{s.title}</span>
              <span className="text-caption block text-ink-muted">{s.why}</span>
            </span>
            <Link
              href={s.href.startsWith("#") ? s.href.split("/")[0] : s.href}
              onClick={(e) => {
                if (!s.href.startsWith("#")) return;
                e.preventDefault();
                openCard(s.href.slice(1));
              }}
              className="btn btn-secondary shrink-0"
            >
              {s.action}
              <ArrowRight aria-hidden="true" />
            </Link>
          </li>
        ))}
      </ul>
      {todo.length > 3 && (
        <button type="button" className="text-label inline-flex min-h-11 items-center justify-self-start text-brand underline underline-offset-4" onClick={() => setAll(!all)}>
          {all ? "Show fewer" : `See ${todo.length - 3} more`}
        </button>
      )}
      {done > 0 && (
        <p className="text-caption inline-flex items-center gap-1.5 text-success">
          <Check size={14} aria-hidden="true" />
          {steps
            .filter((s) => s.done)
            .map((s) => s.title)
            .join(" · ")}
        </p>
      )}
    </section>
  );
}

/** Opens the editor's card for that section (a <details> with that id) and scrolls to it. */
function openCard(target: string) {
  // "#page-services/svc-<id>": open the card, then that service's sheet.
  const [id, item] = target.split("/");
  const el = document.getElementById(id);
  if (el instanceof HTMLDetailsElement) el.open = true;
  setTimeout(() => {
    const row = item ? document.getElementById(item)?.querySelector("button") : null;
    if (row) row.click();
    else el?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, 0);
}
