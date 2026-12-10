import { describe, expect, it } from "vitest";
import type { ClientVisit } from "./clients";
import { awayFromReward, cardMessage, cardState, countedVisits, halfAt, loyaltyFor, nextLine, rewardLabel, rewardShort, rewardsOff, rewardValue, stampLine, type LoyaltyProgram, type LoyaltyReferral, type LoyaltyUse } from "./loyalty";

const PED = { kind: "service" as const, serviceId: "s1", name: "Pedicure", priceKobo: 800_000 };
const ART = { kind: "amount" as const, kobo: 300_000 };
const THANKS = { kind: "amount" as const, kobo: 200_000 };
const program = (p: Partial<LoyaltyProgram> = {}): LoyaltyProgram => ({
  on: true, size: 6, half: ART, full: PED, friend: THANKS, minKobo: 0, countPast: true,
  startedAt: "2026-07-01T09:00:00Z", countFrom: "2026-01-01T09:00:00Z", ...p,
});
const visit = (day: string, paid = 1_000_000, status: ClientVisit["status"] = "paid", title = "Gel nails"): ClientVisit => ({
  at: `${day}T12:00:00Z`, kind: "sale", title, paidKobo: paid, owedKobo: 0, status, methods: ["cash"],
});
const NOW = new Date("2026-12-06T12:00:00Z");
const run = (history: ClientVisit[], o: { p?: LoyaltyProgram; uses?: LoyaltyUse[]; refs?: LoyaltyReferral[]; friendVisits?: Record<string, string>; now?: Date; stopAt?: string } = {}) =>
  loyaltyFor({ client: { phone: "+2348010000001", history }, program: o.p ?? program(), uses: o.uses ?? [], referrals: o.refs ?? [], friendVisits: o.friendVisits ?? {}, now: o.now ?? NOW, stopAt: o.stopAt });

describe("labels and values", () => {
  it("says rewards plainly", () => {
    expect(rewardLabel(PED)).toBe("Free pedicure");
    expect(rewardLabel(THANKS)).toBe("₦2,000 off any service");
    expect(rewardLabel({ kind: "percent", percent: 20 })).toBe("20% off any service");
    expect(rewardLabel({ kind: "own", text: "Free photoshoot" })).toBe("Free photoshoot");
    expect(rewardShort(PED)).toBe("Free pedicure");
    expect(rewardShort({ kind: "own", text: "Free meal" })).toBe("Free meal");
    expect(rewardValue({ kind: "own", text: "Free photoshoot" }, 1_550_000)).toBe(0);
  });
  it("never takes more than the bill", () => {
    expect(rewardValue(PED, 500_000)).toBe(500_000);
    expect(rewardValue(PED, 2_000_000)).toBe(800_000);
    expect(rewardValue({ kind: "percent", percent: 20 }, 1_550_000)).toBe(310_000);
    expect(rewardsOff([PED, THANKS], 900_000)).toBe(900_000);
    expect(rewardsOff([PED, THANKS], 2_000_000)).toBe(1_000_000);
  });
  it("puts the halfway reward in the middle", () => {
    expect([4, 5, 6, 8, 10].map(halfAt)).toEqual([2, 3, 3, 4, 5]);
  });
});

describe("counting visits", () => {
  it("counts one a day, paid, after the start, under the minimum not", () => {
    const h = [visit("2026-08-01"), visit("2026-08-01", 500_000), visit("2026-08-02", 0), visit("2026-08-03", 200_000), visit("2025-01-01"), visit("2026-08-04", 0, "booked")];
    expect(countedVisits(h, program(), { now: NOW }).map((v) => v.day)).toEqual(["2026-08-01", "2026-08-03"]);
    expect(countedVisits(h, program({ minKobo: 500_000 }), { now: NOW }).map((v) => v.day)).toEqual(["2026-08-01"]);
  });
  it("counts a day a reward was used even if it was free", () => {
    expect(countedVisits([visit("2026-08-02", 0)], program(), { now: NOW, usedDays: new Set(["2026-08-02"]) })).toHaveLength(1);
  });
  it("counts a visit only once nothing is left to pay", () => {
    const owing = { ...visit("2026-08-02", 500_000, "came"), owedKobo: 1_000_000 };
    const unsettled = { ...visit("2026-08-03", 500_000, "came"), settled: false };
    const settled = { ...visit("2026-08-04", 500_000, "came"), settled: true };
    expect(countedVisits([owing, unsettled, settled], program(), { now: NOW }).map((v) => v.day)).toEqual(["2026-08-04"]);
  });
  it("stops at the end of Plus", () => {
    expect(countedVisits([visit("2026-08-01"), visit("2026-09-01")], program(), { now: NOW, stopAt: "2026-08-15T00:00:00Z" })).toHaveLength(1);
  });
});

