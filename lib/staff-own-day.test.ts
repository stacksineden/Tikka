import { describe, expect, it } from "vitest";
import { personInviteMessage, staffAlertText, timeOffText } from "./staff-alert";
import { offFrom, offLabel, offThen, whoIsFree } from "./staff-calendar";

const now = new Date("2026-12-23T12:00:00Z");
const day = offFrom({ day: "2026-12-26" }, now)!;

describe("days off", () => {
  it("covers one day, several, or part of one, in WAT", () => {
    expect(day).toEqual({ startsAt: "2026-12-25T23:00:00.000Z", endsAt: "2026-12-26T23:00:00.000Z" });
    expect(offLabel(day)).toBe("Sat 26 Dec");
    expect(offLabel(offFrom({ day: "2026-12-26", last: "2026-12-28" }, now)!)).toBe("Sat 26 Dec to Mon 28 Dec");
    expect(offLabel(offFrom({ day: "2026-12-26", fromMin: 840, toMin: 1020 }, now)!)).toBe("Sat 26 Dec, 2:00pm to 5:00pm");
  });
  it("refuses the past, backwards, nonsense and more than 60 days", () => {
    for (const x of [{ day: "2026-12-22" }, { day: "2026-12-26", last: "2026-12-25" }, { day: "2026-12-26", fromMin: 900, toMin: 900 }, { day: "tomorrow" }, { day: "2026-12-26", last: "2027-03-01" }]) expect(offFrom(x, now)).toBeNull();
  });
  it("puts someone who's off last, and only while they're off", () => {
    const people = [{ id: "t", name: "Tola", off: [{ id: "o", ...day }] }, { id: "b", name: "Bisi" }];
    expect(whoIsFree(people, "2026-12-26T10:00:00Z", "2026-12-26T11:00:00Z", []).map((x) => [x.person.name, !!x.off])).toEqual([["Bisi", false], ["Tola", true]]);
    expect(offThen(people[0], "2026-12-27T10:00:00Z", "2026-12-27T11:00:00Z")).toBeNull();
  });
});

describe("the words", () => {
  const a = { businessName: "Glow", firstName: "Ada", service: "Knotless braids", when: "Fri 26 Dec, 2:00pm" };
  it("say what happened", () => {
    expect(staffAlertText("given", a)).toEqual({ title: "New booking for you · Glow", body: "Ada, Knotless braids, Fri 26 Dec, 2:00pm." });
    expect(staffAlertText("moved", a).body).toBe("Ada, Knotless braids is now Fri 26 Dec, 2:00pm.");
    expect(timeOffText({ name: "Tola", businessName: "Glow", ...day, bookings: 2 })).toEqual({ title: "Tola is off Sat 26 Dec · Glow", body: "They have 2 bookings then. Tap to give them to someone else." });
    expect(personInviteMessage("Tola", "Glow", "https://x/invite/1")).toContain("Join here: https://x/invite/1");
  });
});
