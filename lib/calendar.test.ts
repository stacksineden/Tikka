import { describe, expect, it } from "vitest";
import { dropOpensIcs, icsFileName } from "./calendar";

describe("dropOpensIcs", () => {
  const ics = dropOpensIcs({
    id: "abc",
    business: "Maril kay",
    drop: "Xmas special offer, 🎄",
    startsAt: "2026-12-15T08:00:00.000Z",
    url: "https://usetikka.com/d/marilkay/xmas-special-drop",
    now: new Date("2026-12-14T20:00:00.000Z"),
  });

  it("starts at the opening time, in UTC, for 30 minutes", () => {
    expect(ics).toContain("DTSTART:20261215T080000Z");
    expect(ics).toContain("DTEND:20261215T083000Z");
    expect(ics).toContain("DTSTAMP:20261214T200000Z");
  });

  it("escapes commas and names the business and the offer", () => {
    expect(ics).toContain("SUMMARY:Maril kay: Xmas special offer\\, 🎄 opens");
  });

  it("uses CRLF and folds long lines", () => {
    expect(ics.startsWith("BEGIN:VCALENDAR\r\n")).toBe(true);
    for (const line of ics.split("\r\n")) expect(new TextEncoder().encode(line).length).toBeLessThanOrEqual(75);
    expect(ics.replace(/\r\n /g, "")).toContain("DESCRIPTION:Get yours here: https://usetikka.com/d/marilkay/xmas-special-drop");
  });

  it("reminds at the opening time", () => {
    expect(ics).toContain("TRIGGER:PT0M");
  });
});

describe("icsFileName", () => {
  it("keeps only safe characters", () => {
    expect(icsFileName("xmas-special-drop")).toBe("xmas-special-drop.ics");
    expect(icsFileName("../x")).toBe("x.ics");
    expect(icsFileName("")).toBe("drop.ics");
  });
});
