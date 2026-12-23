import { describe, expect, it } from "vitest";
import type { Booking } from "./bookings";
import type { Sale } from "./ledger";
import { earnFor, jobOf, payMessage, payRuleText, teamPay, type TeamPayBook } from "./team-pay";

const at = "2026-12-22T13:00:00.000Z";
const bk = (id: string, o: Partial<Booking> = {}): Booking => ({ id, service: "Knotless", minutes: 60, startsAt: at, endsAt: at, firstName: "Ada", source: "page", status: "arrived", code: "BK-1", moved: false, createdAt: at, personId: "tola", ...o });
const sale = (bookingId: string, total: number, paid = total, o: Partial<Sale> = {}): Sale => ({ id: `s_${bookingId}`, at, name: "Ada", item: "Knotless", totalKobo: total, payments: paid ? [{ at, kobo: paid, method: "cash" }] : [], bookingId, ...o });
const book = (o: Partial<TeamPayBook> = {}): TeamPayBook => ({ people: [{ id: "tola", name: "Tola", pay: { kind: "share", percent: 40 } }], paidJobs: [], payouts: [], ...o });

describe("a job", () => {
  it("counts the whole price, deposit included, once nothing is left", () => {
    expect(jobOf(bk("a", { priceKobo: 2_000_000, depositPaidKobo: 500_000 }), sale("a", 1_500_000), [])?.worthKobo).toBe(2_000_000);
  });
  it("waits while something is owed or the visit isn't closed, and says why", () => {
    expect(jobOf(bk("a"), sale("a", 1_500_000, 1_000_000), [])).toMatchObject({ worthKobo: null, waiting: "Ada still owes ₦5,000" });
    expect(jobOf(bk("a"), undefined, [])).toMatchObject({ worthKobo: null, waiting: "Not closed on Today yet" });
  });
  it("isn't one until they come in", () => {
    for (const status of ["booked", "no_show", "cancelled"] as const) expect(jobOf(bk("a", { status }), undefined, [])).toBeNull();
  });
  it("counts a package visit as its part of the package, plus extras", () => {
    const sold = [{ id: "pk", priceKobo: 6_500_000, visits: 5 }];
    expect(jobOf(bk("a"), sale("a", 0, 0, { packageUse: "pk" }), sold)?.worthKobo).toBe(1_300_000);
    expect(jobOf(bk("a"), sale("a", 200_000, 200_000, { packageUse: "pk" }), sold)?.worthKobo).toBe(1_500_000);
  });
});

describe("what someone is owed", () => {
  it("is a share to the naira, or the same for each job", () => {
    expect(earnFor({ kind: "share", percent: 40 }, 18_000_000)).toBe(7_200_000);
    expect(earnFor({ kind: "share", percent: 33 }, 100_100)).toBe(33_000);
    expect(earnFor({ kind: "job", kobo: 500_000 }, 0)).toBe(500_000);
    expect(payRuleText({ kind: "job", kobo: 500_000 })).toBe("₦5,000 for each job");
  });
  it("leaves out paid jobs, other people's and the owner", () => {
    const list = [bk("a"), bk("b"), bk("c", { personId: "bisi" }), bk("d", { personId: undefined })];
    const sales = list.map((b) => sale(b.id, 1_000_000));
    const r = teamPay(book({ people: [...book().people, { id: "bisi", name: "Bisi", userId: "me", pay: { kind: "share", percent: 50 } }], paidJobs: ["a"] }), list, sales, [], "me");
    expect(r.map((x) => [x.person.name, x.ready.length, x.dueKobo])).toEqual([["Tola", 1, 400_000]]);
  });
  it("shows someone taken off only while they have finished jobs", () => {
    const people = [{ id: "tola", name: "Tola", removed: true, pay: { kind: "job" as const, kobo: 100_000 } }];
    expect(teamPay(book({ people }), [bk("a")], [sale("a", 1_000_000)], [], "me")).toHaveLength(1);
    expect(teamPay(book({ people, paidJobs: ["a"] }), [bk("a")], [sale("a", 1_000_000)], [], "me")).toHaveLength(0);
  });
  it("without a rule, shows the jobs and nothing due", () => {
    expect(teamPay(book({ people: [{ id: "tola", name: "Tola" }] }), [bk("a")], [sale("a", 1_000_000)], [], "me")[0]).toMatchObject({ worthKobo: 1_000_000, dueKobo: 0 });
  });
});

describe("the breakdown", () => {
  const jobs = [{ at, service: "Knotless", earnKobo: 800_000 }];
  it("lists jobs, and says when a different amount was paid", () => {
    expect(payMessage("Tola", "Glow", jobs, 800_000)).toBe("Hi Tola, your pay from Glow: ₦8,000 for 1 job.\n\nTue 22 Dec: Knotless, ₦8,000");
    expect(payMessage("Tola", "Glow", jobs, 500_000)).toContain("Your jobs come to ₦8,000. You're getting ₦5,000.");
  });
});
