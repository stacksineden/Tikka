import { expect, it } from "vitest";
import { picturePdf } from "./pdf";

it("points every object at the right byte", () => {
  const pdf = picturePdf(new Uint8Array([255, 216, 1, 2, 3, 255, 217]), { width: 10, height: 14 }, "₦ report").toString("latin1");
  expect(pdf.startsWith("%PDF-1.4")).toBe(true);
  const xref = Number(pdf.match(/startxref\n(\d+)/)![1]);
  expect(pdf.slice(xref, xref + 4)).toBe("xref");
  const offsets = [...pdf.slice(xref).matchAll(/(\d{10}) 00000 n/g)].map((m) => Number(m[1]));
  expect(offsets).toHaveLength(6);
  offsets.forEach((o, i) => expect(pdf.slice(o, o + 7)).toBe(`${i + 1} 0 obj`));
  expect(pdf).toContain("/Title <FEFF20A6");
});
