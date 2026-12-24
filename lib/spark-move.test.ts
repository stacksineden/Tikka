import { describe, expect, it } from "vitest";
import { sparkAnswer, type SparkBooking, type SparkFacts, type SparkReply } from "./spark";
import { readWhen } from "./spark-move";

// Thursday 24 Dec 2026, 10:00am WAT.
const NOW = "2026-12-24T09:00:00Z";
const TODAY = "2026-12-24";
const at = (day: string, hhmm: string) => new Date(`${day}T${hhmm}:00+01:00`).toISOString();
const booking = (id: string, name: string, service: string, day: string, from: string, to: string): SparkBooking => ({
  id, name, service, phone: "08031110001", startsAt: at(day, from), endsAt: at(day, to), status: "booked", leftKobo: 1_000_000,
});
const ola = booking("ola", "Ola", "Makeup + photoshoot (4 edited photos)", TODAY, "13:00", "15:00");
const bisi = booking("bisi", "Bisi Ade", "Soft glam", "2026-12-26", "11:00", "12:30");
const facts = (bookings: SparkBooking[] = [ola], later: SparkBooking[] = []): SparkFacts => ({
  business: "Glow", owner: "Kemi", link: "usetikka.com/glow", now: NOW,
  hours: { weekdays: { open: true, from: "09:00", to: "18:00" }, saturday: { open: true, from: "10:00", to: "16:00" }, sunday: { open: false, from: "", to: "" } },
  services: [], bookings, later, owed: [], people: [],
  money: { monthInKobo: 0, monthSpentKobo: 0, lastMonthInKobo: 0, weekInKobo: 0 },
});
const moved = (r: SparkReply) => {
  const c = r.cards[0];
  return c?.kind === "approve" && c.act?.kind === "move" ? { id: c.act.bookingId, at: c.act.startsAt, force: c.act.force } : null;
};
const say = (q: string, f = facts()) => moved(sparkAnswer(q, f));

describe("moving a booking the way owners say it", () => {
  it.each([
    ["can we move the appointment to the 28th", "2026-12-28", "13:00"],
    ["Move Ola to 28 Dec", "2026-12-28", "13:00"],
    ["move ola's appointment to Dec 28 at 3pm", "2026-12-28", "15:00"],
    ["reschedule today's appointment to Monday 28th by 2:30pm", "2026-12-28", "14:30"],
    ["pls shift the 1pm appointment to monday", "2026-12-28", "13:00"],
    ["move Ola to tomorrow", "2026-12-25", "13:00"],
    ["move Ola to 3pm", TODAY, "15:00"],
    ["move it to 28 at 3", "2026-12-28", "15:00"],
    ["postpone Ola's makeup till next week", "2026-12-31", "13:00"],
    ["change the appointment to the 28th for Ola", "2026-12-28", "13:00"],
    ["Move Ola to 5th January", "2027-01-05", "13:00"],
  ])("%s", (q, day, time) => {
    expect(say(q)).toEqual({ id: "ola", at: at(day, time), force: false });
  });

  it("asks when, then takes a short answer", () => {
    const r = sparkAnswer("move the appointment", facts());
    expect(r.text).toContain("When should I move Ola's");
    expect(r.asked).toEqual({ id: "ola" });
    expect(r.next).toContain("Monday 28 Dec 1pm");
    for (const a of ["the 28th", "28", "Monday 28 Dec 1pm", "monday"])
      expect(moved(sparkAnswer(a, facts(), false, r.asked)), a).toEqual({ id: "ola", at: at("2026-12-28", "13:00"), force: false });
  });

  it("another question after that is still answered", () => {
    const asked = { id: "ola" };
    expect(sparkAnswer("who owes me?", facts(), false, asked).text).not.toContain("move");
    expect(sparkAnswer("who's coming tomorrow", facts(), false, asked).cards.every((c) => c.kind !== "approve")).toBe(true);
  });

  it("asks which one when it could be more, and remembers the day", () => {
    const f = facts([ola, bisi]);
    const r = sparkAnswer("move the appointment to the 28th", f);
    expect(r.text).toBe("Which booking should I move?");
    expect(r.next).toEqual(["Ola · Today 1pm", "Bisi · Saturday 26 Dec 11am"]);
    expect(moved(sparkAnswer(r.next[1], f, false, r.asked))).toEqual({ id: "bisi", at: at("2026-12-28", "11:00"), force: false });
    expect(say("move tomorrow's appointment to 3pm", facts([ola, { ...bisi, startsAt: at("2026-12-25", "11:00"), endsAt: at("2026-12-25", "12:00") }]))).toMatchObject({ id: "bisi" });
  });

  it("never moves someone else when it doesn't know the name", () => {
    const r = sparkAnswer("move Sade's appointment to the 28th", facts());
    expect(r.cards).toEqual([]);
    expect(r.text).toContain("couldn't tell which booking");
  });

  it("finds a booking weeks ahead", () => {
    const wed = booking("wed", "Ada", "Bridal makeup", "2027-03-06", "10:00", "14:00");
    expect(say("move Ada to 13 March", facts([ola], [wed]))).toEqual({ id: "wed", at: at("2027-03-13", "10:00"), force: false });
  });

  it("warns about a clash, a closed day and closing time, and refuses a time that has passed", () => {
    expect(sparkAnswer("move Ola to Saturday 11am", facts([ola, bisi])).text).toContain("Bisi is booked then");
    const sunday = sparkAnswer("move Ola to Sunday", facts());
    expect(sunday.text).toContain("closed on Sundays");
    expect(moved(sunday)?.force).toBe(true);
    expect(sparkAnswer("move Ola to 5pm", facts()).text).toContain("outside your opening hours");
    const past = sparkAnswer("move Ola to 8am today", facts());
    expect(past.text).toContain("already passed");
    expect(past.cards).toEqual([]);
  });

  it("leaves other requests alone", () => {
    expect(sparkAnswer("change my price", facts()).asked).toBeUndefined();
    expect(sparkAnswer("move Ola to 3pm", facts([])).text).toContain("Nothing is booked");
    expect(sparkAnswer("cancel the appointment", facts()).text).toContain("can't cancel");
  });

  it("asks for the time when only a part of the day is said", () => {
    const r = sparkAnswer("move Ola to tomorrow morning", facts());
    expect(r.text).toBe("What time tomorrow morning?");
    expect(moved(sparkAnswer("10am", facts(), false, r.asked))).toMatchObject({ at: at("2026-12-25", "10:00") });
  });
});

describe("reading days", () => {
  it("rolls to the next month or year, and skips dates a month doesn't have", () => {
    expect(readWhen("the 3rd", TODAY).day).toBe("2027-01-03");
    expect(readWhen("1 Jan", TODAY).day).toBe("2027-01-01");
    expect(readWhen("31st", "2027-02-10").day).toBe("2027-03-31");
    expect(readWhen("tuesday next week", TODAY).day).toBe("2026-12-29");
    expect(readWhen("next thursday", TODAY).day).toBe("2026-12-31");
  });
});
