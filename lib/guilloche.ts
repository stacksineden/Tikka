/**
 * Guilloché: the fine engraved rosettes on banknotes and certificates (The Print, docs/REWARD_CARD.md).
 * Pure: SVG paths for a rosette of a few interlaced hypotrochoids around (cx, cy). Worked out once per
 * size and shared by the card and its share image.
 */
export function rosette(cx: number, cy: number, radius: number, rings = 3, points = 260): string[] {
  const out: string[] = [];
  for (let k = 0; k < rings; k++) {
    const R = radius * (1 - k * 0.16);
    const r = R / (7 + k * 2);
    const d = R * (0.42 + k * 0.06);
    const ph = (k * Math.PI) / (rings * 3);
    let p = "";
    for (let i = 0; i <= points; i++) {
      const t = (i / points) * Math.PI * 2;
      const q = ((R - r) / r) * t;
      const x = cx + (R - r) * Math.cos(t + ph) + d * Math.cos(q - ph);
      const y = cy + (R - r) * Math.sin(t + ph) - d * Math.sin(q - ph);
      p += `${i ? "L" : "M"}${x.toFixed(1)} ${y.toFixed(1)}`;
    }
    out.push(p + "Z");
  }
  return out;
}

/** Concentric rings of fine waves, for the band behind a monogram. */
export function waveRings(cx: number, cy: number, from: number, to: number, count = 6, waves = 36): string[] {
  const out: string[] = [];
  for (let k = 0; k < count; k++) {
    const base = from + ((to - from) * k) / Math.max(1, count - 1);
    const amp = 1.2 + k * 0.25;
    let p = "";
    const n = 220;
    for (let i = 0; i <= n; i++) {
      const t = (i / n) * Math.PI * 2;
      const rr = base + amp * Math.sin(t * waves + k * 0.7);
      p += `${i ? "L" : "M"}${(cx + rr * Math.cos(t)).toFixed(1)} ${(cy + rr * Math.sin(t)).toFixed(1)}`;
    }
    out.push(p + "Z");
  }
  return out;
}
