import { describe, expect, it } from "vitest";
import { readyTips } from "./aftercare";
import { aboutDraft, ABOUT_MAX, ABOUT_MIN, cleanSetup, dayChoices, daysWords, namesOf, SETUP_ASK, setupJobs, type SetupInput } from "./spark-setup";
import { sparkAnswer } from "./spark";

const now = new Date("2026-12-23T08:00:00Z");
const svc = (name: string, imageUrl?: string) => ({ name, price: 10_000, imageUrl });
const photo = (id: string) => ({ id, url: `/${id}.webp`, thumbUrl: `/${id}-t.webp` });
const input = (over: Partial<SetupInput> = {}, services = [svc("Short Gel X nails"), svc("Long Gel X nails"), svc("Knotless braids"), svc("Bridal makeup")]): SetupInput => ({
  business: { name: "Glow Studio", category: "Beauty & Hair", services, portfolio: ["a", "b", "c", "d", "e", "f"].map(photo), collections: [], about: undefined, area: "Lekki", city: "Lagos" },
  gaps: services.map((s) => ({ name: s.name, days: null })),
  aftercare: services.map((s) => ({ name: s.name, own: null, ready: readyTips(s.name) })),
  backOffer: null,
  marks: [],
  now,
  ...over,
});
const kinds = (i: SetupInput) => setupJobs(i).map((j) => j.kind);

describe("setupJobs", () => {
  it("puts the page first, then what brings customers back", () => {
    const k = kinds(input());
    expect(k.slice(0, 5)).toEqual(["photo", "photo", "photo", "photo", "about"]);
    expect(k.at(-1)).toBe("offer");
  });
  it("asks for photos of work before a photo per service when there are none", () => {
    const i = input();
    i.business.portfolio = [];
    expect(kinds(i)[0]).toBe("photos");
    expect(kinds(i)).not.toContain("photo");
  });
  it("asks once for services that share an answer, and never when bridal customers are due back", () => {
    const rebook = setupJobs(input()).filter((j) => j.kind === "rebook");
    expect(rebook.map((j) => j.services)).toEqual([["Short Gel X nails", "Long Gel X nails"], ["Knotless braids"]]);
    expect(rebook.map((j) => j.days)).toEqual([21, 42]);
  });
  it("skips what's answered, and ends when everything is", () => {
    const services = [svc("Knotless braids", "/x.webp")];
    const i = input({ gaps: [{ name: "Knotless braids", days: 42 }], aftercare: [{ name: "Knotless braids", own: "", ready: readyTips("Knotless braids") }], backOffer: "a free wash" }, services);
    i.business.about = "We do braids in Lekki, neat and on time, every day.";
    expect(setupJobs(i)).toEqual([]);
  });
  it("doesn't bring up more services as the first ones are done", () => {
    const many = Array.from({ length: 30 }, (_, n) => svc(`Service ${n}`, n < 8 ? "/x.webp" : undefined));
    expect(kinds(input({}, many))).not.toContain("photo");
  });
  it("rests a job for 2 weeks after Not now", () => {
    const mark = (at: string) => ({ kind: "setup", ref: "offer", at });
    expect(kinds(input({ marks: [mark("2026-12-20T08:00:00Z")] as SetupInput["marks"] }))).not.toContain("offer");
    expect(kinds(input({ marks: [mark("2026-12-01T08:00:00Z")] as SetupInput["marks"] }))).toContain("offer");
  });
  it("keeps ids unique and short enough for a mark", () => {
    const long = "Very long service name ".repeat(5);
    const ids = setupJobs(input({}, [svc(long), svc("Lashes")])).map((j) => j.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids.every((id) => id.length <= 80)).toBe(true);
  });
});

describe("answers", () => {
  const job = (kind: string) => setupJobs(input()).find((j) => j.kind === kind)!;
  it("checks what was sent", () => {
    expect(cleanSetup(job("offer"), { text: "  a free   wash " })).toEqual({ text: "a free wash" });
    expect(cleanSetup(job("offer"), { text: "x" })).toBeNull();
    expect(cleanSetup(job("rebook"), { days: 0 })).toEqual({ days: 0 });
    expect(cleanSetup(job("rebook"), { days: 1.5 })).toBeNull();
    expect(cleanSetup(job("aftercare"), { text: "• one\n2. two\n\n" })).toEqual({ text: "one\ntwo" });
    expect(cleanSetup(job("photo"), {})).toBeNull();
  });
  it("suggests words that can be saved as they are", () => {
    for (const j of setupJobs(input())) if (j.text !== undefined) expect(cleanSetup(j, { text: j.text })).not.toBeNull();
    const d = aboutDraft(input().business);
    expect(d.length).toBeGreaterThanOrEqual(ABOUT_MIN);
    expect(d.length).toBeLessThanOrEqual(ABOUT_MAX);
    expect(d).not.toMatch(/tikka/i);
  });
  it("says it plainly", () => {
    expect(namesOf(["A", "B", "C", "D"])).toBe("A, B and 2 more");
    expect([14, 90, 18, 0].map(daysWords)).toEqual(["2 weeks", "3 months", "18 days", "Don't remind them"]);
    expect(dayChoices(21)[0]).toBe(21);
  });
});

describe("in Spark", () => {
  const facts = { business: "Glow", owner: "Funmi", link: "usetikka.com/glow", now: now.toISOString(), services: [], bookings: [], owed: [], people: [], money: { monthInKobo: 0, monthSpentKobo: 0, lastMonthInKobo: 0, weekInKobo: 0 } };
  it("answers one job at a time, and says when there's nothing left", () => {
    const setup = setupJobs(input());
    expect(sparkAnswer(SETUP_ASK, { ...facts, setup }).cards).toEqual([{ kind: "setup", job: setup[0] }]);
    expect(sparkAnswer(SETUP_ASK, facts).cards).toEqual([]);
  });
});
