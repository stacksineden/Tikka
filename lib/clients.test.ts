import { describe, expect, it } from "vitest";
import type { Booking } from "./bookings";
import { buildClients, formatPhone, joinLabel, nameClash, nameFor, namesByPhone, matchesSearch, payLinkReasons, payReasonNote, phoneKey, phoneTail, possibleMatches, relativeDay, repeatedNames, sortClients, tikkaUseBy } from "./clients";
import type { Sale } from "./ledger";

const now = new Date("2026-11-25T15:00:00Z");
const booking = (id: string, phone: string, name: string, startsAt: string, status: Booking["status"], deposit = 0): Booking => ({
  id, service: "Knotless braids", minutes: 360, startsAt, endsAt: startsAt, firstName: name, phone, source: "page", status, code: "BK-X", moved: false, createdAt: startsAt, depositPaidKobo: deposit || undefined, priceKobo: 2_650_000,
});

describe("customers the owner adds, and past visits", () => {
  it("adds a customer with no visits, joined by the owner", () => {
    const [c] = buildClients({ bookings: [], sales: [], claims: [], notes: { "+2348031110021": { name: "Ada Obi", addedAt: "2026-11-24T10:00:00Z" } }, now });
    expect(c).toMatchObject({ key: "+2348031110021", name: "Ada Obi", visits: 0, joined: "added" });
    expect(joinLabel(c.joined)).toBe("Added by you");
  });
  it("counts past visits as visits and spend, at noon on their day", () => {
    const [c] = buildClients({
      bookings: [],
      sales: [],
      claims: [],
      notes: { "+2348031110021": { name: "Ada", addedAt: "2026-11-24T10:00:00Z" } },
      past: [
        { id: "p1", phone: "+2348031110021", day: "2026-08-10", title: "Knotless braids", paidKobo: 1_500_000, createdAt: "2026-11-24T10:01:00Z" },
        { id: "p2", phone: "+2348031110021", day: "2026-10-02", title: "Wash", createdAt: "2026-11-24T10:02:00Z" },
      ],
      now,
    });
    expect(c.visits).toBe(2);
    expect(c.spentKobo).toBe(1_500_000);
    expect(c.lastVisit).toBe("2026-10-02T11:00:00.000Z");
    expect(c.history.map((h) => [h.kind, h.status, h.settled, h.past?.id])).toEqual([["past", "came", true, "p2"], ["past", "came", true, "p1"]]);
  });
  it("keeps how they joined when the owner adds past visits later", () => {
    const [c] = buildClients({
      bookings: [booking("b1", "+2348031110022", "Bisi", "2026-11-20T09:00:00Z", "arrived")],
      sales: [],
      claims: [],
      notes: {},
      past: [{ id: "p1", phone: "+2348031110022", day: "2026-05-01", title: "Wash", createdAt: "2026-11-24T10:00:00Z" }],
      now,
    });
    expect(c.joined).toBe("online");
    expect(c.visits).toBe(2);
  });
  it("tells the routes apart", () => {
    const owner = { ...booking("b1", "+2348031110023", "Chi", "2026-11-20T09:00:00Z", "arrived"), source: "owner" as const };
    const list = buildClients({
      bookings: [owner],
      sales: [{ id: "s1", at: "2026-11-21T10:00:00Z", name: "Dayo", phone: "+2348031110024", item: "Trim", totalKobo: 100_000, payments: [] }],
      claims: [{ name: "Efe", phone: "+2348031110025", reward: "Free wash", claimedAt: "2026-11-19T10:00:00Z" }],
      notes: {},
      now,
    });
    const by = Object.fromEntries(list.map((c) => [c.name, c.joined]));
    expect(by).toEqual({ Chi: "owner_booking", Dayo: "walk_in", Efe: "tikka" });
  });
});

