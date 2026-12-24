import { describe, expect, it } from "vitest";
import type { BookingDay } from "./booking";
import { choosersFor, clashOf, cleanPersonName, daysFor, defaultPerson, doesLine, firstChoice, needsTelling, personChangedMessage, whoIsFree, worksAlone, type Chooser, type Slot } from "./staff-calendar";

const at = (h: number, m = 0) => new Date(Date.UTC(2026, 11, 26, h - 1, m)).toISOString();
const slot = (id: string, personId: string | undefined, from: number, to: number, status = "booked"): Slot => ({ id, personId, startsAt: at(from), endsAt: at(to), firstName: id, service: "Braids", status });
const bisi = { id: "p1", name: "Bisi" };
const tola = { id: "p2", name: "Tola" };

describe("who is free", () => {
  const all = [slot("Ada", "p1", 14, 16), slot("Kemi", "p2", 16, 17), slot("Ngozi", undefined, 14, 15)];
  it("puts free people first and says what the others have", () => {
    const r = whoIsFree([bisi, tola], at(14), at(15), all);
    expect(r.map((x) => [x.person.name, x.clash?.firstName ?? null])).toEqual([["Tola", null], ["Bisi", "Ada"]]);
  });
  it("doesn't count a booking right before or after", () => {
    expect(clashOf("p1", at(16), at(17), all)).toBeNull();
    expect(clashOf("p1", at(13), at(14), all)).toBeNull();
  });
  it("doesn't count the booking itself, cancelled ones or no-shows", () => {
    expect(clashOf("p1", at(14), at(16), all, "Ada")).toBeNull();
    expect(clashOf("p1", at(14), at(16), [slot("a", "p1", 14, 15, "cancelled"), slot("b", "p1", 14, 15, "no_show")])).toBeNull();
    expect(clashOf("p1", at(14), at(16), [slot("a", "p1", 14, 15, "arrived")])?.id).toBe("a");
  });
  it("gives the earliest of several", () => {
    expect(clashOf("p1", at(9), at(18), [slot("late", "p1", 15, 16), slot("early", "p1", 10, 11)])?.id).toBe("early");
  });
});

describe("names", () => {
  it("tidies spaces and keeps 2 to 30 characters", () => {
    expect(cleanPersonName("  Bisi   A ")).toBe("Bisi A");
    expect(cleanPersonName("B")).toBeNull();
    expect(cleanPersonName("x".repeat(31))).toBeNull();
    expect(cleanPersonName(null)).toBeNull();
  });
});

describe("customers choose who they want", () => {
  const tola: Chooser = { id: "t", name: "Tola", busy: [["2026-12-28T13:00:00.000Z", "2026-12-28T14:00:00.000Z"]] };
  const ada: Chooser = { id: "a", name: "Ada", services: ["pedicure"], busy: [] };
  const day = { key: "2026-12-28", slots: [780, 810, 840, 870, 900] } as unknown as BookingDay;

  it("offers a choice only when two or more do the service, never for whole days", () => {
    expect(choosersFor([tola, ada], { name: " Pedicure" }).map((p) => p.name)).toEqual(["Tola", "Ada"]);
    expect(choosersFor([tola, ada], { name: "Gel nails" })).toEqual([]);
    expect(choosersFor([tola, ada], { name: "Pedicure", eventDay: true })).toEqual([]);
    expect(choosersFor(null, { name: "Pedicure" })).toEqual([]);
  });

  it("leaves only the times they're free, with the gap after", () => {
    // Busy 2:00pm to 3:00pm (WAT).
    expect(daysFor([day], tola.busy, 60)[0].slots).toEqual([780, 900]);
    expect(daysFor([day], tola.busy, 60, 30)[0].slots).toEqual([900]);
    expect(daysFor([day], ada.busy, 60)[0].slots).toEqual(day.slots);
  });

  it("says what each person does", () => {
    const all = ["Braids", "Cornrows", "Wigs"];
    expect(doesLine({}, all)).toBe("Does everything");
    expect(doesLine({ services: ["braids", "wigs"] }, all)).toBe("Does Braids and Wigs");
    expect(doesLine({ services: ["braids", "cornrows", "wigs"] }, all)).toBe("Does Braids, Cornrows and 1 more");
    expect(doesLine({ services: ["old name"] }, all)).toBe("Customers can't choose them yet");
  });

  it("reminds the owner until the customer is told, and writes the message", () => {
    const b = { askedId: "t", personId: "a", status: "booked", endsAt: "2026-12-28T14:00:00.000Z" };
    const now = new Date("2026-12-27T09:00:00.000Z");
    expect(needsTelling(b, now)).toBe(true);
    expect(needsTelling({ ...b, askedTold: true }, now)).toBe(false);
    expect(needsTelling({ ...b, personId: "t" }, now)).toBe(false);
    expect(needsTelling({ ...b, personId: undefined }, now)).toBe(false);
    expect(needsTelling(b, new Date("2026-12-29T09:00:00.000Z"))).toBe(false);
    const m = personChangedMessage("Glow Studio", { firstName: "Bisi", service: "Braids", startsAt: "2026-12-28T13:00:00.000Z" }, "Tola", "Ada");
    expect(m).toContain("You booked your Braids with Tola on Mon 28 Dec, 2:00pm");
    expect(m).toContain("Ada will take care of you");
  });
});

describe("the owner is the default", () => {
  const me = { id: "me", name: "Amaka", owner: true };
  const tola = { id: "tola", name: "Tola" };
  const slot = (h: number): [string, string] => [`2026-12-28T${h}:00:00Z`, `2026-12-28T${h + 1}:00:00Z`];
  const mine: Slot = { id: "b", personId: "me", startsAt: slot(10)[0], endsAt: slot(10)[1], firstName: "Bisi", service: "Braids", status: "booked" };

  it("has every booking while they work alone, two at once included", () => {
    expect(worksAlone([me])).toBe(true);
    expect(worksAlone([tola])).toBe(false);
    expect(defaultPerson([me], "Braids", ...slot(10), [mine])).toBe(me);
  });

  it("with others, only when they're free, not off, and do it", () => {
    expect(defaultPerson([me, tola], "Braids", ...slot(11), [mine])).toBe(me);
    expect(defaultPerson([me, tola], "Braids", ...slot(10), [mine])).toBeNull();
    expect(defaultPerson([{ ...me, services: ["nails"] }, tola], "Braids", ...slot(11), [])).toBeNull();
    expect(defaultPerson([{ ...me, off: [{ id: "o", startsAt: slot(10)[0], endsAt: slot(12)[1] }] }, tola], "Braids", ...slot(11), [])).toBeNull();
    expect(defaultPerson([tola], "Braids", ...slot(11), [])).toBeNull();
  });

  it("is picked first on the booking sheet, else Anyone", () => {
    const a: Chooser = { id: "tola", name: "Tola", busy: [] };
    const b: Chooser = { id: "me", name: "Amaka", owner: true, busy: [] };
    expect(firstChoice([a, b])).toBe(b);
    expect(firstChoice([a])).toBeNull();
  });
});
