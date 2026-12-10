/** A Santa hat that sits on the Tikka mark for the Christmas season. Drawn on its own: the logo
 *  itself is never redrawn or recoloured (design/BRAND.md). Hidden unless the page is marked
 *  `data-season="christmas"` (lib/promo.ts SEASON_SCRIPT), so it goes by itself after 3 January. */
export function SantaHat({ height, still = false }: { height: number; still?: boolean }) {
  const w = Math.round(height * 0.7);
  return (
    <svg
      className={still ? undefined : "santa-hat"}
      aria-hidden="true"
      viewBox="0 0 40 34"
      width={w}
      height={Math.round((w * 34) / 40)}
      style={still ? undefined : { position: "absolute", left: Math.round(height * 0.14), top: Math.round(-height * 0.36), transform: "rotate(-14deg)", pointerEvents: "none" }}
    >
      <path d="M5 25 C8 12 16 4 28 4 C33 4 36.5 8 35 13 C30 10 26 13 25.5 25 Z" style={{ fill: "var(--festive-red)" }} />
      <circle cx="34.5" cy="13.5" r="4.2" style={{ fill: "var(--festive-white)" }} />
      <rect x="2" y="22.5" width="27" height="8.5" rx="4.25" style={{ fill: "var(--festive-white)" }} />
    </svg>
  );
}

/** Wraps a Tikka logo drawn as its own image (the night-stage lockup) so the hat sits on its mark. */
export function WithHat({ height, children }: { height: number; children: React.ReactNode }) {
  return (
    <span className="relative inline-flex shrink-0">
      {children}
      <SantaHat height={height} />
    </span>
  );
}
