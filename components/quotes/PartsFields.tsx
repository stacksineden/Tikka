"use client";

// "How will they pay the rest?" on a quote (lib/quote-parts.ts): on the day, or in parts before it.
// Picking parts fills in the amounts and dates; the owner changes any of them.

import { naira } from "@/lib/format";
import { maxParts, partsProblem, splitNeeds, stepName, suggestParts, type QuotePart } from "@/lib/quote-parts";

export function PartsFields({ parts, onChange, totalKobo, depositKobo, day, today }: { parts: QuotePart[]; onChange: (p: QuotePart[]) => void; totalKobo: number; depositKobo: number; day: string; today: string }) {
  const most = maxParts(totalKobo, depositKobo, day, today);
  const on = parts.length > 0;
  const needs = on ? null : splitNeeds(totalKobo, depositKobo, day, today);
  const set = (i: number, patch: Partial<QuotePart>) => onChange(parts.map((p, j) => (j === i ? { ...p, ...patch } : p)));
  const problem = partsProblem(parts, totalKobo, depositKobo, day, today);
  const pick = (yes: boolean) => `min-h-12 rounded-card border px-2 text-sm font-semibold disabled:opacity-60 ${yes ? "border-brand bg-brand-soft text-brand" : "border-line bg-surface"}`;
  return (
    <fieldset className="grid gap-3">
      <legend className="text-[19px] mb-2 font-bold">How will they pay the rest?</legend>
      <div className="grid grid-cols-2 gap-2">
        <button type="button" aria-pressed={!on} className={pick(!on)} onClick={() => onChange([])}>
          On the day
        </button>
        <button type="button" aria-pressed={on} className={pick(on)} disabled={most < 1} onClick={() => !on && onChange(suggestParts(totalKobo, depositKobo, day, today))}>
          In instalments
        </button>
      </div>
      {needs && <p className="text-caption text-ink-muted">{needs}</p>}
      {on && (
        <>
          {most > 1 && (
            <div className="grid gap-1.5">
              <span className="text-label">How many payments after the deposit?</span>
              <div className="flex gap-2">
                {Array.from({ length: most }, (_, i) => i + 1).map((n) => (
                  <button key={n} type="button" aria-pressed={parts.length === n} className={`${pick(parts.length === n)} min-w-12`} onClick={() => onChange(suggestParts(totalKobo, depositKobo, day, today, n))}>
                    {n}
                  </button>
                ))}
              </div>
            </div>
          )}
          <ul className="grid gap-3">
            {parts.map((p, i) => {
              const name = stepName(i + 1, parts.length);
              return (
                <li key={i} className="grid gap-1.5">
                  <span className="text-label">{name}</span>
                  <div className="grid grid-cols-2 gap-2">
                    <input className="input h-12 min-w-0" aria-label={`${name}: amount`} inputMode="numeric" value={p.kobo ? String(p.kobo / 100) : ""} onChange={(e) => set(i, { kobo: (Number(e.target.value.replace(/[^\d]/g, "").slice(0, 8)) || 0) * 100 })} placeholder="₦" />
                    <input type="date" className="input h-12 min-w-0" aria-label={`${name}: by`} value={p.due} max={day} onChange={(e) => set(i, { due: e.target.value })} />
                  </div>
                </li>
              );
            })}
          </ul>
          <p role="status" className={`text-caption ${problem ? "text-danger" : "text-ink-muted"}`}>
            {problem ?? `They see these dates on the quote and pay each one from their booking link. With the ${naira(depositKobo / 100)} deposit, that's the full ${naira(totalKobo / 100)}.`}
          </p>
        </>
      )}
    </fieldset>
  );
}
