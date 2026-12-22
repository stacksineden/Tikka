/**
 * The Print's fine wavy border, like a banknote's edge (docs/REWARD_CARD.md): three lines around a
 * w×h card, as SVG paths. Pure, so the card (components/tikka/TikkaCard.tsx) and its share image
 * (lib/og-art.tsx) draw the same edge.
 */
export function printWave(w = 280, h = 392): string[] {
  const out: string[] = [];
  for (let k = 0; k < 3; k++) {
    const o = 8 + k * 1.7;
    const amp = 1.5;
    const per = 6.5;
    const ph = k * 1.1;
    let d = "";
    const side = (x0: number, y0: number, x1: number, y1: number) => {
      const len = Math.hypot(x1 - x0, y1 - y0);
      const nx = (y1 - y0) / len;
      const ny = -(x1 - x0) / len;
      for (let t = 0; t <= len; t += 2) {
        const a = amp * Math.sin(t / per + ph);
        const x = x0 + ((x1 - x0) * t) / len + nx * a;
        const y = y0 + ((y1 - y0) * t) / len + ny * a;
        d += `${d ? "L" : "M"}${x.toFixed(1)} ${y.toFixed(1)}`;
      }
    };
    side(o + 8, o, w - o - 8, o);
    side(w - o, o + 8, w - o, h - o - 8);
    side(w - o - 8, h - o, o + 8, h - o);
    side(o, h - o - 8, o, o + 8);
    out.push(d);
  }
  return out;
}
