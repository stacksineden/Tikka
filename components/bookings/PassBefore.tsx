// "Before you come" on the booking pass: the owner's note for this service, and their own rule about coming late.
import { Check, Clock } from "lucide-react";

export function PassBefore({ lines, late, home, business }: { lines: string[]; late: string | null; home: boolean; business: string }) {
  if (!lines.length && !late) return null;
  return (
    <section className="grid gap-3 rounded-card border border-line bg-surface-raised p-4" aria-labelledby="before-title">
      <h2 id="before-title" className="text-body-lg font-semibold">
        {home ? `Before ${business} comes` : "Before you come"}
      </h2>
      {lines.length > 0 && (
        <ul className="grid gap-2.5">
          {lines.map((l) => (
            <li key={l} className="text-body flex items-start gap-2.5">
              <Check size={18} strokeWidth={2.5} className="mt-0.5 shrink-0" style={{ color: "var(--biz)" }} aria-hidden="true" />
              <span className="min-w-0 break-words">{l}</span>
            </li>
          ))}
        </ul>
      )}
      {late && (
        <p className={`text-body flex items-start gap-2.5 text-ink-muted ${lines.length ? "border-t border-line pt-3" : ""}`}>
          <Clock size={18} className="mt-0.5 shrink-0" aria-hidden="true" />
          <span className="min-w-0 break-words">{late}</span>
        </p>
      )}
    </section>
  );
}
