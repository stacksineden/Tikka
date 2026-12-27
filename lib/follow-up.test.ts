import { describe, expect, it } from "vitest";
import type { Client, ClientVisit } from "./clients";
import { cameBack, currentDropId, defaultBackOffer, dueGapDays, followUpNudgeText, followUps, markOf, offerWords, plainWhy, type FollowUpInput } from "./follow-up";

const NOW = new Date("2026-12-13T15:00:00+01:00");
const daysAgo = (n: number) => new Date(NOW.getTime() - n * 86_400_000).toISOString();

function client(name: string, phone: string, history: Partial<ClientVisit>[], extra: Partial<Client> = {}): Client {
  // A Tikka comes from the current drop ("d2") unless the test says otherwise.
  const h = history.map((x) => ({ kind: "sale", title: "Soft glam", paidKobo: 0, owedKobo: 0, status: "paid", methods: [], at: daysAgo(1), ...(x.kind === "tikka" ? { dropId: "d2" } : {}), ...x }) as ClientVisit).sort((a, b) => b.at.localeCompare(a.at));
  const came = h.filter((x) => ["came", "paid", "used"].includes(x.status));
  return { key: phone, name, phone, visits: came.length, spentKobo: 0, owedKobo: 0, noShows: 0, lastVisit: came[0]?.at, sources: [], joined: "walk_in", history: h, note: {}, ...extra } as Client;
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
  currentDrop: "d2",
  now: NOW,
  ...more,
});

describe("offerWords", () => {
  it("reads like something the client has", () => {
    expect(offerWords("₦5,000 off any makeup")).toBe("₦5,000 off any makeup");
    expect(offerWords("Free photoshoot with your makeup")).toBe("a free photoshoot with your makeup");
    expect(offerWords("Free lashes with your next makeup")).toBe("free lashes with your next makeup");
    expect(offerWords("Free alterations")).toBe("free alterations");
    expect(offerWords("Free head massage")).toBe("a free head massage");
  });
});

