import { describe, expect, it } from "vitest";
import { birthdayMemory, type Look } from "./birthday-memory";
import { buildClients } from "./clients";
import { followUps } from "./follow-up";
import { jobs } from "./jobs";

const now = new Date("2027-02-22T10:00:00Z");
const words = { name: "Ada Obi", business: "Glow Studio", days: 20, day: "2027-03-14", reward: null, link: "usetikka.com/glow" };
const look = (id: string, at: string): Look => ({ id, at: `${at}T10:00:00Z`, service: "Soft glam" });

describe("a look to remember", () => {
  it("never says it was their birthday look by itself", () => {
    const m = birthdayMemory([look("new", "2026-12-20"), look("bd", "2026-03-12")], "new", words, now)!;
    expect(m).toMatchObject({ pick: "bd", near: ["bd"] });
    expect(m.message).toBe("Hi Ada! It's Glow Studio 😊 Your birthday is coming up on 14 March 🎉 Remember this look? 😍 Shall we do it again, or try something new? Pick a time here: usetikka.com/glow");
    expect(m.message).not.toContain("birthday look");
    expect(m.birthdayMessage).toContain("Remember your last birthday look? 😍");
  });
  it("starts with their picture, else the latest, and offers no birthday look when none is near", () => {
    const looks = [look("c", "2026-12-20"), look("b", "2026-08-01"), look("a", "2026-04-20")];
    expect(birthdayMemory(looks, "b", words, now)).toMatchObject({ pick: "b", near: [] });
    expect(birthdayMemory(looks, undefined, words, now)).toMatchObject({ pick: "c", near: [] });
  });
  it("needs a photo at least a month old", () => {
    expect(birthdayMemory([], undefined, words, now)).toBeNull();
    expect(birthdayMemory([look("x", "2027-02-10")], "x", words, now)).toBeNull();
    expect(birthdayMemory([look("x", "2027-02-10"), look("y", "2026-11-10")], "x", words, now)).toMatchObject({ pick: "y", looks: [{ id: "y" }] });
  });
  it("comes with the reminder on Who to message and Things to do, with the usual words still there", () => {
    const phone = "+2348030000001";
    const clients = buildClients({ bookings: [], sales: [], claims: [], now, notes: { [phone]: { name: "Ada", birthday: "03-14", addedAt: "2027-01-01T09:00:00Z" } } });
    const base = { clients, marks: [], nextVisits: [], loyalty: null, rebook: {}, category: "Beauty", businessName: "Glow", link: "l", currentDrop: null, now };
    const [row] = followUps({ ...base, birthdays: { program: null, uses: [], looks: { [phone]: [look("a", "2026-04-20")] } } });
    expect(row.memory?.pick).toBe("a");
    expect(row.message).not.toContain("Remember");
    expect(followUps({ ...base, birthdays: { program: null, uses: [] } })[0].memory).toBeUndefined();
    const list = jobs({ now, businessName: "Glow", link: "l", payments: 0, owed: [], tomorrow: [], tikkas: [], followUps: [row], tomorrowCount: 1, canBook: true, marks: [] });
    expect(list.find((j) => j.kind === "follow_up")).toMatchObject({ name: "Ada", memory: { pick: "a" } });
  });
});
