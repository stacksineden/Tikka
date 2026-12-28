"use client";

import { useEffect, useRef } from "react";
import type { WeekRecap } from "@/lib/week-recap";

const naira = (kobo: number) => (kobo < 0 ? "−" : "") + "₦" + Math.round(Math.abs(kobo) / 100).toLocaleString("en-NG");

/** The last finished week, where Sunday's alert opens (/app/money#your-week). */
export function WeekRecapCard({ w }: { w: WeekRecap }) {
  const ref = useRef<HTMLElement>(null);
  // The card arrives after the page, so the browser can't find it by itself.
  useEffect(() => {
    if (location.hash === "#your-week") ref.current?.scrollIntoView({ block: "start" });
  }, []);
  const rows = [
    { label: "Money in", kobo: w.inKobo, tone: "text-success" },
    { label: "Spent", kobo: w.spentKobo, tone: "" },
    { label: w.keptKobo < 0 ? "Overspent" : "You kept", kobo: Math.abs(w.keptKobo), tone: w.keptKobo < 0 ? "text-danger" : "" },
  ];
  return (
    <section ref={ref} id="your-week" aria-labelledby="your-week-h" className="scroll-mt-20 rounded-card border border-line bg-surface-raised p-4 sm:px-5">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3">
        <h2 id="your-week-h" className="text-title">
          Your week
        </h2>
        <span className="text-caption text-ink-muted">{w.dates}</span>
      </div>
      <dl className="mt-2 grid gap-1.5">
        {rows.map((r) => (
          <div key={r.label} className="flex items-baseline justify-between gap-3">
            <dt className="text-ink-muted">{r.label}</dt>
            <dd className={`text-code font-bold ${r.tone}`}>{naira(r.kobo)}</dd>
          </div>
        ))}
      </dl>
      {w.best && (
        <p className="text-caption mt-2.5 border-t border-line pt-2.5 text-ink-muted">
          Best seller: <b className="text-ink">{w.best}</b>
        </p>
      )}
    </section>
  );
}
