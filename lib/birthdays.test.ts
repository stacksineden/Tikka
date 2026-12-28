import { describe, expect, it } from "vitest";
import { birthdayMessage, birthdayOk, birthdayReward, birthdayRewardOn, birthdayShareText, daysText, giftOffer, reminderDue, toGift, whenText, type BirthdayProgram } from "./birthdays";
import { followUps } from "./follow-up";
import { buildClients } from "./clients";
import type { LoyaltyUse } from "./loyalty";

const lashes: BirthdayProgram = { on: true, days: 7, reward: { kind: "own", text: "Free lashes with your birthday glam" }, startedAt: "2026-12-27T09:00:00Z" };
const used = (year: number): LoyaltyUse => ({ phone: "+2348030000001", slot: "birthday", card: year, label: "Free lashes", valueKobo: 0, at: "2027-03-14T10:00:00Z" });

describe("the birthday reward", () => {
  it("is good only around the birthday", () => {
    expect(birthdayRewardOn({ birthday: "03-14" }, lashes, "2027-03-06")).toBeNull();
    expect(birthdayRewardOn({ birthday: "03-14" }, lashes, "2027-03-07")).toMatchObject({ year: 2027, day: "2027-03-14", from: "2027-03-07", to: "2027-03-21" });
    expect(birthdayRewardOn({ birthday: "03-14" }, lashes, "2027-03-21")?.year).toBe(2027);
    expect(birthdayRewardOn({ birthday: "03-14" }, lashes, "2027-03-22")).toBeNull();
  });
  it("is good on the birthday alone when the owner picks the day only", () => {
    const day = { ...lashes, days: 0 };
    expect(birthdayRewardOn({ birthday: "03-14" }, day, "2027-03-13")).toBeNull();
    expect(birthdayRewardOn({ birthday: "03-14" }, day, "2027-03-14")).toMatchObject({ year: 2027, from: "2027-03-14", to: "2027-03-14" });
    expect(birthdayRewardOn({ birthday: "03-14" }, day, "2027-03-15")).toBeNull();
    expect(birthdayReward({ birthday: "03-14" }, day, "2027-03-15")?.year).toBe(2028);
    expect(toGift({ reward: day.reward, days: 0 })).toEqual({ reward: day.reward, days: 0 });
    // Joined on a week: this year stays a week, the next birthday is the day only.
    const note = { birthday: "03-14", birthdayPromise: { reward: lashes.reward, days: 7 }, birthdayJoinedAt: "2026-12-27T09:00:00Z" };
    expect(birthdayRewardOn(note, day, "2027-03-20")?.year).toBe(2027);
    expect(birthdayRewardOn(note, day, "2028-03-13")).toBeNull();
  });
  it("says when it's good", () => {
    const day = { ...lashes, days: 0 };
    expect(whenText({ from: "2027-03-14", to: "2027-03-14" })).toBe("Only on 14 March");
    expect(whenText({ from: "2027-03-07", to: "2027-03-21" })).toBe("Any time from 7 to 21 March");
    expect(giftOffer(day)).toBe("free lashes with your birthday glam, on the day itself");
    const reward = birthdayReward({ birthday: "03-14" }, day, "2027-02-21");
    const m = { name: "Ada", business: "Glow", day: "2027-03-14", reward, link: "l" };
    expect(birthdayMessage({ ...m, days: 21 })).toContain("We have free lashes with your birthday glam saved for you on the day itself.");
    expect(birthdayMessage({ ...m, days: 0 })).toContain("saved for you today.");
  });
  it("crosses the new year and keeps the birthday's own year", () => {
    expect(birthdayRewardOn({ birthday: "01-02" }, lashes, "2026-12-28")).toMatchObject({ year: 2027, from: "2026-12-26" });
    expect(birthdayRewardOn({ birthday: "12-30" }, lashes, "2027-01-04")).toMatchObject({ year: 2026 });
    expect(daysText({ from: "2026-12-26", to: "2027-01-09" })).toBe("26 December to 9 January");
  });
  it("keeps 29 February on the 28th in other years", () => {
    expect(birthdayReward({ birthday: "02-29" }, lashes, "2027-02-01")?.day).toBe("2027-02-28");
    expect(birthdayReward({ birthday: "02-29" }, lashes, "2028-02-01")?.day).toBe("2028-02-29");
    expect(birthdayOk("04-31")).toBe(false);
  });
  it("is once a year", () => {
    expect(birthdayRewardOn({ birthday: "03-14" }, lashes, "2027-03-14", [used(2027)])).toBeNull();
    expect(birthdayReward({ birthday: "03-14" }, lashes, "2027-03-14", [used(2027)])?.year).toBe(2028);
  });
  it("keeps what someone was promised for their first birthday after joining, even when it's changed or paused", () => {
    const note = { birthday: "03-14", birthdayPromise: { reward: { kind: "amount" as const, kobo: 500_000 }, days: 3 }, birthdayJoinedAt: "2026-12-27T09:00:00Z" };
    expect(birthdayReward(note, lashes, "2027-01-01")).toMatchObject({ label: "₦5,000 off any service", from: "2027-03-11" });
    expect(birthdayReward(note, { ...lashes, on: false }, "2027-01-01")?.label).toBe("₦5,000 off any service");
    expect(birthdayReward(note, lashes, "2027-04-01")).toMatchObject({ year: 2028, label: "Free lashes with your birthday glam" });
    expect(birthdayReward(note, { ...lashes, on: false }, "2027-04-01")).toBeNull();
  });
  it("is gone when the owner takes it away", () => {
    expect(birthdayReward({ birthday: "03-14", birthdayOff: true }, lashes, "2027-03-14")).toBeNull();
  });
});

