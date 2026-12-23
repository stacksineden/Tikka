import { describe, expect, it } from "vitest";
import type { Client, ClientVisit } from "./clients";
import type { FollowUpMark } from "./follow-up";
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

describe("Follow up", () => {
  const p = "+2348031110001";
  const mark = (o: Partial<FollowUpMark> = {}): FollowUpMark => ({ phone: p, kind: "back", ref: "x", skipped: false, at: "2026-12-04T09:00:00+01:00", ...o });
  const go = (history: ClientVisit[], marks = [mark()], plusFrom?: string) =>
    plusValue({ clients: [client(p, history)], uses: [], referrals: [], marks, plusFrom: plusFrom ? new Date(plusFrom) : undefined, since: SINCE, now: NOW });
  const paid = (at: string, o: Partial<ClientVisit> = {}) => visit(at, { paidKobo: 2_000_000, bookedAt: "2026-12-05T09:00:00+01:00", ...o });

  it("counts the first paid visit after the message, once, and says what brought it", () => {
    const v = go([paid("2026-12-08T10:00:00+01:00"), paid("2026-12-12T10:00:00+01:00")], [mark(), mark({ kind: "aftercare", at: "2026-12-05T08:00:00+01:00" })]);
    expect(v.groups).toEqual([{ kind: "follow_up", people: 1, visits: 1, spentKobo: 2_000_000 }]);
    expect(v.rows).toEqual([{ kind: "follow_up", at: "2026-12-08T10:00:00+01:00", name: "Ada", how: "You messaged them from Follow up on Fri 4 Dec", spentKobo: 2_000_000 }]);
    expect(groupLine(v.groups[0])).toBe("1 customer came in after your Follow up message");
  });
  it("leaves out visits the message didn't bring", () => {
    const day = "2026-12-08T10:00:00+01:00";
    expect(go([paid(day, { bookedAt: "2026-12-03T10:00:00+01:00" })]).visits).toBe(0); // already booked
    expect(go([paid(day, { paidKobo: 0 })]).visits).toBe(0); // nothing recorded
    expect(go([paid(day)], [mark({ skipped: true })]).visits).toBe(0);
    for (const kind of ["review", "card", "started"]) expect(go([paid(day)], [mark({ kind })]).visits).toBe(0);
    expect(go([paid(day)], [mark({ at: "2026-11-07T09:00:00+01:00" })]).visits).toBe(0); // over 30 days
    expect(go([paid(day)], [mark()], "2026-12-05T00:00:00+01:00").visits).toBe(0); // sent before Tikka Plus
    expect(go([paid("2026-12-03T15:00:00+01:00")]).visits).toBe(0); // came before the message
  });
  it("never counts a visit twice, and the rows add up to the total", () => {
    const v = go([paid("2026-12-08T10:00:00+01:00", { tikka: { reward: "Free lashes", used: true } }), paid("2026-12-10T10:00:00+01:00")]);
    expect(v.groups.map((g) => g.kind)).toEqual(["drop"]);
    expect(v.rows[0].how).toBe("Used a Tikka from your drop: Free lashes");
    expect(v.rows.reduce((s, r) => s + r.spentKobo, 0)).toBe(v.spentKobo);
  });
});

describe("Prepaid packages", () => {
  it("counts the payment on its day, once, next to a visit the same day", () => {
    const bought = visit("2026-12-05T10:00:00+01:00", { kind: "sale", status: "paid", title: "5 visits: Gel nails", paidKobo: 6_300_000, saleId: "s1", pkg: "bought", towards: { bookingId: "", at: "2026-12-05T10:00:00+01:00", title: "their package" } });
    const v = run([client("+2348031110001", [bought, visit("2026-12-05T12:00:00+01:00", { kind: "tikka", status: "used", paidKobo: 1_000_000 })])]);
    expect(v.groups.map((g) => [g.kind, g.spentKobo])).toEqual([["drop", 1_000_000], ["package", 6_300_000]]);
    expect(v.people).toBe(1);
    expect(v.rows.find((r) => r.kind === "package")?.how).toBe("Bought a package: 5 visits: Gel nails");
    expect(groupLine(v.groups[1])).toBe("1 customer paid upfront for a package");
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