describe("client book", () => {
  it("joins bookings, sales and walk-ins to one person by number", () => {
    const sales: Sale[] = [
      { id: "s1", at: "2026-11-20T10:00:00Z", name: "Ada", item: "Knotless braids", totalKobo: 1_850_000, payments: [{ at: "2026-11-20T10:00:00Z", kobo: 1_850_000, method: "cash" }], bookingId: "b1" },
      { id: "s2", at: "2026-11-22T10:00:00Z", name: "Ada Nwosu", item: "Cornrows", totalKobo: 600_000, payments: [{ at: "2026-11-22T10:00:00Z", kobo: 400_000, method: "transfer" }], phone: "0803 111 0011" },
      { id: "s3", at: "2026-11-23T10:00:00Z", name: "Ngozi", item: "Silk press", totalKobo: 900_000, payments: [{ at: "2026-11-23T10:00:00Z", kobo: 900_000, method: "cash" }] },
    ];
    const clients = buildClients({
      bookings: [booking("b1", "+2348031110011", "Ada", "2026-11-20T09:00:00Z", "arrived", 800_000), booking("b2", "+2348031110011", "Ada", "2026-11-28T09:00:00Z", "booked"), booking("b3", "+2348031110012", "Kemi", "2026-11-21T09:00:00Z", "no_show")],
      sales,
      claims: [],
      notes: { "+2348031110011": { notes: "Sensitive scalp" } },
      now,
    });
    const ada = clients.find((c) => c.phone === "+2348031110011")!;
    // The name from her first visit, not what was typed later.
    expect(ada.name).toBe("Ada");
    expect(ada.visits).toBe(2);
    expect(ada.spentKobo).toBe(800_000 + 1_850_000 + 400_000);
    expect(ada.owedKobo).toBe(200_000);
    expect(ada.next?.at).toBe("2026-11-28T09:00:00Z");
    expect(ada.lastVisit).toBe("2026-11-22T10:00:00Z");
    expect(ada.note.notes).toBe("Sensitive scalp");
    expect(ada.sources.sort()).toEqual(["booking", "walk_in"]);
    expect(clients.find((c) => c.name === "Kemi")!.noShows).toBe(1);
    const ngozi = clients.find((c) => c.name === "Ngozi")!;
    expect(ngozi.key).toBe("name:ngozi");
    expect(sortClients(clients, "owes").map((c) => c.name)).toEqual(["Ada"]);
    expect(sortClients(clients, "spent")[0].name).toBe("Ada");
  });

  it("offers matches for walk-ins without a number", () => {
    const clients = buildClients({
      bookings: [booking("b1", "+2348031110011", "Ada Nwosu", "2026-11-20T09:00:00Z", "arrived")],
      sales: [{ id: "s", at: "2026-11-23T10:00:00Z", name: "ada", item: "Silk press", totalKobo: 1, payments: [] }],
      claims: [],
      notes: {},
      now,
    });
    const walkIn = clients.find((c) => !c.phone)!;
    expect(possibleMatches(walkIn, clients).map((c) => c.name)).toEqual(["Ada Nwosu"]);
  });

  it("normalises numbers and says how long ago", () => {
    expect(phoneKey("0803 123 4567")).toBe("+2348031234567");
    expect(phoneKey("+234 803 123 4567")).toBe("+2348031234567");
    expect(phoneKey("12345")).toBeNull();
    expect(relativeDay("2026-11-11T10:00:00Z", now)).toBe("2 weeks ago");
    expect(relativeDay("2026-11-25T08:00:00Z", now)).toBe("today");
  });

  it("offers a pay link for what they owe, a Tikka they haven't used, or something else", () => {
    const sales: Sale[] = [
      { id: "s1", at: "2026-11-20T10:00:00Z", name: "Ada", item: "Knotless braids", totalKobo: 1_850_000, payments: [{ at: "2026-11-20T10:00:00Z", kobo: 1_000_000, method: "cash" }], bookingId: "b1" },
      { id: "s2", at: "2026-11-22T10:00:00Z", name: "Ada", item: "Cornrows", totalKobo: 600_000, payments: [{ at: "2026-11-22T10:00:00Z", kobo: 600_000, method: "cash" }], phone: "08031110011" },
    ];
    const [ada] = buildClients({
      bookings: [booking("b1", "+2348031110011", "Ada", "2026-11-20T09:00:00Z", "arrived")],
      sales,
      claims: [
        { id: "c1", name: "Ada", phone: "08031110011", reward: "20% off braids", claimedAt: "2026-11-23T10:00:00Z" },
        { id: "c2", name: "Ada", phone: "08031110011", reward: "Free wash", claimedAt: "2026-11-01T10:00:00Z", redeemedAt: "2026-11-05T10:00:00Z" },
      ],
      notes: {},
      now,
    });
    const reasons = payLinkReasons(ada);
    expect(reasons).toEqual([
      { kind: "balance", saleId: "s1", title: "Knotless braids", at: "2026-11-20T09:00:00Z", kobo: 850_000 },
      { kind: "tikka", claimId: "c1", reward: "20% off braids", at: "2026-11-23T10:00:00Z" },
      { kind: "other" },
    ]);
    expect(reasons.map(payReasonNote)).toEqual(["Balance for Knotless braids", "20% off braids (your Tikka)", ""]);
  });

  it("dates a used Tikka on the day they came in, not the day they claimed it", () => {
    const [ada] = buildClients({
      bookings: [],
      sales: [],
      claims: [{ id: "c2", name: "Ada", phone: "08031110011", reward: "Free wash", claimedAt: "2026-11-01T10:00:00Z", redeemedAt: "2026-11-05T10:00:00Z", spentKobo: 2_000_000 }],
      notes: {},
      now,
    });
    expect(ada.history.find((h) => h.claimId === "c2")?.at).toBe("2026-11-05T10:00:00Z");
  });

  it("offers a pay link for the deposit of a booking that has none", () => {
    const withDeposit = { ...booking("b3", "+2348031110011", "Ada", "2026-11-28T09:00:00Z", "booked"), depositPaidKobo: 500_000 };
    const [ada] = buildClients({
      bookings: [booking("b2", "+2348031110011", "Ada", "2026-11-27T09:00:00Z", "booked"), withDeposit, booking("b4", "+2348031110011", "Ada", "2026-11-29T09:00:00Z", "cancelled")],
      sales: [],
      claims: [],
      notes: {},
      now,
    });
    const reasons = payLinkReasons(ada);
    expect(reasons.filter((r) => r.kind === "deposit").map((r) => (r as { bookingId: string }).bookingId)).toEqual(["b2"]);
    expect(payReasonNote(reasons[0])).toMatch(/^Deposit for /);
  });

  it("tells customers with the same name apart by their number, and finds them however it's typed", () => {
    const sales: Sale[] = [
      { id: "a", at: "2026-11-20T10:00:00Z", name: "Chioma", item: "Cornrows", totalKobo: 600_000, payments: [{ at: "2026-11-20T10:00:00Z", kobo: 600_000, method: "cash" }], phone: "0803 111 0017" },
      { id: "b", at: "2026-11-21T10:00:00Z", name: "Chioma", item: "Cornrows", totalKobo: 600_000, payments: [{ at: "2026-11-21T10:00:00Z", kobo: 600_000, method: "cash" }], phone: "0809 999 0099" },
      { id: "c", at: "2026-11-22T10:00:00Z", name: "Chioma Okafor", item: "Silk press", totalKobo: 900_000, payments: [{ at: "2026-11-22T10:00:00Z", kobo: 900_000, method: "cash" }], phone: "+234 803 111 0017" },
    ];
    // The owner saved her full name ("Change their name to Chioma Okafor").
    const list = buildClients({ bookings: [], sales, claims: [], notes: { "+2348031110017": { name: "Chioma Okafor" } }, now });
    expect(list).toHaveLength(2);
    const first = list.find((c) => c.phone === "+2348031110017")!;
    expect([first.name, first.visits, first.spentKobo]).toEqual(["Chioma Okafor", 2, 1_500_000]);
    expect(list.find((c) => c.phone === "+2348099990099")!.visits).toBe(1);
    expect(formatPhone("+2348031110017")).toBe("0803 111 0017");
    expect(phoneTail("+2348031110017")).toBe("…0017");
    expect([...repeatedNames(list)]).toEqual(["chioma"]);
    for (const q of ["0803 111", "803111", "+234 803 111", "chioma ok"]) expect(matchesSearch(first, q)).toBe(true);
    expect(matchesSearch(first, "0809")).toBe(false);
    expect(matchesSearch(first, "")).toBe(true);
  });

  it("counts a payment link paid around a booking as money for that visit, not another visit", () => {
    const phone = "+2348031111509";
    const link = (id: string, at: string, kobo: number, item: string): Sale => ({ id, at, name: "Ayomide", item, totalKobo: kobo, payments: [{ at, kobo, method: "pay_link" }], phone });
    // The balance the day before and the edited photos the day after a booking she came to.
    const came = { ...booking("b1", phone, "Ayomide", "2026-11-20T11:00:00Z", "arrived", 1_000_000), priceKobo: 2_520_000 };
    const sales = [link("s1", "2026-11-19T13:26:00Z", 1_000_000, "Balance"), link("pl:x", "2026-11-21T02:21:00Z", 600_000, "Edited photos")];
    const [a] = buildClients({ bookings: [came], sales, claims: [], notes: {}, now });
    expect(a.visits).toBe(1);
    expect(a.spentKobo).toBe(2_600_000);
    expect(a.history).toHaveLength(3);
    expect(a.history.filter((h) => h.towards).map((h) => h.towards!.bookingId)).toEqual(["b1", "b1"]);
    expect(a.lastVisit).toBe("2026-11-20T11:00:00Z");
    expect(a.sources).toEqual(["booking"]);
    // Deposit ₦10,000 + ₦10,000 + ₦6,000 covers the ₦25,200 price: settled.
    expect(a.history.find((h) => h.bookingId === "b1")!.settled).toBe(true);

    // Paid ahead for a booking still to come: no visit yet.
    const [b] = buildClients({ bookings: [booking("b2", phone, "Ayomide", "2026-11-27T11:00:00Z", "booked")], sales: [link("s2", "2026-11-25T09:00:00Z", 1_000_000, "Deposit")], claims: [], notes: {}, now });
    expect([b.visits, b.history.find((h) => h.towards)?.towards?.bookingId]).toEqual([0, "b2"]);

    // A link with no booking near it, a cash sale the day after, or a booking they didn't come to: visits as before.
    const [c] = buildClients({ bookings: [came], sales: [link("s3", "2026-11-24T10:00:00Z", 600_000, "Edited photos")], claims: [], notes: {}, now });
    expect(c.visits).toBe(2);
    const cash: Sale = { ...link("s4", "2026-11-21T10:00:00Z", 600_000, "Lashes"), payments: [{ at: "2026-11-21T10:00:00Z", kobo: 600_000, method: "cash" }] };
    expect(buildClients({ bookings: [came], sales: [cash], claims: [], notes: {}, now })[0].visits).toBe(2);
    const missed = booking("b3", phone, "Ayomide", "2026-11-20T11:00:00Z", "no_show");
    expect(buildClients({ bookings: [missed], sales: [link("s5", "2026-11-20T09:00:00Z", 600_000, "Balance")], claims: [], notes: {}, now })[0].visits).toBe(1);
  });

  it("counts a Tikka and the booking for it as one visit", () => {
    const claim = { id: "c1", name: "Adeola", phone: "+2348089580531", reward: "₦5,000 off makeup", claimedAt: "2026-11-16T11:54:00Z", redeemedAt: "2026-11-24T17:00:00Z", expiresAt: "2026-11-30T22:59:00Z", extendedAt: "2026-11-18T23:42:00Z" };
    // Booked for the Tikka (Book them in), deposit ₦20,000, marked paid with the rest.
    const linked = { ...booking("b1", "+2348089580531", "Adeola", "2026-11-24T16:00:00Z", "arrived", 2_000_000), claimId: "c1", priceKobo: 4_500_000 };
    const sale: Sale = { id: "s1", at: "2026-11-24T18:00:00Z", name: "Adeola", item: "Makeup", totalKobo: 2_500_000, payments: [{ at: "2026-11-24T18:00:00Z", kobo: 2_500_000, method: "cash" }], bookingId: "b1" };
    const [a] = buildClients({ bookings: [linked], sales: [sale], claims: [claim], notes: {}, now });
    expect(a.visits).toBe(1);
    expect(a.spentKobo).toBe(4_500_000);
    expect(a.history).toHaveLength(1);
    expect(a.history[0].tikka).toEqual({ reward: "₦5,000 off makeup", used: true });

    // Booked by hand from Calendar (no link), Tikka used the same day: still one visit.
    const [b] = buildClients({ bookings: [{ ...linked, claimId: undefined }], sales: [sale], claims: [{ ...claim, spentKobo: 4_500_000 }], notes: {}, now });
    expect(b.visits).toBe(1);
    expect(b.spentKobo).toBe(4_500_000);
    expect(b.history).toHaveLength(1);

    // Used on another day than the booking: two visits.
    const [c] = buildClients({ bookings: [{ ...linked, claimId: undefined }], sales: [sale], claims: [{ ...claim, redeemedAt: "2026-11-22T12:00:00Z" }], notes: {}, now });
    expect(c.visits).toBe(2);
  });

  it("knows the Tikka they haven't used yet, when it runs out and whether it's booked", () => {
    const base = { name: "Adeola", phone: "+2348089580531", reward: "₦5,000 off makeup", claimedAt: "2026-11-16T11:54:00Z" };
    const claims = [
      { ...base, id: "late", expiresAt: "2026-12-10T22:59:00Z" },
      { ...base, id: "soon", expiresAt: "2026-11-30T22:59:00Z", extendedAt: "2026-11-18T23:42:00Z" },
      { ...base, id: "gone", expiresAt: "2026-11-20T22:59:00Z" },
    ];
    const [a] = buildClients({ bookings: [], sales: [], claims, notes: {}, now });
    expect(a.openTikka).toEqual({ claimId: "soon", reward: "₦5,000 off makeup", expiresAt: "2026-11-30T22:59:00Z", extended: true, booked: false });
    expect(a.history.find((h) => h.claimId === "gone")?.expiresAt).toBe("2026-11-20T22:59:00Z");
    const later = { ...booking("b1", "+2348089580531", "Adeola", "2026-11-29T16:00:00Z", "booked"), claimId: "soon" };
    const [b] = buildClients({ bookings: [later], sales: [], claims, notes: {}, now });
    expect(b.openTikka?.booked).toBe(true);
    expect(b.history.find((h) => h.bookingId === "b1")?.tikka).toEqual({ reward: "₦5,000 off makeup", used: false });
    expect(b.visits).toBe(0);
  });

  it("says when a Tikka runs out in WAT", () => {
    const at = new Date("2026-11-30T11:00:00Z");
    expect(tikkaUseBy("2026-11-30T22:59:00Z", at)).toEqual({ text: "Use by today", soon: true, gone: false });
    expect(tikkaUseBy("2026-12-01T22:59:00Z", at)).toEqual({ text: "Use by tomorrow", soon: true, gone: false });
    expect(tikkaUseBy("2026-12-05T22:59:00Z", at).text).toBe("Use by Sat 5 Dec");
    expect(tikkaUseBy("2026-11-23T22:59:00Z", at)).toEqual({ text: "Ran out Mon 23 Nov", soon: false, gone: true });
  });

  it("keeps one name per number: the first one, or the one the owner saved", () => {
    const sales: Sale[] = [
      { id: "s1", at: "2026-11-20T10:00:00Z", name: "Mofinyinfoluwa", item: "Cornrows", totalKobo: 1, payments: [], phone: "0803 111 4417" },
      { id: "s2", at: "2026-11-22T10:00:00Z", name: "Mofyn", item: "Cornrows", totalKobo: 1, payments: [], phone: "08031114417" },
    ];
    const first = buildClients({ bookings: [booking("b1", "+2348031114417", "Mofy", "2026-11-28T09:00:00Z", "booked")], sales, claims: [], notes: {}, now });
    expect(first.map((c) => c.name)).toEqual(["Mofinyinfoluwa"]);
    const saved = buildClients({ bookings: [], sales, claims: [], notes: { "+2348031114417": { name: "Mofyn" } }, now });
    expect(saved[0].name).toBe("Mofyn");
    const names = namesByPhone(first);
    expect(nameFor(names, "0803 111 4417", "Mofy")).toBe("Mofinyinfoluwa");
    expect(nameFor(names, "0809 000 0000", "Bisi")).toBe("Bisi");
    expect(nameClash(first, "Mofyn", "0803 111 4417")?.name).toBe("Mofinyinfoluwa");
    expect(nameClash(first, " mofinyinfoluwa ", "+234 803 111 4417")).toBeNull();
    expect(nameClash(first, "Mofyn", "0809 000 0000")).toBeNull();
    expect(nameClash(first, "M", "0803 111 4417")).toBeNull();
  });
});