describe("the reminder", () => {
  it("goes about three weeks before, then once more in the last week", () => {
    expect(reminderDue("03-14", "2027-02-20", [])).toBeNull();
    expect(reminderDue("03-14", "2027-02-21", [])).toMatchObject({ ref: "2027-03-14:21", days: 21 });
    const first = [{ ref: "2027-03-14:21", at: "2027-02-22T09:00:00Z" }];
    expect(reminderDue("03-14", "2027-03-01", first)).toBeNull();
    expect(reminderDue("03-14", "2027-03-07", first)).toMatchObject({ ref: "2027-03-14:7" });
    expect(reminderDue("03-14", "2027-03-08", [...first, { ref: "2027-03-14:7", at: "2027-03-07T09:00:00Z" }])).toBeNull();
    // The first went late: the last one waits a few days.
    expect(reminderDue("03-14", "2027-03-07", [{ ref: "2027-03-14:21", at: "2027-03-05T09:00:00Z" }])).toBeNull();
  });
  it("reads as the owner talking, with the reward and the link last", () => {
    const reward = birthdayReward({ birthday: "03-14" }, lashes, "2027-02-21");
    expect(birthdayMessage({ name: "Ada Obi", business: "Glow Studio", days: 21, day: "2027-03-14", reward, link: "usetikka.com/glow" })).toBe(
      "Hi Ada! It's Glow Studio 😊 Your birthday is coming up on 14 March 🎉 We have free lashes with your birthday glam saved for you, any time from 7 to 21 March. Shall I keep a time for you? Or pick a time here: usetikka.com/glow",
    );
    expect(birthdayShareText(lashes, "usetikka.com/glow/birthday")).toBe("When's your birthday? 🎉 Add it here and get free lashes with your birthday glam: usetikka.com/glow/birthday");
  });
  it("shows on Who to message only with Tikka Plus, and makes someone from the link a client with no visits", () => {
    const now = new Date("2027-02-22T10:00:00Z");
    const clients = buildClients({ bookings: [], sales: [], claims: [], now, notes: { "+2348030000001": { name: "Ada", birthday: "03-14", birthdayLinkAt: "2027-01-01T09:00:00Z", birthdayJoinedAt: "2027-01-01T09:00:00Z", birthdayPromise: lashes } } });
    expect(clients).toMatchObject([{ name: "Ada", visits: 0, joined: "birthday" }]);
    const base = { clients, marks: [], nextVisits: [], loyalty: null, rebook: {}, category: "Beauty", businessName: "Glow", link: "l", currentDrop: null, now };
    expect(followUps(base)).toEqual([]);
    const [row] = followUps({ ...base, birthdays: { program: lashes, uses: [] } });
    expect(row).toMatchObject({ kind: "birthday", ref: "2027-03-14:21", why: "14 March, in 3 weeks · Free lashes with your birthday glam" });
    expect(followUps({ ...base, birthdays: { program: lashes, uses: [used(2027)] } })).toEqual([]);
    // The nearest birthday first, whatever the names.
    const two = buildClients({ bookings: [], sales: [], claims: [], now, notes: { "+2348030000001": { name: "Ada", birthday: "03-14", addedAt: "2027-01-01T09:00:00Z" }, "+2348030000002": { name: "Zara", birthday: "03-01", addedAt: "2027-01-01T09:00:00Z" } } });
    expect(followUps({ ...base, clients: two, birthdays: { program: lashes, uses: [] } }).map((r) => r.name)).toEqual(["Zara", "Ada"]);
  });
});
