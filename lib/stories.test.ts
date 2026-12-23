import { describe, expect, it } from "vitest";
import { storiesToShow, type Story } from "./stories";

const story = (name: string, approved: boolean): Story => ({ quote: "q", name, business: "b", place: "p", slug: "s", approved });

describe("what businesses say", () => {
  it("only shows a quote on the live site once the owner has said yes", () => {
    const list = [story("Yes", true), story("Waiting", false)];
    expect(storiesToShow(list, true).map((s) => s.name)).toEqual(["Yes"]);
    expect(storiesToShow(list, false)).toHaveLength(2);
  });
});
