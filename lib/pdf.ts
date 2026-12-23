// A one-page A4 PDF holding one picture (JPEG), written by hand: Tikka has no PDF library and needs
// nothing more. Pure, tested in lib/pdf.test.ts.

/** A4 in points. */
const W = 595.28;
const H = 841.89;

const hex = (s: string) => "FEFF" + [...s].flatMap((c) => c.split("").map((u) => u.charCodeAt(0).toString(16).padStart(4, "0"))).join("").toUpperCase();

export function picturePdf(jpeg: Uint8Array, px: { width: number; height: number }, title: string): Buffer {
  const draw = `q ${W} 0 0 ${H} 0 0 cm /Im0 Do Q`;
  const objects: (string | Buffer)[][] = [
    ["<< /Type /Catalog /Pages 2 0 R /Lang (en-NG) /ViewerPreferences << /DisplayDocTitle true >> >>"],
    ["<< /Type /Pages /Kids [3 0 R] /Count 1 >>"],
    [`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${W} ${H}] /Resources << /XObject << /Im0 4 0 R >> >> /Contents 5 0 R >>`],
    [
      `<< /Type /XObject /Subtype /Image /Width ${px.width} /Height ${px.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpeg.length} >>\nstream\n`,
      Buffer.from(jpeg),
      "\nendstream",
    ],
    [`<< /Length ${draw.length} >>\nstream\n${draw}\nendstream`],
    [`<< /Title <${hex(title)}> /Producer (Tikka) >>`],
  ];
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
  push(`trailer\n<< /Size ${objects.length + 1} /Root 1 0 R /Info 6 0 R >>\nstartxref\n${xref}\n%%EOF\n`);
  return Buffer.concat(parts);
}
