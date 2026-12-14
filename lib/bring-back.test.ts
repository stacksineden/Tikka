import { describe, expect, it } from "vitest";
import { birthdaysThisMonth, claimedNeverCame, notBackSince, type Client } from "./clients";
import { bringBackMessage } from "./bring-back";

const now = new Date("2026-12-05T10:00:00Z");
const c = (p: Partial<Client> & { key: string }): Client => ({ name: p.key, phone: "+2348030000000", visits: 0, spentKobo: 0, owedKobo: 0, noShows: 0, sources: [], joined: "walk_in", history: [], note: {}, ...p });

describe("Bring them back", () => {
  it("lists people who haven't been back in 60 days, most visits first, never booked or numberless ones", () => {
    const list = notBackSince(
      [
        c({ key: "recent", visits: 3, lastVisit: "2026-11-20T10:00:00Z" }),
        c({ key: "away1", visits: 1, lastVisit: "2026-09-01T10:00:00Z" }),
        c({ key: "away5", visits: 5, lastVisit: "2026-08-01T10:00:00Z" }),
        c({ key: "booked", visits: 4, lastVisit: "2026-08-01T10:00:00Z", next: { at: "2026-12-10T10:00:00Z", service: "Braids" } }),
        c({ key: "nophone", phone: undefined, visits: 4, lastVisit: "2026-08-01T10:00:00Z" }),
        c({ key: "never" }),
      ],
      60,
      now,
    );
    expect(list.map((x) => x.key)).toEqual(["away5", "away1"]);
  });

  it("lists this month's birthdays in date order, past ones last", () => {
    const list = birthdaysThisMonth(
      [c({ key: "d20", note: { birthday: "12-20" } }), c({ key: "d01", note: { birthday: "12-01" } }), c({ key: "d06", note: { birthday: "12-06" } }), c({ key: "nov", note: { birthday: "11-30" } })],
      now,
    );
    expect(list.map((x) => x.key)).toEqual(["d06", "d20", "d01"]);
  });

  it("lists people who claimed but never came", () => {
    const tikka = (at: string, status: string) => ({ at, kind: "tikka" as const, title: "Tikka: 10% off", paidKobo: 0, owedKobo: 0, status: status as never, methods: [] });
    const list = claimedNeverCame([
      c({ key: "old", history: [tikka("2026-11-01T10:00:00Z", "claimed")] }),
      c({ key: "new", history: [tikka("2026-12-01T10:00:00Z", "claimed")] }),
      c({ key: "came", visits: 1, history: [tikka("2026-12-01T10:00:00Z", "used")] }),
      c({ key: "booked", next: { at: "2026-12-10T10:00:00Z", service: "x" }, history: [tikka("2026-12-01T10:00:00Z", "claimed")] }),
    ]);
    expect(list.map((x) => x.key)).toEqual(["new", "old"]);
  });

  it("writes a short message with their first name and the business", () => {
    expect(bringBackMessage("away", { name: "Ada Obi" }, "Glow Studio")).toBe("Hi Ada, it's Glow Studio. It's been a while, how are you? We'd love to see you again. Shall I book you in?");
    expect(bringBackMessage("birthday", { name: "Ada" }, "Glow", "https://usetikka.com/glow")).toContain("Or pick a time here: https://usetikka.com/glow");
    expect(bringBackMessage("never", { name: "Ada" }, "Glow")).not.toMatch(/\b(win|luck|prize)/i);
  });
});
