import { describe, expect, it } from "vitest";
import { answerAlertText, askMessage, bookedMessage, circleMessage, circleUrl, joinedAlertText, namesOf, teamJobs, teamLine, teamOwed, teamReady, teamStep, type TeamRow } from "./circle";
import { quoteProblem, type Quote, type QuoteInput } from "./quotes";

const now = new Date("2027-01-10T09:00:00Z");
const row = (o: Partial<TeamRow> = {}): TeamRow => ({ id: "r1", memberId: "m1", name: "Ada", does: "Gele", phone: "+2348030000000", kobo: 8_000_000, token: "t1", onTikka: false, ...o });
const quote = (o: Partial<Quote> = {}): Quote => ({
  id: "q1", token: "tok", firstName: "Bisi", title: "Wedding makeup", startsAt: "2027-02-13T06:00:00Z", wholeDay: true, minutes: 60, lines: [{ label: "Bridal makeup", kobo: 22_000_000 }],
  totalKobo: 50_000_000, depositKobo: 25_000_000, parts: [], validUntil: "2027-01-17T09:00:00Z", createdAt: "2027-01-09T09:00:00Z", status: "waiting", ...o,
});

describe("each person's next step", () => {
  const q = quote();
  const booked = quote({ status: "booked", job: { startsAt: q.startsAt, endsAt: q.startsAt, priceKobo: 50_000_000, paidKobo: 25_000_000 } });
  it("goes ask, wait, tell, pay, paid", () => {
    expect(teamStep(row(), q, now)).toBe("ask");
    expect(teamStep(row({ askedAt: "x" }), q, now)).toBe("waiting");
    expect(teamStep(row({ answer: "in" }), q, now)).toBe("in");
    expect(teamStep(row({ answer: "in" }), booked, now)).toBe("tell");
    expect(teamStep(row({ answer: "in", toldAt: "x" }), booked, now)).toBe("in");
    expect(teamStep(row({ answer: "in" }), booked, new Date("2027-02-14T09:00:00Z"))).toBe("pay");
    expect(teamStep(row({ answer: "in", paidAt: "x" }), booked, now)).toBe("paid");
    expect(teamStep(row({ answer: "out" }), booked, now)).toBe("replace");
  });
  it("uses the booking's day once it moved", () => {
    const moved = quote({ status: "booked", job: { startsAt: "2027-01-09T06:00:00Z", endsAt: "2027-01-09T09:00:00Z", priceKobo: 1, paidKobo: 1 } });
    expect(teamStep(row({ answer: "in" }), moved, now)).toBe("pay");
  });
});

describe("the team in one line", () => {
  const line = (...team: TeamRow[]) => teamLine(quote({ team }));
  it("says the thing that matters", () => {
    expect(line(row(), row({ id: "2" }))).toBe("Not asked yet");
    expect(line(row({ answer: "in" }), row({ id: "2", askedAt: "x" }))).toBe("1 of 2 said yes");
    expect(line(row({ answer: "in" }), row({ id: "2", answer: "in" }))).toBe("Everyone is in");
    expect(line(row({ answer: "in" }), row({ id: "2", name: "Dayo", answer: "out" }))).toBe("Dayo can't make it");
    expect(teamReady([])).toBe(false);
    expect(namesOf([{ name: "Ada O" }, { name: "Dayo" }, { name: "Femi" }])).toBe("Ada, Dayo and Femi");
  });
});

describe("what isn't the owner's to keep", () => {
  const job = (paidKobo: number) => ({ startsAt: "2027-02-13T06:00:00Z", endsAt: "2027-02-13T09:00:00Z", priceKobo: 50_000_000, paidKobo });
  const team = [row({ answer: "in" }), row({ id: "2", answer: "in", kobo: 20_000_000 })];
  it("never counts more than has come in, and only booked jobs", () => {
    expect(teamOwed([quote({ team })]).kobo).toBe(0);
    expect(teamOwed([quote({ team, status: "booked", job: job(25_000_000) })])).toEqual({ kobo: 25_000_000, people: 2, quoteId: "q1" });
    expect(teamOwed([quote({ team, status: "booked", job: job(50_000_000) })]).kobo).toBe(28_000_000);
  });
  it("goes down as they're paid", () => {
    const some = [row({ answer: "in", paidAt: "x" }), team[1]];
    expect(teamOwed([quote({ team: some, status: "booked", job: job(25_000_000) })]).kobo).toBe(17_000_000);
    expect(teamOwed([quote({ team: some.map((t) => ({ ...t, paidAt: "x" })), status: "booked", job: job(50_000_000) })]).kobo).toBe(0);
  });
});

