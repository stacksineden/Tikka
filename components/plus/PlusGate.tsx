import { ChevronRight, Sparkles } from "lucide-react";
import Link from "next/link";

// The one card for something that's part of Tikka Plus (docs/PLUS_PHASES.md): what it does for them
// in plain words, and one button. Server-rendered; no JavaScript.

export function PlusGate({ part = "Part of Tikka Plus", title, lines, cta = "See Tikka Plus", href = "/app/plus" }: { part?: string; title: string; lines: string[]; cta?: string; href?: string }) {
  return (
    <section className="grid gap-3 rounded-card border border-line bg-surface-raised p-4" aria-label={part}>
      <div className="flex items-start gap-3">
        <span className="grid size-10 shrink-0 place-items-center rounded-pill bg-brand-soft text-brand">
          <Sparkles size={20} aria-hidden="true" />
        </span>
        <div className="min-w-0">
          <p className="text-caption font-semibold text-brand">{part}</p>
          <h2 className="text-[17px] leading-snug font-bold">{title}</h2>
        </div>
      </div>
      {lines.length > 0 && (
        <ul className="text-body grid gap-1.5 text-ink-muted">
          {lines.map((l) => (
            <li key={l} className="flex gap-2">
              <span aria-hidden="true" className="text-brand">•</span>
              <span>{l}</span>
            </li>
          ))}
        </ul>
      )}
      <Link href={href} className="btn btn-lg w-full rounded-pill">
        {cta} <ChevronRight size={18} aria-hidden="true" />
      </Link>
    </section>
  );
}
