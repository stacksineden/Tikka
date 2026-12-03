import { describe, expect, it } from "vitest";
import { reminderDue, reminderUrl, tomorrowKey, tomorrowReminderText } from "./tomorrow-reminder";

const at = (hhmm: string) => `2026-12-04T${hhmm}:00+01:00`;
const ada = { firstName: "Ada", service: "Knotless braids", startsAt: at("10:00") };
const bisi = { firstName: "Bisi", service: "Braids", startsAt: at("14:00") };
const chi = { firstName: "Chi", service: "Nails", startsAt: at("16:30") };

describe("tomorrowReminderText", () => {
  it("one appointment: who, what, when", () => {
    expect(tomorrowReminderText({ businessName: "Glow Studio", day: "2026-12-04", bookings: [ada] })).toEqual({
      title: "Tomorrow: 1 appointment · Glow Studio",
      body: "Ada, Knotless braids at 10:00am, Fri 4 Dec. Tap to see your day.",
      url: "/app/bookings#day-2026-12-04",
      tag: "tomorrow-2026-12-04",
    });
  });

  it("two: both, in time order", () => {
    const t = tomorrowReminderText({ businessName: "Glow Studio", day: "2026-12-04", bookings: [bisi, ada] });
    expect(t?.title).toBe("Tomorrow: 2 appointments · Glow Studio");
    expect(t?.body).toBe("First at 10:00am: Ada, Knotless braids. Then 2:00pm: Bisi, Braids. Tap to see your day.");
  });

  it("three or more: the first and when the day ends", () => {
    const t = tomorrowReminderText({ businessName: "Glow Studio", day: "2026-12-04", bookings: [chi, ada, bisi] });
    expect(t?.title).toBe("Tomorrow: 3 appointments · Glow Studio");
    expect(t?.body).toBe("First at 10:00am: Ada, Knotless braids. Last at 4:30pm. Tap to see your day.");
  });

  it("never a phone number, and a missing name still reads", () => {
    const t = tomorrowReminderText({ businessName: "Glow Studio", day: "2026-12-04", bookings: [{ firstName: " ", service: "Braids", startsAt: at("09:00") }] });
    expect(t?.body).toBe("A customer, Braids at 9:00am, Fri 4 Dec. Tap to see your day.");
    expect(`${t?.title} ${t?.body}`).not.toMatch(/\+?\d{7,}/);
  });

  it("nothing booked: no notification", () => {
    expect(tomorrowReminderText({ businessName: "Glow Studio", day: "2026-12-04", bookings: [] })).toBeNull();
  });
});

describe("timing", () => {
  it("is due at 18:00 WAT only", () => {
    expect(reminderDue(new Date("2026-12-03T17:00:00Z"))).toBe(true);
    expect(reminderDue(new Date("2026-12-03T17:59:00Z"))).toBe(true);
    expect(reminderDue(new Date("2026-12-03T18:00:00Z"))).toBe(false);
    expect(reminderDue(new Date("2026-12-03T16:59:00Z"))).toBe(false);
  });

  it("tomorrow is WAT's tomorrow", () => {
    expect(tomorrowKey(new Date("2026-12-03T17:00:00Z"))).toBe("2026-12-04");
    // 23:30 UTC on the 3rd is 00:30 WAT on the 4th: tomorrow is the 5th.
    expect(tomorrowKey(new Date("2026-12-03T23:30:00Z"))).toBe("2026-12-05");
  });

  it("opens Calendar on that day", () => {
    expect(reminderUrl("2026-12-04")).toBe("/app/bookings#day-2026-12-04");
  });
});
