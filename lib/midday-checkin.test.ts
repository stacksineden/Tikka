import { describe, expect, it } from "vitest";
import { checkinDue, middayCheckinText } from "./midday-checkin";

const at = (hhmm: string) => `2026-12-10T${hhmm}:00+01:00`;
const NOW = new Date(at("13:00"));
const ada = { firstName: "Ada", service: "Knotless braids", startsAt: at("09:00"), came: true };
const chi = { firstName: "Chi", service: "Nails", startsAt: at("11:00"), came: false };
const bisi = { firstName: "Bisi", service: "Braids", startsAt: at("15:00"), came: false };
const base = { businessName: "Glow Studio", day: "2026-12-10", newToday: 0, now: NOW };

describe("middayCheckinText", () => {
  it("says what's done, what's not marked, who's next and new bookings", () => {
    expect(middayCheckinText({ ...base, today: [bisi, ada, chi], newToday: 2 })).toEqual({
      title: "How's today going? · Glow Studio",
      body: "1 done, 2 to go. Chi at 11:00am isn't marked yet. Next: Bisi, Braids at 3:00pm. 2 new bookings today. Anyone walk in, or spent on supplies? Add it on Today.",
      url: "/app",
      tag: "midday-2026-12-10",
    });
  });

  it("counts appointments when nobody's come yet, and the next one just starting", () => {
    const soon = { ...bisi, startsAt: at("12:45") };
    expect(middayCheckinText({ ...base, today: [soon, bisi] }).body).toBe("2 appointments today. Next: Bisi, Braids at 12:45pm. Anyone walk in, or spent on supplies? Add it on Today.");
  });

  it("says when everything's done", () => {
    expect(middayCheckinText({ ...base, today: [ada] }).body).toBe("Your 1 appointment today is done. Anyone walk in, or spent on supplies? Add it on Today.");
    expect(middayCheckinText({ ...base, today: [ada, { ...chi, came: true }] }).body).toMatch(/^All 2 appointments today are done\./);
  });

  it("groups several not marked", () => {
    const early = { ...chi, firstName: "Efe", startsAt: at("10:00") };
    expect(middayCheckinText({ ...base, today: [early, chi] }).body).toBe("2 appointments today. 2 earlier ones aren't marked yet. Anyone walk in, or spent on supplies? Add it on Today.");
  });

  it("on a quiet day nudges them to share their page", () => {
    expect(middayCheckinText({ ...base, today: [] }).body).toBe("No appointments today yet. Share your page on your WhatsApp status to fill the afternoon. Anyone walk in? Add them on Today.");
    expect(middayCheckinText({ ...base, today: [], newToday: 1 }).body).toBe("No appointments today, but 1 new booking came in. Anyone walk in, or spent on supplies? Add it on Today.");
  });

  it("never carries a phone number", () => {
    const t = middayCheckinText({ ...base, today: [ada, chi, bisi], newToday: 3 });
    expect(`${t.title} ${t.body}`).not.toMatch(/\d{7,}|\+234/);
  });
});

describe("checkinDue", () => {
  it("is due at 13:00 WAT only", () => {
    expect(checkinDue(new Date("2026-12-10T12:00:00Z"))).toBe(true);
    expect(checkinDue(new Date("2026-12-10T12:59:00Z"))).toBe(true);
    expect(checkinDue(new Date("2026-12-10T17:00:00Z"))).toBe(false);
  });
});
