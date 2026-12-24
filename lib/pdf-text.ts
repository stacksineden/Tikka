// A PDF of several A4 pages with real text (it can be selected, searched and printed sharp), written by
// hand like lib/pdf.ts: a year of payments as pictures would be too heavy to send. Fonts are TrueType,
// embedded whole. Pure, tested in lib/pdf-text.test.ts. Sizes are points, measured from the top left.
import { deflateSync } from "node:zlib";

export const A4 = { width: 595.28, height: 841.89 };

export interface PdfFont {
  data: Buffer;
  unitsPerEm: number;
  ascent: number;
  descent: number;
  box: number[];
  glyph(code: number): number;
  width(glyph: number): number;
  glyphs: number;
}

/** What a PDF needs from a TrueType file: which glyph a character is, and how wide it is. */
export function readFont(file: ArrayBuffer | Uint8Array): PdfFont {
  const data = file instanceof Uint8Array ? Buffer.from(file) : Buffer.from(new Uint8Array(file));
  const at = new Map<string, number>();
  for (let i = 0; i < data.readUInt16BE(4); i++) at.set(data.toString("latin1", 12 + i * 16, 16 + i * 16), data.readUInt32BE(20 + i * 16));
  const need = (t: string) => {
    const o = at.get(t);
    if (o === undefined) throw new Error(`The font has no ${t} table.`);
    return o;
  };
  const head = need("head");
  const hhea = need("hhea");
  const hmtx = need("hmtx");
  const cmap = need("cmap");
  const metrics = data.readUInt16BE(hhea + 34);

  // The Windows Unicode table (format 4) has every character Tikka prints.
  let sub = -1;
  for (let i = 0; i < data.readUInt16BE(cmap + 2); i++) {
    const o = cmap + data.readUInt32BE(cmap + 8 + i * 8);
    if (data.readUInt16BE(o) === 4) sub = o;
  }
  if (sub < 0) throw new Error("The font has no character table we can read.");
  const seg = data.readUInt16BE(sub + 6); // twice the number of segments
  const cache = new Map<number, number>();
  const find = (code: number): number => {
    if (code > 0xffff) return 0;
    for (let i = 0; i < seg; i += 2) {
      if (data.readUInt16BE(sub + 14 + i) < code) continue;
      const start = data.readUInt16BE(sub + 16 + seg + i);
      if (start > code) return 0;
      const delta = data.readUInt16BE(sub + 16 + seg * 2 + i);
      const rangeAt = sub + 16 + seg * 3 + i;
      const range = data.readUInt16BE(rangeAt);
      if (!range) return (code + delta) & 0xffff;
      const g = data.readUInt16BE(rangeAt + range + (code - start) * 2);
      return g ? (g + delta) & 0xffff : 0;
    }
    return 0;
  };
  return {
    data,
    unitsPerEm: data.readUInt16BE(head + 18),
    box: [36, 38, 40, 42].map((o) => data.readInt16BE(head + o)),
    ascent: data.readInt16BE(hhea + 4),
    descent: data.readInt16BE(hhea + 6),
    glyphs: data.readUInt16BE(need("maxp") + 4),
    glyph(code) {
      let g = cache.get(code);
      if (g === undefined) cache.set(code, (g = find(code)));
      return g;
    },
    width: (g) => data.readUInt16BE(hmtx + Math.min(g, metrics - 1) * 4),
  };
}

const hex4 = (n: number) => n.toString(16).padStart(4, "0").toUpperCase();
const utf16 = (s: string) => Array.from({ length: s.length }, (_, i) => hex4(s.charCodeAt(i))).join("");
const n2 = (n: number) => String(Math.round(n * 100) / 100);
const rgb = (hex: string) => [1, 3, 5].map((i) => n2(parseInt(hex.slice(i, i + 2), 16) / 255)).join(" ");

export interface TextStyle {
  size: number;
  color: string;
  bold?: boolean;
  align?: "left" | "right";
}