describe("past visits the owner added", () => {
  const past = (day: string, paid?: number): ClientVisit => ({ at: `${day}T11:00:00Z`, kind: "past", title: "Wash", paidKobo: paid ?? 0, owedKobo: 0, settled: true, status: "came", methods: [], past: { id: day, day, paidKobo: paid } });
  it("stamp without an amount when there's no minimum spend, inside the start only", () => {
    const h = [past("2026-08-10"), past("2026-10-02"), past("2025-03-01")];
    expect(countedVisits(h, program(), { now: NOW }).map((v) => v.day)).toEqual(["2026-08-10", "2026-10-02"]);
  });
  it("need an amount that meets the minimum spend", () => {
    const h = [past("2026-08-10"), past("2026-09-10", 400_000), past("2026-10-02", 1_000_000)];
    expect(countedVisits(h, program({ minKobo: 500_000 }), { now: NOW }).map((v) => v.day)).toEqual(["2026-10-02"]);
  });
});

describe("the card", () => {
  it("fills, offers the halfway reward on visit 3 and the full one on visit 6", () => {
    const two = run([visit("2026-09-01"), visit("2026-09-08")]);
    expect(two.onCard).toBe(2);
    expect(two.ready.map((r) => r.label)).toEqual(["₦3,000 off any service"]);
    expect(nextLine(two, program())).toBe("Next visit: ₦3,000 off any service");
    const five = run([1, 2, 3, 4, 5].map((d) => visit(`2026-11-0${d}`)));
    expect(five.ready.map((r) => r.slot)).toEqual(["half", "full"]);
    expect(nextLine(five, program())).toBe("Next visit: a free pedicure");
  });
  it("takes a used reward away and starts a new card when full", () => {
    const six = [1, 2, 3, 4, 5, 6].map((d) => visit(`2026-09-0${d}`));
    const uses: LoyaltyUse[] = [
      { phone: "+2348010000001", slot: "half", card: 1, label: "₦3,000 off", valueKobo: 300_000, at: "2026-09-03T12:00:00Z" },
      { phone: "+2348010000001", slot: "full", card: 1, label: "Free pedicure", valueKobo: 800_000, at: "2026-09-06T12:00:00Z" },
    ];
    const s = run(six, { uses });
    expect(s.card).toBe(2);
    expect(s.onCard).toBe(0);
    expect(s.total).toBe(6);
    expect(s.ready).toEqual([]);
    expect(stampLine(s, program())).toBe("Loyalty card: card 1 is full. A new one starts.");
  });
  it("keeps an unused reward 90 days, then lets it go", () => {
    const five = [1, 2, 3, 4, 5].map((d) => visit(`2026-09-0${d}`));
    expect(run(five, { now: new Date("2026-11-30T12:00:00Z") }).ready.some((r) => r.slot === "full")).toBe(true);
    expect(run(five, { now: new Date("2026-12-05T12:00:00Z") }).ready.some((r) => r.slot === "full")).toBe(false);
  });
  it("counts past visits and keeps the rewards they passed before it started, from the start", () => {
    // 4 visits before the start: the halfway reward (ready after visit 2) waits, 90 days from the start.
    const s = run(["2026-03-01", "2026-04-01", "2026-05-01", "2026-06-01"].map((d) => visit(d)), { now: new Date("2026-08-01T12:00:00Z") });
    expect(s.onCard).toBe(4);
    expect(s.ready.map((r) => r.slot)).toEqual(["half"]);
    expect(s.ready[0].until.slice(0, 10)).toBe("2026-09-29");
    const msg = cardMessage({ name: "Debby", business: "Glow Studio", state: s, program: program(), url: "u" });
    expect(msg).toContain("waiting for you. Come in any time from now to get it. It lasts until 29 September.");
    expect(msg).toContain("2 more visits and you also get a free pedicure.");
    // 2 visits before the start: the halfway reward is for their next visit, from the start.
    const t = run(["2026-05-01", "2026-06-01"].map((d) => visit(d)), { now: new Date("2026-08-01T12:00:00Z") });
    expect(t.ready.map((r) => r.slot)).toEqual(["half"]);
  });
  it("starts again after 12 months away", () => {
    const s = run([visit("2026-01-05"), visit("2026-01-06")], { now: new Date("2027-02-01T12:00:00Z"), p: program({ countFrom: "2025-12-01T00:00:00Z" }) });
    expect(s.onCard).toBe(0);
    expect(s.card).toBe(2);
  });
  it("has no halfway reward when the owner left it empty", () => {
    const s = run([visit("2026-09-01"), visit("2026-09-02")], { p: program({ half: null }) });
    expect(s.halfAt).toBeNull();
    expect(s.ready).toEqual([]);
    expect(awayFromReward(s)).toBe(4);
  });
});

