import { describe, expect, it } from "vitest";
import { batches } from "./save-files";

const f = (id: string, mb: number) => ({ id, bytes: mb * 1e6 });
const ids = (x: { id: string }[]) => x.map((y) => y.id).join("");

describe("batches", () => {
  it("keeps each lot small enough and leaves the very big ones out", () => {
    const r = batches([f("a", 90), f("b", 300), f("c", 100), f("d", 50)]);
    expect([ids(r.now), ids(r.later), ids(r.big)]).toEqual(["ac", "d", "b"]);
  });
  it("30 at a time at most", () => {
    const r = batches(Array.from({ length: 40 }, () => f("x", 1)));
    expect([r.now.length, r.later.length]).toEqual([30, 10]);
  });
  it("always moves on", () => {
    let left = [f("a", 199), f("b", 199), f("c", 1)];
    let n = 0;
    while (left.length && n++ < 10) left = batches(left).later;
    expect(left).toEqual([]);
  });
});