describe("followUps", () => {
  it("follows up only the current offer's claimers, never a whole list from earlier offers", () => {
    const now = client("Ada", "+2348030000001", [{ kind: "tikka", title: "Tikka: Free lashes", status: "claimed", claimId: "c1", at: daysAgo(3), expiresAt: daysAgo(-10) }]);
    const before = client("Bola", "+2348030000002", [{ kind: "tikka", title: "Tikka: Free lashes", status: "claimed", claimId: "c2", dropId: "d1", at: daysAgo(4), expiresAt: daysAgo(-10) }]);
    const today = client("Chi", "+2348030000003", [{ kind: "tikka", title: "Tikka: Free lashes", status: "claimed", claimId: "c3", dropId: "d1", at: daysAgo(0.1), expiresAt: daysAgo(-14) }]);
    const tomorrow = client("Dupe", "+2348030000004", [{ kind: "tikka", title: "Tikka: Free lashes", status: "claimed", claimId: "c4", dropId: "d1", at: daysAgo(6), expiresAt: "2026-12-14T20:00:00+01:00" }]);
    expect(followUps(base([now, before, today, tomorrow])).map((r) => [r.name, r.kind])).toEqual([["Ada", "unused"]]);
    // No drop yet: nobody is chased for a Tikka.
    expect(followUps(base([now], { currentDrop: null }))).toEqual([]);
  });

  it("knows the current offer: the live one, else the one that started last", () => {
    const d = (id: string, status: string, startsAt: string) => ({ id, status, startsAt });
    expect(currentDropId([d("a", "ended", "2026-11-01"), d("b", "live", "2026-12-01"), d("c", "scheduled", "2026-12-20")])).toBe("b");
    expect(currentDropId([d("a", "ended", "2026-11-01"), d("b", "sold_out", "2026-12-01"), d("c", "draft", "2026-12-20")])).toBe("b");
    expect(currentDropId([d("c", "scheduled", "2026-12-20")])).toBeNull();
    expect(currentDropId([])).toBeNull();
  });

  it("lists someone who claimed on an earlier day and hasn't come in, until it runs out", () => {
    const tola = client("Tola Ade", "+2348030000009", [{ kind: "tikka", title: "Tikka: ₦5,000 off any makeup", status: "claimed", claimId: "c7", at: daysAgo(4), expiresAt: daysAgo(-3) }]);
    const [row] = followUps(base([tola]));
    expect(row).toMatchObject({ kind: "unused", ref: "later:c7", name: "Tola Ade" });
    expect(row.message).toContain("you still have ₦5,000 off any makeup");
    expect(row.message).not.toMatch(/reward|claim|tikka:/i);
    // Recorded as a "claimed" mark with its own ref, so the database needs no new kind.
    expect(markOf("unused", "later:c7")).toEqual({ kind: "claimed", ref: "later:c7" });
    expect(markOf("unused", "c7")).toEqual({ kind: "claimed", ref: "later:c7" });
    expect(markOf("due", "2026-12-01")).toEqual({ kind: "due", ref: "2026-12-01" });
    expect(followUps(base([tola], { marks: [{ phone: tola.phone!, kind: "claimed", ref: "later:c7", skipped: false, at: NOW.toISOString() }] }))).toEqual([]);
    // Ran out, or used: gone.
    const gone = client("Gone", "+2348030000010", [{ kind: "tikka", title: "Tikka: Free lashes", status: "claimed", claimId: "c8", at: daysAgo(10), expiresAt: daysAgo(1) }]);
    expect(followUps(base([gone]))).toEqual([]);
  });

  it("waits a few days after the thank-you on the day they claimed", () => {
    const tola = client("Tola", "+2348030000009", [{ kind: "tikka", title: "Tikka: Free lashes", status: "claimed", claimId: "c7", at: daysAgo(1), expiresAt: daysAgo(-12) }]);
    const thanked = [{ phone: tola.phone!, kind: "claimed", ref: "c7", skipped: false, at: daysAgo(1) }];
    expect(followUps(base([tola], { marks: thanked }))).toEqual([]);
    expect(followUps(base([tola], { marks: thanked, now: new Date(NOW.getTime() + 3 * 86_400_000) }))[0]).toMatchObject({ kind: "unused" });
    // Not thanked: on the list from the next day.
    expect(followUps(base([tola]))[0]).toMatchObject({ kind: "unused" });
  });

  it("every message asks a question they can answer, and never sounds like a system", () => {
    const ada = client("Ada Obi", "+2348030000001", [{ kind: "tikka", title: "Tikka: ₦5,000 off any makeup", status: "claimed", claimId: "c1", at: daysAgo(0.1), expiresAt: daysAgo(-14) }]);
    const bola = client("Bola", "+2348030000002", [{ kind: "tikka", title: "Tikka: Free lashes", status: "claimed", claimId: "c2", at: daysAgo(6), expiresAt: "2026-12-14T20:00:00+01:00" }]);
    for (const row of followUps(base([ada, bola]))) {
      expect(row.message.split(" Or pick a time here:")[0]).toContain("?");
      expect(row.message).not.toMatch(/reward|claim|tikka:|we miss you/i);
    }
  });

  it("thanks someone who claimed today, once", () => {
    const ada = client("Ada Obi", "+2348030000001", [{ kind: "tikka", title: "Tikka: ₦5,000 off any makeup", status: "claimed", claimId: "c1", at: daysAgo(0.1), expiresAt: daysAgo(-14) }]);
    const [row] = followUps(base([ada]));
    expect(row.kind).toBe("claimed");
    expect(row.message).toContain("Hi Ada! It's Glow Studio");
    expect(row.message).toContain("You have ₦5,000 off any makeup with us");
    expect(row.message).not.toMatch(/reward|claim/i);
    expect(row.message.replace(/https:\/\/\S+/g, "")).not.toMatch(/tikka|drop|\bwin|luck/i);
    expect(followUps(base([ada], { marks: [{ phone: ada.phone!, kind: "claimed", ref: "c1", skipped: false, at: NOW.toISOString() }] }))).toEqual([]);
  });

  it("reminds about a reward that runs out tomorrow", () => {
    const bola = client("Bola", "+2348030000002", [{ kind: "tikka", title: "Tikka: Free lashes", status: "claimed", claimId: "c2", at: daysAgo(6), expiresAt: "2026-12-14T20:00:00+01:00" }]);
    expect(followUps(base([bola]))[0]).toMatchObject({ kind: "expiring", ref: "c2" });
  });

  it("nudges a next-visit reward after a week, with the booking link for it", () => {
    const chi = client("Chi", "+2348030000003", [{ status: "paid", at: daysAgo(8) }]);
    const nv = { claimId: "n1", phone: chi.phone!, name: "Chi", title: "Free lashes with your next makeup", issuedAt: daysAgo(8), expiresAt: daysAgo(-22), token: "tok", booked: false };
    const [row] = followUps(base([chi], { nextVisits: [nv] }));
    expect(row.kind).toBe("next_visit");
    expect(row.message).toContain("free lashes with your next makeup");
    expect(row.message).toContain("?tikka=tok");
    expect(followUps(base([chi], { nextVisits: [{ ...nv, booked: true }] }))).toEqual([]);
    expect(followUps(base([chi], { nextVisits: [{ ...nv, issuedAt: daysAgo(2) }] }))).toEqual([]);
  });

  it("finds people due back by the service, and not for bridal", () => {
    const dee = client("Dee", "+2348030000004", [{ title: "Soft glam", at: daysAgo(30) }]);
    expect(followUps(base([dee]))[0]).toMatchObject({ kind: "due", why: "Soft glam · 4 weeks ago" });
    const bride = client("Efe", "+2348030000005", [{ title: "Bridal makeup", at: daysAgo(30) }]);
    expect(followUps(base([bride]))).toEqual([]);
    // Something booked, or owing: not due.
    expect(followUps(base([client("Dee", "+2348030000004", [{ title: "Soft glam", at: daysAgo(30) }], { next: { at: daysAgo(-3), service: "Soft glam" } })]))).toEqual([]);
    // The owner's own gap wins.
    expect(followUps(base([dee], { rebook: { "soft glam": 42 } }))).toEqual([]);
  });

  it("uses their own habit after 3 visits", () => {
    const f = client("Funmi", "+2348030000006", [
      { title: "Soft glam", at: daysAgo(14) },
      { title: "Soft glam", at: daysAgo(28) },
      { title: "Soft glam", at: daysAgo(42) },
    ]);
    expect(dueGapDays(f, "Soft glam", {}, "Beauty")).toBe(14);
    expect(followUps(base([f]))[0].kind).toBe("due");
  });

  it("brings back people away 60+ days with the offer, and counts who came back", () => {
    const g = client("Gift", "+2348030000007", [{ title: "Soft glam", at: daysAgo(90) }]);
    const [row] = followUps(base([g]));
    expect(row.kind).toBe("back");
    expect(row.message).toContain(defaultBackOffer("Beauty"));
    expect(followUps(base([g], { backOffer: "a free lash fill" }))[0].message).toContain("a free lash fill");
    expect(followUps(base([g], { marks: [{ phone: g.phone!, kind: "back", ref: "2026-11", skipped: false, at: daysAgo(10) }] }))).toEqual([]);
    const back = client("Gift", "+2348030000007", [{ at: daysAgo(2) }]);
    expect(cameBack([back], [{ phone: g.phone!, kind: "back", ref: "2026-11", skipped: false, at: daysAgo(10) }], NOW)).toEqual({ sent: 1, came: 1 });
  });

  it("asks for a review after a booked visit, and sends loyalty cards not sent", () => {
    const h = client("Hauwa", "+2348030000008", [{ kind: "booking", title: "Knotless braids", status: "came", bookingId: "b1", passToken: "pass1", at: daysAgo(2) }]);
    const [row] = followUps(base([h], { loyalty: { friends: {}, sent: {} } }));
    expect(row.kind).toBe("review");
    expect(row.also).toEqual(["card"]);
    expect(followUps(base([h], { loyalty: { friends: {}, sent: { [h.phone!]: daysAgo(1) } }, marks: [{ phone: h.phone!, kind: "review", ref: "b1", skipped: true, at: NOW.toISOString() }] }))).toEqual([]);
  });

  it("asks for the review before the aftercare tips, then the tips, and never once it's in", () => {
    const h = client("Hauwa", "+2348030000008", [{ kind: "booking", title: "Soft glam makeup", status: "came", bookingId: "b1", passToken: "pass1", at: daysAgo(2) }]);
    const [row] = followUps(base([h], { aftercare: { own: {} } }));
    expect(row.kind).toBe("review");
    expect(row.also).toContain("aftercare");
    expect(row.message).toContain("pass1");
    const sent = [{ phone: h.phone!, kind: "review", ref: "b1", skipped: false, at: NOW.toISOString() }];
    expect(followUps(base([h], { aftercare: { own: {} }, marks: sent }))[0].kind).toBe("aftercare");
    const [after] = followUps(base([h], { aftercare: { own: {} }, reviewed: new Set(["b1"]) }));
    expect(after.kind).toBe("aftercare");
    expect(after.also).not.toContain("review");
  });

  it("puts one row per person, most pressing first", () => {
    const i = client("Ife", "+2348030000009", [
      { kind: "tikka", title: "Tikka: ₦5,000 off", status: "claimed", claimId: "c9", at: daysAgo(0.1), expiresAt: daysAgo(-7) },
      { title: "Soft glam", at: daysAgo(90) },
    ]);
    const rows = followUps(base([i, client("Ada", "+2348030000010", [{ title: "Soft glam", at: daysAgo(30) }])]));
    expect(rows.map((r) => [r.name, r.kind])).toEqual([["Ife", "claimed"], ["Ada", "due"]]);
    expect(rows[0].also).toContain("back");
  });
});