describe("friends", () => {
  const ref = (id: string, friend: string, at = "2026-10-01T09:00:00Z"): LoyaltyReferral => ({ id, referrer: "+2348010000001", friend, friendName: `Friend ${id}`, at });
  it("earns a thank-you when the friend comes in, not before", () => {
    const refs = [ref("a", "+2348020000001"), ref("b", "+2348020000002")];
    const s = run([visit("2026-09-01")], { refs, friendVisits: { "+2348020000001": "2026-10-05T12:00:00Z" } });
    expect(s.ready.filter((r) => r.slot === "friend").map((r) => r.friendName)).toEqual(["Friend a"]);
    expect(s.invited).toEqual(["Friend b"]);
    expect(s.friends).toBe(1);
    expect(s.onCard).toBe(1);
  });
  it("doesn't count a visit from before they were brought", () => {
    const s = run([], { refs: [ref("a", "+2348020000001")], friendVisits: { "+2348020000001": "2026-09-05T12:00:00Z" } });
    expect(s.ready).toEqual([]);
  });
  it("keeps at most 3 waiting", () => {
    const refs = ["a", "b", "c", "d"].map((id, i) => ref(id, `+234802000000${i}`));
    const friendVisits = Object.fromEntries(refs.map((r, i) => [r.friend, `2026-10-1${i}T12:00:00Z`]));
    expect(run([], { refs, friendVisits }).ready).toHaveLength(3);
    const uses: LoyaltyUse[] = [{ phone: "+2348010000001", slot: "friend", referralId: "a", label: "₦2,000 off", valueKobo: 200_000, at: "2026-10-11T15:00:00Z" }];
    expect(run([], { refs, friendVisits, uses }).ready.map((r) => r.referralId)).toEqual(["b", "c", "d"]);
  });
  it("shows nothing for friends when the owner has no thank-you", () => {
    expect(run([], { p: program({ friend: null }), refs: [ref("a", "+2348020000001")], friendVisits: { "+2348020000001": "2026-10-05T12:00:00Z" } }).ready).toEqual([]);
  });
});

describe("where counting starts", () => {
  it("counts a visit on the first day, whatever the hour", () => {
    const h = [visit("2026-06-10")];
    expect(countedVisits(h, { minKobo: 0, countFrom: "2026-06-10T21:15:10Z" }, { now: new Date("2026-12-11T00:00:00Z") })).toHaveLength(1);
    expect(countedVisits(h, { minKobo: 0, countFrom: "2026-06-11T08:00:00Z" }, { now: new Date("2026-12-11T00:00:00Z") })).toHaveLength(0);
  });
});

describe("what people read", () => {
  it("writes the card message and the stored card without the number", () => {
    const s = run([1, 2, 3, 4].map((d) => visit(`2026-09-0${d}`)), { uses: [{ phone: "+2348010000001", slot: "half", card: 1, label: "₦3,000 off", valueKobo: 1, at: "2026-09-03T12:00:00Z" }] });
    const msg = cardMessage({ name: "Ada Okafor", business: "Glow Studio", state: s, program: program(), url: "https://usetikka.com/l/abc", first: true });
    expect(msg).toBe("Hi Ada! You've been so good to us at Glow Studio, so we made you a loyalty card.\n\nEvery visit gets a stamp. You've visited us 4 times in the past 12 months, so 4 stamps are already on your card.\n\n2 more visits and you get a free pedicure!\n\nBring a friend who's new to us and you get ₦2,000 off any service.\n\nSee your card: https://usetikka.com/l/abc");
    expect(cardMessage({ name: "Ada", business: "Glow Studio", state: s, program: program(), url: "u" })).toContain("Thank you for always coming to Glow Studio. Here's your loyalty card.\n\nYou've visited us 4 times in the past 12 months, so 4 stamps are already on your card.");
    const card = cardState("Ada Okafor", s);
    expect(card.first_name).toBe("Ada");
    expect(JSON.stringify(card)).not.toContain("+234");
    expect(stampLine(s, program())).toBe("Loyalty card: 4 stamps out of 6. A free pedicure in 2 more visits.");
  });
});
