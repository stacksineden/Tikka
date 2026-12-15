import { describe, expect, it } from "vitest";
import type { Client, ClientVisit } from "./clients";
import type { LoyaltyReferral, LoyaltyUse } from "./loyalty";
import { groupLine, headline, plusMonthStart, plusValue, timesLine } from "./plus-value";

const GAMBLING = /\b(win|winner|luck|lucky|jackpot|odds|bet|stake|lottery|raffle)\b/i;
const NOW = new Date("2026-12-15T12:00:00+01:00");
const SINCE = new Date("2026-12-03T12:00:00+01:00");

const visit = (at: string, v: Partial<ClientVisit> = {}): ClientVisit => ({ at, kind: "booking", title: "Knotless", paidKobo: 0, owedKobo: 0, status: "came", methods: [], ...v });
const client = (phone: string, history: ClientVisit[]): Client => ({
  key: phone,
  name: "Ada",
  phone,
  visits: history.length,
  spentKobo: 0,
  owedKobo: 0,
  noShows: 0,
  sources: [],
  joined: "online",
  history,
  note: {},
});
const run = (clients: Client[], uses: LoyaltyUse[] = [], referrals: LoyaltyReferral[] = []) => plusValue({ clients, uses, referrals, since: SINCE, now: NOW });

describe("the month of Tikka Plus", () => {
  it("counts back from when Plus ends in 30-day steps", () => {
    expect(plusMonthStart("2027-01-02T12:00:00+01:00", NOW)?.toISOString()).toBe(new Date("2026-12-03T12:00:00+01:00").toISOString());
    // 3 months bought: the current block is the last 30 days before the next step.
    expect(plusMonthStart("2027-02-20T12:00:00+01:00", NOW)?.toISOString()).toBe(new Date("2026-11-22T12:00:00+01:00").toISOString());
    expect(plusMonthStart("2026-12-10T12:00:00+01:00", NOW)).toBeNull();
    expect(plusMonthStart(undefined, NOW)).toBeNull();
  });
});

