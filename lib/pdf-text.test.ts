import { inflateSync } from "node:zlib";
import { expect, it } from "vitest";
import { readFont, TextPdf } from "./pdf-text";

/** A tiny TrueType file: A to C are glyphs 1 to 3 (500, 600 and 700 wide), nothing else. */
function font() {
  const u16 = (...n: number[]) => Buffer.concat(n.map((v) => { const b = Buffer.alloc(2); b.writeUInt16BE(v & 0xffff); return b; }));
  const head = Buffer.alloc(54);
  head.writeUInt16BE(1000, 18);
  const hhea = Buffer.alloc(36);
  hhea.writeInt16BE(900, 4);
  hhea.writeInt16BE(-200, 6);
  hhea.writeUInt16BE(4, 34);
  const sub = u16(4, 32, 0, 4, 4, 1, 0, 67, 0xffff, 0, 65, 0xffff, 1 - 65, 1, 0, 0);
  const tables: [string, Buffer][] = [
    ["cmap", Buffer.concat([u16(0, 1, 3, 1, 0, 12), sub])],
    ["head", head],
    ["hhea", hhea],
    ["hmtx", u16(400, 0, 500, 0, 600, 0, 700, 0)],
    ["maxp", u16(1, 0, 4)],
  ];
  let at = 12 + tables.length * 16;
  const dir = tables.map(([t, b]) => {
    const d = Buffer.alloc(16);
    d.write(t, 0, "latin1");
    d.writeUInt32BE(at, 8);
    d.writeUInt32BE(b.length, 12);
    at += b.length;
    return d;
  });
  return readFont(Buffer.concat([u16(0, 1, tables.length, 0, 0, 0), ...dir, ...tables.map((t) => t[1])]));
}
const make = () => new TextPdf({ regular: font(), bold: font() });

it("measures, shortens and wraps", () => {
  const d = make();
  expect(d.measure("ABC", 10)).toBeCloseTo(18);
  expect(d.fit("ABC", 18, 10)).toBe("ABC");
  expect(d.fit("ABC", 12, 10)).toBe("AB…");
  expect(d.wrap("AB AB C", 12, 10)).toEqual(["AB", "AB", "C"]);
});

it("leaves out characters the font can't draw", () => {
  expect(make().measure("A🎄", 10)).toBeCloseTo(5);
});

it("writes a file whose objects and pages are where it says", () => {
  const d = make();
  d.addPage();
  d.text("AB", 40, 40, { size: 10, color: "#000000" });
  d.addPage();
  d.text("C", 40, 40, { size: 10, color: "#000000", bold: true, align: "right" });
  d.text("A", 40, 60, { size: 10, color: "#000000" }, 0);
  const pdf = d.save("₦ report");
  const t = pdf.toString("latin1");
  const xref = Number(t.match(/startxref\n(\d+)/)![1]);
  const offsets = [...t.slice(xref).matchAll(/(\d{10}) 00000 n/g)].map((m) => Number(m[1]));
  expect(offsets).toHaveLength(17);
  offsets.forEach((o, i) => expect(t.slice(o, o + 9).startsWith(`${i + 1} 0 obj`)).toBe(true));
  expect(t).toContain("/Kids [14 0 R 16 0 R] /Count 2");
  const at = t.indexOf("stream\n", offsets[14]) + 7;
  const len = Number(t.slice(offsets[14]).match(/\/Length (\d+)/)![1]);
  expect(inflateSync(pdf.subarray(at, at + len)).toString()).toContain("<00010002> Tj");
});
