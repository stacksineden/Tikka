import { describe, expect, it } from "vitest";
import { aftercareMessage, readyTips, splitTips, tipsFor } from "./aftercare";
import type { Client, ClientVisit } from "./clients";
import { followUps, type FollowUpInput } from "./follow-up";

const NOW = new Date("2026-12-22T08:00:00+01:00");
const daysAgo = (n: number) => new Date(NOW.getTime() - n * 86_400_000).toISOString();

function client(name: string, phone: string, history: Partial<ClientVisit>[], extra: Partial<Client> = {}): Client {
  const h = history.map((x) => ({ kind: "booking", title: "Knotless braids", paidKobo: 0, owedKobo: 0, status: "paid", methods: [], at: daysAgo(1), ...x }) as ClientVisit);
  return { key: phone, name, phone, visits: h.length, spentKobo: 0, owedKobo: 0, noShows: 0, lastVisit: h[0]?.at, sources: [], joined: "walk_in", history: h, note: {}, ...extra } as Client;
}
const base = (clients: Client[], more: Partial<FollowUpInput> = {}): FollowUpInput => ({
  clients,
  marks: [],
  nextVisits: [],
  loyalty: null,
  rebook: {},
  category: "Beauty",
  businessName: "Glow Studio",
  link: "https://usetikka.com/glow",
  currentDrop: null,
  aftercare: { own: {} },
  now: NOW,
  ...more,
});

describe("aftercare tips", () => {
  it("are ready-made by what the service sounds like, none where tips don't fit", () => {
    expect(readyTips("Knotless braids")[0]).toMatch(/satin scarf/);
    expect(readyTips("Classic lash extensions")[0]).toMatch(/dry for the first 24 hours/);
    expect(readyTips("Bridal makeup")[0]).toMatch(/cleansing balm/);
    expect(readyTips("Gel manicure")[0]).toMatch(/fingertips/);
    expect(readyTips("Gele tying")).toEqual([]);
    expect(readyTips("Studio photoshoot")).toEqual([]);
  });

  it("the owner's own win, one per line; empty turns them off", () => {
    expect(splitTips("- Sleep with a scarf\n2) Oil your scalp\n\n• No swimming")).toEqual(["Sleep with a scarf", "Oil your scalp", "No swimming"]);
    expect(tipsFor("Knotless Braids", { "knotless braids": "Mine" })).toEqual(["Mine"]);
    expect(tipsFor("Knotless braids", { "knotless braids": "" })).toEqual([]);
    expect(tipsFor("Gele", { gele: "Keep it flat" })).toEqual(["Keep it flat"]);
  });

  it("read as the owner talking, with when they're due and the link", () => {
    const m = aftercareMessage({ name: "Ada Obi", business: "Glow Studio", service: "Knotless braids", tips: ["One", "Two"], when: "yesterday", due: "Tue 2 Feb", link: "https://usetikka.com/glow" });
    expect(m).toBe("Hi Ada! It's Glow Studio. Thank you for coming in yesterday 😊 A few tips for your knotless braids:\n• One\n• Two\n\nYou'll be due for the next one around Tue 2 Feb. Shall I book you in for then? Or pick a time here: https://usetikka.com/glow");
    expect(aftercareMessage({ name: "Efe", business: "Glow", service: "Bridal makeup", tips: ["One"], when: "yesterday", due: null, link: "x" })).toMatch(/Hope you loved it!/);
  });
});

describe("aftercare in Who to message", () => {
  it("the morning after a visit, with tips and the next one 6 weeks on", () => {
    const [row] = followUps(base([client("Ada Obi", "+2348030000001", [{ at: daysAgo(1) }])]));
    expect(row.kind).toBe("aftercare");
    expect(row.why).toBe("Knotless braids · yesterday");
    expect(row.message).toMatch(/satin scarf/);
    expect(row.message).toMatch(/around (Mon|Tue|Wed|Thu|Fri|Sat|Sun) 1 Feb/);
  });

  it("still the day after, then never", () => {
    expect(followUps(base([client("Ada", "+2348030000001", [{ at: daysAgo(2) }])]))[0]?.message).toMatch(/the other day/);
    expect(followUps(base([client("Ada", "+2348030000001", [{ at: daysAgo(3) }])])).filter((r) => r.kind === "aftercare")).toEqual([]);
    expect(followUps(base([client("Ada", "+2348030000001", [{ at: daysAgo(0.1) }])])).filter((r) => r.kind === "aftercare")).toEqual([]);
  });

  it("only with Tikka Plus, once, and not for past visits or services without tips", () => {
    const ada = client("Ada", "+2348030000001", [{ at: daysAgo(1) }]);
    expect(followUps(base([ada], { aftercare: null })).filter((r) => r.kind === "aftercare")).toEqual([]);
    const day = new Date(daysAgo(1)).toLocaleDateString("en-CA", { timeZone: "Africa/Lagos" });
    expect(followUps(base([ada], { marks: [{ phone: "+2348030000001", kind: "aftercare", ref: day, skipped: false, at: NOW.toISOString() }] })).filter((r) => r.kind === "aftercare")).toEqual([]);
    expect(followUps(base([client("Ada", "+2348030000001", [{ kind: "past", at: daysAgo(1) }])])).filter((r) => r.kind === "aftercare")).toEqual([]);
    expect(followUps(base([client("Ada", "+2348030000001", [{ title: "Gele", at: daysAgo(1) }])])).filter((r) => r.kind === "aftercare")).toEqual([]);
  });

  it("no rebook line when something is booked already, or for bridal", () => {
    const booked = client("Ada", "+2348030000001", [{ at: daysAgo(1) }], { next: { at: daysAgo(-20), service: "Knotless braids" } } as Partial<Client>);
    expect(followUps(base([booked]))[0].message).toMatch(/Hope you loved it/);
    expect(followUps(base([client("Efe", "+2348030000002", [{ title: "Bridal makeup", at: daysAgo(1) }])]))[0].message).toMatch(/Hope you loved it/);
  });
});
