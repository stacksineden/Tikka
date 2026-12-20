"use client";

import { Check } from "lucide-react";

/**
 * "I send a quote for this" on a service (Your page and setup): for jobs priced after talking, like a
 * wedding. On the page the service shows Get a quote instead of Book, and it needs no price.
 */
export function QuoteSwitch({ on, onChange }: { on: boolean; onChange: (v: boolean) => void }) {
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={on}
      onClick={() => onChange(!on)}
      className={`flex min-h-16 w-full items-center gap-3 rounded-md border-2 px-3 py-3 text-left ${on ? "border-brand bg-brand-soft" : "border-line bg-surface-raised"}`}
    >
      <span className={`grid size-7 shrink-0 place-items-center rounded-lg border-2 ${on ? "border-brand bg-brand text-on-brand" : "border-line-strong bg-surface-raised text-transparent"}`} aria-hidden="true">
        <Check size={16} />
      </span>
      <span className="min-w-0">
        <b className="block text-[15px]">I send a quote for this</b>
        <span className="text-caption block text-ink-muted">For jobs you price after talking, like a wedding. Customers tap Get a quote and you send the price on WhatsApp.</span>
      </span>
    </button>
  );
}