describe("Things to do", () => {
  it("asks for one thing per job, the most pressing", () => {
    const out = teamJobs([quote({ team: [row({ answer: "out" }), row({ id: "2", askedAt: "2027-01-01T09:00:00Z" })] })], now);
    expect(out).toHaveLength(1);
    expect(out[0].title).toBe("Ada can't make it");
    expect(out[0].href).toBe("/app/quotes/q1/team");
  });
  it("waits a day before saying nobody answered", () => {
    expect(teamJobs([quote({ team: [row({ askedAt: "2027-01-10T08:00:00Z" })] })], now)).toEqual([]);
    expect(teamJobs([quote({ team: [row({ askedAt: "2027-01-09T08:00:00Z" })] })], now)[0].title).toBe("Ada hasn't answered");
  });
  it("asks to pay once the day has passed, and never for a cancelled quote", () => {
    const day = { startsAt: "2027-01-09T06:00:00Z", endsAt: "2027-01-09T09:00:00Z", priceKobo: 50_000_000, paidKobo: 50_000_000 };
    expect(teamJobs([quote({ status: "booked", job: day, team: [row({ answer: "in" })] })], now)[0].title).toBe("Pay your circle ₦80,000");
    expect(teamJobs([quote({ status: "cancelled", team: [row({ answer: "out" })] })], now)).toEqual([]);
  });
});

describe("words", () => {
  it("never names the customer or an amount to the team", () => {
    for (const m of [askMessage("Kemi Glam", row(), "2027-02-13T06:00:00Z", "u"), bookedMessage("Kemi Glam", row(), "2027-02-13T06:00:00Z", "u")]) {
      expect(m).not.toContain("Bisi");
      expect(m).not.toContain("₦");
      expect(m).toContain("Sat 13 Feb");
    }
    expect(answerAlertText({ businessName: "Kemi Glam", name: "Dayo A", does: "Photos", answer: "out", startsAt: "2027-02-13T06:00:00Z" }).title).toBe("Dayo can't make it · Kemi Glam");
  });
});

describe("a quote with a team", () => {
  const base: QuoteInput = {
    firstName: "Bisi", phone: "+2348030000009", title: "Wedding makeup", startsAt: "2027-02-13T06:00:00Z", wholeDay: true, minutes: 60,
    lines: [{ label: "Bridal makeup", kobo: 22_000_000 }], depositKobo: 25_000_000, parts: [], days: 7, team: [{ memberId: "a", kobo: 8_000_000 }],
  };
  it("counts the team in the total, once each, with an amount", () => {
    expect(quoteProblem({ ...base, team: [] }, now)).toBe("bad_deposit");
    expect(quoteProblem(base, now)).toBeNull();
    expect(quoteProblem({ ...base, team: [{ memberId: "a", kobo: 0 }] }, now)).toBe("bad_team");
    expect(quoteProblem({ ...base, team: [...base.team!, ...base.team!] }, now)).toBe("bad_team");
  });
});

describe("the circle's own link", () => {
  it("reads as the owner, says why, and ends with the link", () => {
    const url = circleUrl("https://usetikka.com", "abc123");
    expect(url).toBe("https://usetikka.com/circle/abc123");
    expect(circleMessage("Kemi Glam", url)).toMatch(/^Hi! It's Kemi Glam\. .* https:\/\/usetikka\.com\/circle\/abc123$/);
  });
  it("tells the owner who joined, by first name", () => {
    expect(joinedAlertText({ businessName: "Kemi Glam", name: "Ada Obi", does: "Gele" })).toEqual({ title: "Ada joined your circle · Kemi Glam", body: "Gele. You can bring them on your next job." });
  });
});
