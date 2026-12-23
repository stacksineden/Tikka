/** The visits as circles: used ones filled in, the rest still to come. The words beside it say the same. */
export function VisitDots({ visits, used, color = "var(--brand)", size = 14 }: { visits: number; used: number; color?: string; size?: number }) {
  return (
    <span className="flex flex-wrap gap-1.5" aria-hidden="true">
      {Array.from({ length: visits }, (_, i) => (
        <span key={i} className="rounded-pill border-2" style={{ width: size, height: size, borderColor: color, background: i < used ? color : "transparent" }} />
      ))}
    </span>
  );
}
