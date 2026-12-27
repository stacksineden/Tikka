import { describe, expect, it } from "vitest";
import { daysToBirthday, type Client } from "./clients";
import type { FollowUp } from "./follow-up";
import { sparkPeople } from "./spark-people";

// Saturday 9 January 2027, 9am WAT.
const now = new Date("2027-01-09T08:00:00Z");
const ago = (days: number) => new Date(now.getTime() - days * 86_400_000).toISOString();
const client = (name: string, phone: string, over: Partial<Client> = {}): Client => ({ key: phone, name, phone, visits: 0, spentKobo: 0, owedKobo: 0, noShows: 0, sources: [], joined: "online", history: [], note: {}, ...over });
const follow = (name: string, phone: string, kind: FollowUp["kind"], why: string, words = "Because."): FollowUp => ({ name, phone, clientKey: phone, kind, ref: "r", why, message: "", also: [], ask: { words } });
const run = (over: Partial<Parameters<typeof sparkPeople>[0]>) => sparkPeople({ followUps: [], clients: [], upcoming: new Set(), currentDrop: null, now, ...over });

describe("days to a birthday", () => {
  it("counts to the next one, over the new year too", () => {
    expect(daysToBirthday("01-09", "2027-01-09")).toBe(0);
    expect(daysToBirthday("01-15", "2027-01-09")).toBe(6);
    expect(daysToBirthday("01-08", "2027-01-09")).toBe(364);
    expect(daysToBirthday("01-03", "2026-12-28")).toBe(6);
  });
  it("keeps 29 February on the 28th in other years", () => {
    expect(daysToBirthday("02-29", "2027-02-27")).toBe(1);
    expect(daysToBirthday("02-29", "2028-02-27")).toBe(2);
  });
});

describe("who Spark asks", () => {
  it("asks someone whose birthday is within 2 weeks, and says so", () => {
    const [p] = run({ clients: [client("Chioma", "1", { visits: 3, lastVisit: ago(30), note: { birthday: "01-15" } })] });
    expect(p.why).toBe("Birthday Fri 15 Jan · 3 visits");
    expect(p.ask?.words).toBe("Your birthday is coming up 🎉 Come and treat yourself.");
    expect(run({ clients: [client("Ada", "1", { note: { birthday: "01-24" } })] })).toEqual([]);
    expect(run({ clients: [client("Ada", "1", { note: { birthday: "01-08" } })] })).toEqual([]);
  });
  it("leaves out anyone booked, owing, or who only just came in", () => {
    const note = { birthday: "01-15" };
    expect(run({ clients: [client("A", "1", { note, next: { at: ago(-40), service: "x" } }), client("B", "2", { note, owedKobo: 5 }), client("C", "3", { note, visits: 1, lastVisit: ago(2) }), client("D", "4", { note })], upcoming: new Set(["4"]) })).toEqual([]);
  });
  it("puts a birthday together with another reason, once, and ahead of the same reason alone", () => {
    const people = run({ followUps: [follow("Teni", "1", "due", "Classic lashes · 4 weeks ago"), follow("Kemi", "2", "due", "Classic lashes · 4 weeks ago", "It's been 4 weeks.")], clients: [client("Kemi", "2", { note: { birthday: "01-09" } }), client("Teni", "1")] });
    expect(people).toHaveLength(2);
    const kemi = people.find((p) => p.name === "Kemi")!;
    expect(kemi.why).toBe("Due back · Classic lashes · 4 weeks ago · Birthday today");
    expect(kemi.ask?.words).toBe("Happy birthday 🎉 It's been 4 weeks.");
    expect(kemi.rank).toBeLessThan(people.find((p) => p.name === "Teni")!.rank);
  });
  it("never asks someone back because of aftercare tips, a review or a card to send", () => {
    expect(run({ followUps: [follow("A", "1", "aftercare", "x"), follow("B", "2", "review", "x"), follow("C", "3", "card", "x")] })).toEqual([]);
  });
  it("still finds unused Tikkas from the current offer and regulars gone quiet", () => {
    const people = run({ currentDrop: "d1", clients: [client("Ngozi", "1", { openTikka: { claimId: "c", reward: "Free edge tidy", expiresAt: "2027-01-16T12:00:00Z", extended: false, booked: false, dropId: "d1" } }), client("Ruth", "2", { visits: 4, lastVisit: ago(63) }), client("New", "3", { visits: 1, lastVisit: ago(63) })] });
    expect(people.map((p) => p.why)).toEqual(["Hasn't used their Tikka · Free edge tidy", "4 visits · last one 9 weeks ago"]);
    expect(people[0].ask).toEqual({ words: "You still have a free edge tidy with us.", until: "2027-01-16" });
  });
});
