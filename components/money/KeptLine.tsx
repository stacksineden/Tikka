import Link from "next/link";
import type { MoneyDay } from "@/lib/ledger";
import { keptSoFar, type Period } from "@/lib/money-report";

// One line, like a share price (18 Dec 2026, from the founder's example): what they've kept so far,
// adding up day by day: up when money comes in, down when they spend. A soft fill under it, the
// days along the bottom, the period switch under that. SVG, no chart library, no JavaScript.

const W = 300;
const H = 120;

const TABS: { p: Period; label: string }[] = [
  { p: "week", label: "This week" },
  { p: "month", label: "This month" },
  { p: "last-month", label: "Last month" },
];

function axisLabel(day: string, many: boolean): string {
  const d = new Date(`${day}T12:00:00Z`);
  if (!many) return d.toLocaleDateString("en-GB", { weekday: "short", timeZone: "UTC" });
  const n = d.getUTCDate();
  return n === 1 || n % 7 === 1 ? String(n) : "";
}

export function KeptLine({ days, today, period, href = "/app/money" }: { days: MoneyDay[]; today: string; period: Period; href?: string }) {
  const values = keptSoFar(days, today);
  const drawn = values.filter((v): v is number => v !== null);
  const lo = Math.min(0, ...drawn);
  const hi = Math.max(0, ...drawn);
  const span = hi - lo || 1;
  const y = (v: number) => 8 + (1 - (v - lo) / span) * (H - 16);
  // Each day's point sits over its label (the middle of its slot).
  const x = (i: number) => ((i + 0.5) / days.length) * W;
  // The line starts at ₦0 at the start of the period, then each day's end.
  const pts: [number, number][] = [[0, y(0)]];
  values.forEach((v, i) => {
    if (v !== null) pts.push([x(i), y(v)]);
  });
  const line = pts.map(([a, b], i) => `${i ? "L" : "M"}${a.toFixed(1)},${b.toFixed(1)}`).join(" ");
  const last = pts[pts.length - 1];
  const fill = `${line} L${last[0].toFixed(1)},${H} L0,${H} Z`;
  const down = (drawn[drawn.length - 1] ?? 0) < 0;
  const many = days.length > 10;

  return (
    <figure className="grid gap-2">
      <figcaption className="sr-only">What you kept so far, day by day</figcaption>
      <div className={`relative ${down ? "text-danger" : "text-success"}`}>
      <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className="block h-40 w-full" aria-hidden="true">
        <defs>
          <linearGradient id="kept-fill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="currentColor" stopOpacity="0.22" />
            <stop offset="100%" stopColor="currentColor" stopOpacity="0" />
          </linearGradient>
        </defs>
        {lo < 0 && <line x1="0" x2={W} y1={y(0)} y2={y(0)} stroke="currentColor" strokeOpacity="0.35" strokeDasharray="3 4" vectorEffect="non-scaling-stroke" />}
        {pts.length > 1 && (
          <>
            <path d={fill} fill="url(#kept-fill)" />
            <path d={line} fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
          </>
        )}
      </svg>
      {pts.length > 1 && (
        <span
          className="absolute size-2.5 -translate-x-1/2 -translate-y-1/2 rounded-pill bg-current ring-4 ring-current/20"
          style={{ left: `${(last[0] / W) * 100}%`, top: `${(last[1] / H) * 100}%` }}
          aria-hidden="true"
        />
      )}
      </div>
      <div className="flex" aria-hidden="true">
        {days.map((d) => (
          <span key={d.day} className={`text-caption min-w-0 flex-1 text-center ${d.day === today ? "font-bold text-ink" : "text-ink-muted"}`}>
            {axisLabel(d.day, many)}
          </span>
        ))}
      </div>
      <nav aria-label="Period" className="mt-2 grid grid-cols-3">
        {TABS.map((t) => (
          <Link
            key={t.p}
            href={t.p === "week" ? href : `${href}?p=${t.p}`}
            aria-current={t.p === period ? "page" : undefined}
            scroll={false}
            className={`text-label flex min-h-11 items-center justify-center rounded-pill ${t.p === period ? "bg-surface-sunken text-ink" : "text-brand"}`}
          >
            {t.label}
          </Link>
        ))}
      </nav>
    </figure>
  );
}
