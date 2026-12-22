import { describe, expect, it } from "vitest";
import { statusToday, statusWeek, statusWords, weekStartKey } from "./status-calendar";

const services = [
  { id: "s1", name: "Soft glam", price: "₦35,000" },
  { id: "s2", name: "Bridal makeup", price: "₦150,000" },
  { id: "s3", name: "Lashes", price: "₦15,000" },
];
const free = [
  { day: "Thu", times: ["10am", "2pm"] },
  { day: "Fri", times: ["11am"] },
];
// Wednesday 23 Dec 2026, 8am WAT.
const NOW = new Date("2026-12-23T08:00:00+01:00");
const input = { now: NOW, link: "usetikka.com/glow", services, review: { id: "r1", name: "Ada Obi", text: "Not one touch-up all night." }, canPair: true, free };

describe("status calendar", () => {
  it("starts the week on Monday, in Lagos time", () => {
    expect(weekStartKey(NOW)).toBe("2026-12-21");
    expect(weekStartKey(new Date("2026-12-27T23:30:00+01:00"))).toBe("2026-12-21");
    expect(weekStartKey(new Date("2026-12-27T23:30:00Z"))).toBe("2026-12-28");
  });

  it("plans free times, a service, a review, another service, a before and after, free times, next week", () => {
    const week = statusWeek(input);
    expect(week.map((d) => `${d.label} ${d.kind}`)).toEqual(["Mon free", "Tue service", "Wed review", "Thu service", "Fri before_after", "Sat free", "Sun service"]);
    expect(week[1].serviceId).not.toBe(week[3].serviceId);
    expect(week[6].words).toMatch(/^Next week is open/);
    expect(statusToday(input).kind).toBe("review");
  });

  it("uses a service instead when there's no review or no photos to pair", () => {
    const week = statusWeek({ ...input, review: undefined, canPair: false });
    expect(week.map((d) => d.kind)).toEqual(["free", "service", "service", "service", "service", "free", "service"]);
  });

  it("takes services in turn from one week to the next", () => {
    const next = statusWeek({ ...input, now: new Date("2026-12-30T08:00:00+01:00") });
    expect(next[1].serviceId).not.toBe(statusWeek(input)[1].serviceId);
  });

  it("still has something every day with no services at all", () => {
    expect(statusWeek({ ...input, services: [], review: undefined }).every((d) => d.kind === "free")).toBe(true);
  });

  it("words read like the owner, with the link last and no Tikka", () => {
    const mon = statusWords("free", { link: "usetikka.com/glow", free });
    expect(mon).toBe("New week! I have a few times free 🗓️\nThu: 10am, 2pm\nFri: 11am\nPick yours before they go: usetikka.com/glow");
    expect(statusWords("free", { link: "x", free: [] })).toMatch(/fully booked/);
    expect(statusWords("review", { link: "x", review: { name: "Ada Obi", text: "Lovely" } })).toBe("Thank you Ada 🥹\n“Lovely”\nWant yours? Book here: x");
    for (const d of statusWeek(input)) {
      expect(d.words).toMatch(/usetikka\.com\/glow$/);
      expect(d.words).not.toMatch(/tikka(?!\.com)/i);
    }
  });
});
