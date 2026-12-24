// The Christmas look on the homepage hero (24 Dec 2026): a tree drawn only with lights and Tikka's own
// ticket shape beside the phone on wide screens, and the same lights on a string under the header on
// phones. The words, buttons and demo don't change. Shown by `data-season="christmas"` like the Santa
// hat (lib/promo.ts), so it goes by itself after 3 January. Server-rendered SVG: no script, no image.

const COLOURS = ["gold", "festive-white", "gold", "festive-red", "gold", "brand", "festive-white", "success"] as const;
const r1 = (n: number) => Math.round(n * 10) / 10;
/** The same "random" every time, so the server draws one picture. */
const seeded = (i: number) => {
  const x = Math.sin(i * 127.1 + 11.7) * 43758.5453;
  return x - Math.floor(x);
};

function Defs({ id }: { id: string }) {
  return (
    <defs>
      {[...new Set(COLOURS)].map((c) => (
        <radialGradient key={c} id={`${id}-${c}`}>
          <stop offset="0" style={{ stopColor: `var(--${c})`, stopOpacity: 0.55 }} />
          <stop offset="1" style={{ stopColor: `var(--${c})`, stopOpacity: 0 }} />
        </radialGradient>
      ))}
    </defs>
  );
}

function Light({ id, x, y, r, i, dim = 1 }: { id: string; x: number; y: number; r: number; i: number; dim?: number }) {
  const c = COLOURS[i % COLOURS.length];
  return (
    <g opacity={dim === 1 ? undefined : dim}>
      <g className={`xl-t${i % 4}`}>
        <circle cx={r1(x)} cy={r1(y)} r={r1(r * 4)} fill={`url(#${id}-${c})`} />
        <circle cx={r1(x)} cy={r1(y)} r={r1(r)} style={{ fill: `var(--${c})` }} />
      </g>
    </g>
  );
}

/** A small Tikka: the ticket with its gold stub, hanging from the string. */
function Ticket({ x, y, s = 1, tilt = 0 }: { x: number; y: number; s?: number; tilt?: number }) {
  return (
    <g transform={`translate(${r1(x)} ${r1(y)}) rotate(${r1(tilt)}) scale(${s})`}>
      <path d="M0 0V5" style={{ stroke: "var(--gold)" }} strokeWidth="1" />
      <path d="M-6 7a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v9h-12z" style={{ fill: "var(--on-night)" }} />
      <path d="M-6 17h12v4a2 2 0 0 1-2 2h-8a2 2 0 0 1-2-2z" style={{ fill: "var(--gold)" }} />
    </g>
  );
}

const W = 340;
const H = 580;
const TOP = 46;
const TURNS = 8;

/** A point on the spiral: u goes from the top (0) to the ground (1); `front` is the half facing us. */
function at(u: number) {
  const a = u * TURNS * 2 * Math.PI;
  const rad = 6 + 148 * u;
  return { x: W / 2 + rad * Math.cos(a), y: TOP + u * 478 + rad * 0.17 * Math.sin(a), front: Math.sin(a) > 0 };
}

function strings() {
  const out: { front: boolean; d: string }[] = [];
  for (let i = 0; i <= 480; i++) {
    const p = at(i / 480);
    const last = out[out.length - 1];
    const xy = `${r1(p.x)} ${r1(p.y)}`;
    if (!last || last.front !== p.front) {
      if (last) last.d += `L${xy}`;
      out.push({ front: p.front, d: `M${xy}` });
    } else if (i % 3 === 0) last.d += `L${xy}`;
  }
  return out;
}

export function ChristmasTree() {
  // Evenly spaced along the string, not by turn, or the top would be crowded.
  const lights = Array.from({ length: 96 }, (_, i) => ({ i, ...at(Math.sqrt((i + 1) / 97)) }));
  const tickets = lights.filter((l) => l.front && l.y > TOP + 90 && l.i % 5 === 3);
  return (
    <svg aria-hidden="true" viewBox={`0 0 ${W} ${H}`} className="xmas pointer-events-none absolute top-0 -left-20 -z-10 h-[500px] w-auto max-xl:hidden">
      <Defs id="xt" />
      <ellipse cx={W / 2} cy={536} rx={165} ry={34} fill="url(#xt-gold)" opacity={0.55} />
      {strings().map((s, i) => (
        <path key={i} d={s.d} fill="none" strokeWidth={s.front ? 1.6 : 0.8} opacity={s.front ? 0.85 : 0.3} strokeLinecap="round" style={{ stroke: "var(--gold)" }} />
      ))}
      {tickets.map((l) => (
        <Ticket key={l.i} x={l.x} y={l.y} s={r1(0.75 + 0.5 * ((l.y - TOP) / 478))} tilt={(seeded(l.i) - 0.5) * 24} />
      ))}
      {lights.map((l) => (
        <Light key={l.i} id="xt" x={l.x} y={l.y} i={l.i} r={(l.front ? 2.4 : 1.4) + seeded(l.i) * 1.2} dim={l.front ? 1 : 0.55} />
      ))}
      {/* The star on top: the four-point spark from the Tikka card. */}
      <circle cx={W / 2} cy={26} r={26} fill="url(#xt-gold)" />
      <path d={`M${W / 2} 4c1.6 14.5 7.5 20.4 22 22c-14.5 1.6-20.4 7.5-22 22c-1.6-14.5-7.5-20.4-22-22c14.5-1.6 20.4-7.5 22-22z`} style={{ fill: "var(--gold)" }} />
    </svg>
  );
}

/** Phones and tablets: the string under the header, in three easy swags. */
export function ChristmasString() {
  const swag = 125;
  const y = (x: number) => 6 + 22 * (1 - ((((x % swag) / swag) * 2 - 1) ** 2));
  return (
    <svg aria-hidden="true" viewBox="0 0 375 52" className="xmas pointer-events-none mx-auto -mb-1 w-full max-w-xl xl:hidden">
      <Defs id="xs" />
      <path d={[0, 1, 2].map((n) => `M${n * swag} 6Q${(n + 0.5) * swag} 50 ${(n + 1) * swag} 6`).join("")} fill="none" strokeWidth="1.2" opacity="0.8" style={{ stroke: "var(--gold)" }} />
      {[0, 1, 2].map((n) => (
        <Ticket key={n} x={(n + 0.5) * swag} y={28} s={0.95} tilt={[-7, 5, -4][n]} />
      ))}
      {Array.from({ length: 24 }, (_, i) => {
        const x = 8 + i * 15.6;
        return Math.abs((x % swag) - swag / 2) < 7 ? null : <Light key={i} id="xs" x={x} y={y(x) + 2} i={i} r={2.3 + seeded(i) * 0.8} />;
      })}
    </svg>
  );
}