describe("followUpNudgeText", () => {
  it("names people, never numbers", () => {
    expect(followUpNudgeText({ day: "2026-12-13", names: [] })).toBeNull();
    expect(followUpNudgeText({ day: "2026-12-13", names: ["Ada Obi"] })).toMatchObject({ title: "Who to message: 1 message to send", url: "/app/follow-up" });
    expect(followUpNudgeText({ day: "2026-12-13", names: ["Ada", "Bola", "Chi", "Dee"] })!.body).toBe("Ada, Bola and 2 more are waiting to hear from you. Tap to send from your WhatsApp.");
  });
});

describe("didn't finish booking", () => {
  const start = { id: "st1", firstName: "Ada", phone: "+2348030000099", service: "Gel X nails", startsAt: "2030-01-01T10:00:00Z" };
  it("lists someone who isn't a client yet, first, until it's marked", () => {
    const [row] = followUps(base([], { starts: [start] }));
    expect(row).toMatchObject({ kind: "started", ref: "st1", name: "Ada", clientKey: null });
    expect(row.message).toContain("https://usetikka.com/glow");
    expect(followUps(base([], { starts: [start], marks: [{ phone: start.phone, kind: "started", ref: "st1", skipped: false, at: NOW.toISOString() }] }))).toEqual([]);
  });
});

describe("plainWhy", () => {
  it("says why in one short line", () => {
    expect(plainWhy({ kind: "due", why: "Knotless braids · 6 weeks ago" })).toBe("Due for knotless braids again");
    expect(plainWhy({ kind: "review", why: "Gel nails · Sat 19 Dec" })).toBe("Came in Sat 19 Dec. Ask for a review");
    expect(plainWhy({ kind: "back", why: "Last came 3 months ago · 2 visits" })).toBe("Last came 3 months ago");
    expect(plainWhy({ kind: "started", why: "Wanted Gel nails · Sat 2 Jan, 1:00pm" })).toBe("Wanted gel nails, didn't finish booking");
    expect(plainWhy({ kind: "birthday", why: "3 January, in 7 days · Free lashes" })).toBe("Birthday: 3 January, in 7 days");
  });
});
