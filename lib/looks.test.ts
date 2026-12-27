import { expect, it } from "vitest";
import { wantsLook } from "./looks";

it("asks for a picture only where there's a look", () => {
  for (const s of ["Knotless braids", "Gel nails", "Photoshoot glam", "Bridal makeup", "Classic lashes", "Low cut", "Gele"]) expect(wantsLook(s), s).toBe(true);
  for (const s of ["Swedish massage", "Hydra facial", "Full body wax", "Portrait photography", "Studio hire", "Bridal consultation"]) expect(wantsLook(s), s).toBe(false);
});