export class TextPdf {
  private pages: string[][] = [];
  private used = [new Map<number, number>(), new Map<number, number>()];
  constructor(private fonts: { regular: PdfFont; bold: PdfFont }) {}

  get pageCount() {
    return this.pages.length;
  }
  addPage() {
    this.pages.push([]);
  }
  private font(bold?: boolean) {
    return bold ? this.fonts.bold : this.fonts.regular;
  }
  /** Characters the font can't draw (emoji) are left out, never printed as boxes. */
  private codes(s: string, bold?: boolean): number[] {
    return [...s.normalize("NFC")].map((c) => c.codePointAt(0)!).filter((c) => this.font(bold).glyph(c) > 0);
  }
  measure(s: string, size: number, bold?: boolean): number {
    const f = this.font(bold);
    return (this.codes(s, bold).reduce((n, c) => n + f.width(f.glyph(c)), 0) * size) / f.unitsPerEm;
  }
  /** Shortened with … when it's wider than the space. */
  fit(s: string, width: number, size: number, bold?: boolean): string {
    if (this.measure(s, size, bold) <= width) return s;
    const c = [...s];
    while (c.length && this.measure(`${c.join("").trimEnd()}…`, size, bold) > width) c.pop();
    return `${c.join("").trimEnd()}…`;
  }
  /** Broken into lines between words. */
  wrap(s: string, width: number, size: number, bold?: boolean): string[] {
    const out: string[] = [];
    let line = "";
    for (const w of s.split(/\s+/).filter(Boolean)) {
      const next = line ? `${line} ${w}` : w;
      if (line && this.measure(next, size, bold) > width) {
        out.push(line);
        line = w;
      } else line = next;
    }
    if (line) out.push(line);
    return out.map((l) => this.fit(l, width, size, bold));
  }
  /** `y` is the line the letters stand on. `page` counts from 0; the last page when left out. */
  text(s: string, x: number, y: number, o: TextStyle, page = this.pages.length - 1) {
    const f = this.font(o.bold);
    const glyphs = this.codes(s, o.bold).map((c) => {
      const g = f.glyph(c);
      this.used[o.bold ? 1 : 0].set(g, c);
      return hex4(g);
    });
    if (!glyphs.length) return;
    const left = o.align === "right" ? x - this.measure(s, o.size, o.bold) : x;
    this.pages[page].push(`BT /F${o.bold ? 2 : 1} ${n2(o.size)} Tf ${rgb(o.color)} rg ${n2(left)} ${n2(A4.height - y)} Td <${glyphs.join("")}> Tj ET`);
  }
  line(x1: number, x2: number, y: number, color: string, width = 0.75) {
    this.pages.at(-1)!.push(`${rgb(color)} RG ${n2(width)} w ${n2(x1)} ${n2(A4.height - y)} m ${n2(x2)} ${n2(A4.height - y)} l S`);
  }
  /** A filled box with round corners. */
  box(x: number, y: number, w: number, h: number, color: string, r = 8) {
    const k = r * 0.4477;
    const [l, t, R, b] = [x, A4.height - y, x + w, A4.height - y - h];
    const p = (...v: number[]) => v.map(n2).join(" ");
    this.pages.at(-1)!.push(
      `${rgb(color)} rg ${p(l + r, t)} m ${p(R - r, t)} l ${p(R - k, t, R, t - k, R, t - r)} c ${p(R, b + r)} l ${p(R, b + k, R - k, b, R - r, b)} c ${p(l + r, b)} l ${p(l + k, b, l, b + k, l, b + r)} c ${p(l, t - r)} l ${p(l, t - k, l + k, t, l + r, t)} c f`,
    );
  }

