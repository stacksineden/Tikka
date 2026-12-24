import { describe, expect, it } from "vitest";
import { greetingAt, SEASON_SCRIPT } from "./promo";

/** Runs the page's own script as a browser would at that moment. */
function mark(at: string): Record<string, string> {
  const dataset: Record<string, string> = {};
  new Function("Date", "document", SEASON_SCRIPT)({ now: () => new Date(at).getTime() }, { documentElement: { dataset } });
  return dataset;
}

describe("the season's greeting on business pages", () => {
  it.each([
    ["2026-12-09T23:59:00+01:00", null, undefined],
    ["2026-12-24T12:00:00+01:00", "christmas", "christmas"],
    ["2026-12-31T23:59:59+01:00", "christmas", "christmas"],
    ["2027-01-01T00:00:00+01:00", "newyear", "christmas"],
    ["2027-01-05T12:00:00+01:00", "newyear", undefined],
    ["2027-01-07T23:59:59+01:00", "newyear", undefined],
    ["2027-01-08T00:00:00+01:00", null, undefined],
  ])("%s", (at, greet, season) => {
    expect(greetingAt(new Date(at))).toBe(greet);
    expect(mark(at)).toEqual({ ...(greet && { greet }), ...(season && { season }) });
  });
});