describe("what Tikka Plus brought in", () => {
  it("counts a used Tikka with what they spent, inside this month only", () => {
    const v = run([
      client("+2348031110001", [visit("2026-12-05T10:00:00+01:00", { kind: "tikka", status: "used", paidKobo: 2_500_000 })]),
      client("+2348031110002", [visit("2026-12-01T10:00:00+01:00", { kind: "tikka", status: "used", paidKobo: 9_900_000 })]),
      client("+2348031110003", [visit("2026-12-06T10:00:00+01:00", { tikka: { reward: "Free lashes", used: true }, paidKobo: 1_800_000 })]),
    ]);
    expect(v.groups).toEqual([{ kind: "drop", people: 2, visits: 2, spentKobo: 4_300_000 }]);
    expect(v.spentKobo).toBe(4_300_000);
  });

  it("never claims ordinary visits, unused Tikkas, missed or future bookings", () => {
    const v = run([
      client("+2348031110001", [
        visit("2026-12-05T10:00:00+01:00", { paidKobo: 3_000_000 }),
        visit("2026-12-06T10:00:00+01:00", { kind: "tikka", status: "claimed" }),
        visit("2026-12-07T10:00:00+01:00", { status: "no_show", tikka: { reward: "x", used: true } }),
        visit("2026-12-20T10:00:00+01:00", { status: "booked", tikka: { reward: "x", used: false } }),
      ]),
    ]);
    expect(v.visits).toBe(0);
    expect(headline(v)).toEqual({ big: "Nothing yet", small: "this month of Tikka Plus" });
  });

  it("counts a friend's first visit after they were sent, once, ahead of their Tikka", () => {
    const friend = "+2348031110009";
    const v = run(
      [
        client(friend, [
          visit("2026-12-08T10:00:00+01:00", { paidKobo: 1_500_000, tikka: { reward: "x", used: true } }),
          visit("2026-12-12T10:00:00+01:00", { paidKobo: 1_000_000 }),
        ]),
      ],
      [],
      [{ id: "r1", referrer: "+2348031110001", friend: "08031110009", friendName: "Bisi", at: "2026-12-07T09:00:00+01:00" }],
    );
    expect(v.groups).toEqual([{ kind: "friend", people: 1, visits: 1, spentKobo: 1_500_000 }]);
  });

  it("counts a loyalty reward used on a visit, and the thank-you for a friend as Bring a friend", () => {
    const ada = "+2348031110001";
    const v = run(
      [client(ada, [visit("2026-12-04T10:00:00+01:00", { paidKobo: 2_000_000 }), visit("2026-12-10T15:00:00+01:00", { paidKobo: 500_000 })])],
      [
        { phone: ada, slot: "full", label: "Free wash", valueKobo: 300_000, at: "2026-12-04T10:30:00+01:00" },
        { phone: ada, slot: "friend", label: "₦2,000 off", valueKobo: 200_000, at: "2026-12-10T15:10:00+01:00" },
        // A reward used before this month started, or a day they didn't come in: not counted.
        { phone: ada, slot: "half", label: "x", valueKobo: 1, at: "2026-11-20T10:00:00+01:00" },
        { phone: ada, slot: "half", label: "x", valueKobo: 1, at: "2026-12-11T10:00:00+01:00" },
      ],
    );
    expect(v.groups).toEqual([
      { kind: "friend", people: 1, visits: 1, spentKobo: 500_000 },
      { kind: "loyalty", people: 1, visits: 1, spentKobo: 2_000_000 },
    ]);
    expect(v.people).toBe(1);
    expect(v.visits).toBe(2);
  });

  it("adds a day's booking and sale together, and skips payments towards a visit", () => {
    const v = run([
      client("+2348031110001", [
        visit("2026-12-05T10:00:00+01:00", { tikka: { reward: "x", used: true }, paidKobo: 2_000_000 }),
        visit("2026-12-05T16:00:00+01:00", { kind: "sale", status: "paid", paidKobo: 500_000 }),
        visit("2026-12-06T16:00:00+01:00", { kind: "sale", status: "paid", paidKobo: 900_000, towards: { bookingId: "b", at: "2026-12-05T10:00:00+01:00", title: "x" } }),
      ]),
    ]);
    expect(v.spentKobo).toBe(2_500_000);
    expect(v.visits).toBe(1);
  });
});

describe("the words", () => {
  it("reads plainly and never uses gambling words", () => {
    const v = run([
      client("+2348031110001", [visit("2026-12-05T10:00:00+01:00", { kind: "tikka", status: "used", paidKobo: 4_000_000 })]),
      client("+2348031110002", [visit("2026-12-06T10:00:00+01:00", { kind: "tikka", status: "used", paidKobo: 2_000_000 })]),
    ]);
    expect(headline(v)).toEqual({ big: "₦60,000", small: "spent by 2 customers Tikka Plus brought in" });
    expect(groupLine(v.groups[0])).toBe("2 customers came in with a Tikka from your drop");
    expect(groupLine({ kind: "friend", people: 1, visits: 1, spentKobo: 0 })).toBe("1 customer came in through Bring a friend");
    expect(groupLine({ kind: "loyalty", people: 3, visits: 3, spentKobo: 0 })).toBe("3 customers came back for their loyalty card reward");
    expect(timesLine(v, 1_000_000)).toBe("That's 6 times what a month of Tikka Plus costs.");
    expect(timesLine(v, 4_000_000)).toBeNull();
    expect(timesLine(v, undefined)).toBeNull();
    for (const s of [headline(v).big, headline(v).small, groupLine(v.groups[0])]) expect(s).not.toMatch(GAMBLING);
  });

  it("counts people when no amounts were recorded", () => {
    const v = run([client("+2348031110001", [visit("2026-12-05T10:00:00+01:00", { kind: "tikka", status: "used" })])]);
    expect(headline(v)).toEqual({ big: "1 customer", small: "Tikka Plus brought in" });
  });
});