  save(title: string): Buffer {
    const objects: (string | Buffer)[][] = [];
    const add = (...o: (string | Buffer)[]) => objects.push(o);
    const stream = (body: Buffer, extra = "") => {
      const z = deflateSync(body);
      return [`<< /Length ${z.length} /Filter /FlateDecode${extra} >>\nstream\n`, z, "\nendstream"];
    };
    // 1 catalog, 2 pages, 3 info, 4–8 the regular font, 9–13 the bold one, then each page and its content.
    const first = 14;
    add("<< /Type /Catalog /Pages 2 0 R /Lang (en-NG) /ViewerPreferences << /DisplayDocTitle true >> >>");
    add(`<< /Type /Pages /Kids [${this.pages.map((_, i) => `${first + i * 2} 0 R`).join(" ")}] /Count ${this.pages.length} >>`);
    add(`<< /Title <FEFF${utf16(title)}> /Producer (Tikka) >>`);
    [this.fonts.regular, this.fonts.bold].forEach((f, i) => {
      const id = 4 + i * 5;
      const name = i ? "TikkaBold" : "TikkaText";
      const em = (v: number) => Math.round((v * 1000) / f.unitsPerEm);
      const used = [...this.used[i]].sort((a, b) => a[0] - b[0]);
      add(`<< /Type /Font /Subtype /Type0 /BaseFont /${name} /Encoding /Identity-H /DescendantFonts [${id + 1} 0 R] /ToUnicode ${id + 4} 0 R >>`);
      add(`<< /Type /Font /Subtype /CIDFontType2 /BaseFont /${name} /CIDSystemInfo << /Registry (Adobe) /Ordering (Identity) /Supplement 0 >> /CIDToGIDMap /Identity /FontDescriptor ${id + 2} 0 R /DW 0 /W [${used.map(([g]) => `${g} [${em(f.width(g))}]`).join(" ")}] >>`);
      add(`<< /Type /FontDescriptor /FontName /${name} /Flags 32 /FontBBox [${f.box.map(em).join(" ")}] /ItalicAngle 0 /Ascent ${em(f.ascent)} /Descent ${em(f.descent)} /CapHeight ${em(f.ascent * 0.75)} /StemV ${i ? 140 : 80} /FontFile2 ${id + 3} 0 R >>`);
      add(...stream(f.data, ` /Length1 ${f.data.length}`));
      const maps: string[] = [];
      for (let k = 0; k < used.length; k += 100) {
        const part = used.slice(k, k + 100);
        maps.push(`${part.length} beginbfchar\n${part.map(([g, c]) => `<${hex4(g)}> <${utf16(String.fromCodePoint(c))}>`).join("\n")}\nendbfchar`);
      }
      add(...stream(Buffer.from(`/CIDInit /ProcSet findresource begin\n12 dict begin\nbegincmap\n/CMapName /Tikka def\n/CMapType 2 def\n1 begincodespacerange\n<0000> <FFFF>\nendcodespacerange\n${maps.join("\n")}\nendcmap\nend\nend`, "latin1")));
    });
    this.pages.forEach((ops, i) => {
      add(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${A4.width} ${A4.height}] /Resources << /Font << /F1 4 0 R /F2 9 0 R >> >> /Contents ${first + i * 2 + 1} 0 R >>`);
      add(...stream(Buffer.from(ops.join("\n"), "latin1")));
    });

    const parts: Buffer[] = [Buffer.from("%PDF-1.4\n%\xE2\xE3\xCF\xD3\n", "latin1")];
    let at = parts[0].length;
    const push = (p: string | Buffer) => {
      const b = typeof p === "string" ? Buffer.from(p, "latin1") : p;
      parts.push(b);
      at += b.length;
    };
    const offsets = objects.map((o, i) => {
      const start = at;
      push(`${i + 1} 0 obj\n`);
      o.forEach(push);
      push("\nendobj\n");
      return start;
    });
    const xref = at;
    push(`xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${offsets.map((o) => `${String(o).padStart(10, "0")} 00000 n \n`).join("")}`);
    push(`trailer\n<< /Size ${objects.length + 1} /Root 1 0 R /Info 3 0 R >>\nstartxref\n${xref}\n%%EOF\n`);
    return Buffer.concat(parts);
  }
}
