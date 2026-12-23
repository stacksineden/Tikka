import { describe, expect, it } from "vitest";
import { takenOn } from "./bill";
import { jobs, type JobsInput } from "./jobs";
import { depositsOf } from "./ledger";
import { canSplit, maxParts, nextStep, partsProblem, paymentsOf, planLine, planSteps, splitNeeds, suggestParts, suggestedCount } from "./quote-parts";

const today = "2026-12-23";
const day = "2027-03-20";
const plan = { hold: 20_000_000, parts: [{ kobo: 15_000_000, due: "2027-01-31" }, { kobo: 15_000_000, due: "2027-03-13" }] };

describe("suggested parts", () => {
  it("adds up, stays in order and ends a week before the day", () => {
    for (const n of [1, 2, 3, 4]) {
      const p = suggestParts(50_000_000, 20_000_000, day, today, n);
      expect(p).toHaveLength(n);
      expect(p.at(-1)!.due).toBe("2027-03-13");
      expect(partsProblem(p, 50_000_000, 20_000_000, day, today)).toBeNull();
    }
  });
  it("is fine for every size and distance", () => {
    for (let ahead = 2; ahead < 80; ahead += 3)
      for (const rest of [100_000, 150_000, 210_000, 333_300, 7_777_700, 30_000_000])
        for (let n = 1; n <= 4; n++) {
          const d = new Date(Date.parse(today) + ahead * 86_400_000).toISOString().slice(0, 10);
          expect(partsProblem(suggestParts(rest + 100_000, 100_000, d, today, n), rest + 100_000, 100_000, d, today)).toBeNull();
        }
  });
  it("is one payment when the day is near, none without a deposit or time", () => {
    expect(suggestedCount("2027-01-20", today)).toBe(1);
    expect(suggestedCount(day, today)).toBe(2);
    expect(canSplit(50_000_000, 0, day, today)).toBe(false);
    expect(canSplit(50_000_000, 20_000_000, "2026-12-24", today)).toBe(false);
    expect(maxParts(300_000, 100_000, day, today)).toBe(2);
  });
  it("says what's missing whenever parts can't be picked, and only then", () => {
    for (const [t, d, on] of [[0, 0, ""], [0, 0, day], [500_000, 0, day], [500_000, 450_000, day], [500_000, 200_000, "2026-12-24"], [500_000, 200_000, day]] as const)
      expect(splitNeeds(t, d, on, today) === null).toBe(maxParts(t, d, on, today) > 0);
    expect(splitNeeds(0, 0, "", today)).toContain("pick the day first");
  });
  it("says what's wrong in plain words", () => {
    const [a, b] = plan.parts;
    expect(partsProblem([a], 50_000_000, 20_000_000, day, today)).toBe("The payments are ₦150,000 short of the total.");
    expect(partsProblem([b, a], 50_000_000, 20_000_000, day, today)).toContain("in order");
    expect(partsProblem([a, { ...b, due: "2027-03-21" }], 50_000_000, 20_000_000, day, today)).toContain("by the day");
    expect(partsProblem([{ ...a, due: today }, b], 50_000_000, 20_000_000, day, today)).toContain("after today");
    expect(partsProblem([{ ...a, due: "" }, b], 50_000_000, 20_000_000, day, today)).toContain("Pick a date");
  });
});

describe("the plan as it stands", () => {
  const at = (paid: number, price = 50_000_000, on = today) => planSteps({ priceKobo: price, depositPaidKobo: paid, plan }, on);
  it("fills in order, however the money came in", () => {
    expect(at(20_000_000).map((s) => s.state)).toEqual(["paid", "next", "later"]);
    expect(nextStep(at(25_000_000))!.leftKobo).toBe(10_000_000);
    expect(nextStep(at(40_000_000))).toMatchObject({ name: "Last payment", leftKobo: 10_000_000 });
    expect(nextStep(at(50_000_000))).toBeNull();
  });
  it("says when one is due, today or late", () => {
    expect(planLine(at(20_000_000))).toBe("₦150,000 due Sun 31 Jan");
    expect(planLine(at(20_000_000, 50_000_000, "2027-01-31"))).toBe("₦150,000 is due today");
    expect(planLine(at(20_000_000, 50_000_000, "2027-02-02"))).toBe("₦150,000 was due Sun 31 Jan");
  });
  it("follows a changed total: extras on the day, less owed when it comes down", () => {
    expect(at(50_000_000, 55_000_000).at(-1)).toMatchObject({ name: "Extras", leftKobo: 5_000_000, state: "on_day" });
    expect(nextStep(at(50_000_000, 55_000_000))).toBeNull();
    expect(at(20_000_000, 35_000_000)).toHaveLength(2);
  });
});

describe("the money", () => {
  const b = { depositPaidKobo: 35_000_000, depositPaidAt: "2026-12-23T10:00:00Z", depositMethod: "transfer" as const, createdAt: "2026-12-23T09:00:00Z", firstName: "Tola", service: "Wedding", laterPayments: [{ id: "p1", at: "2027-01-30T10:00:00Z", kobo: 15_000_000, method: "pay_link" as const }] };
  it("is counted once, each on its own day", () => {
    expect(paymentsOf(b).map((p) => p.kobo)).toEqual([20_000_000, 15_000_000]);
    expect(depositsOf([b]).reduce((n, d) => n + d.kobo, 0)).toBe(35_000_000);
    expect(takenOn((iso) => iso.startsWith("2027-01-30"), [], [b])).toEqual({ totalKobo: 15_000_000, by: { pay_link: 15_000_000 } });
  });
});

describe("Things to do", () => {
  const input = (now: string, extra: Partial<JobsInput> = {}): JobsInput => ({
    now: new Date(now), businessName: "Glow Studio", link: "https://usetikka.com/glow", payments: 0, owed: [], tomorrow: [], tikkas: [], followUps: [], tomorrowCount: 1, canBook: true, marks: [],
    parts: [{ bookingId: "b1", phone: "+2348030000001", name: "Tola Ade", service: "Wedding makeup", startsAt: "2027-03-20T05:00:00Z", token: "tok", priceKobo: 50_000_000, depositPaidKobo: 20_000_000, plan }],
    ...extra,
  });
  it("asks from 3 days before, with the pass to pay on", () => {
    expect(jobs(input("2027-01-27T09:00:00Z"))).toHaveLength(0);
    const [j] = jobs(input("2027-01-28T09:00:00Z"));
    expect(j.title).toBe("Remind Tola about ₦150,000");
    expect(j.message).toBe("Hi Tola, it's Glow Studio. Your next ₦150,000 for your wedding makeup on Sat 20 Mar is due on Sun 31 Jan. You can pay it here: https://usetikka.com/bk/tok");
  });
  it("rests once sent, and comes back when it's late", () => {
    const marks = [{ kind: "part", ref: "b1:2027-01-31", skipped: false, at: "2027-01-29T09:00:00Z" }];
    expect(jobs(input("2027-01-31T09:00:00Z", { marks }))).toHaveLength(0);
    const [late] = jobs(input("2027-02-02T09:00:00Z", { marks }));
    expect(late.message).toContain("was due on Sun 31 Jan. Can you send it today?");
  });
});
