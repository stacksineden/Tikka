import { describe, expect, it } from "vitest";
import { briefDue, morningBriefText } from "./morning-brief";

const at = (hhmm: string) => `2026-12-19T${hhmm}:00+01:00`;
const ada = { firstName: "Ada", service: "Knotless braids", startsAt: at("09:00") };
const chi = { firstName: "Chi", service: "Nails", startsAt: at("11:00") };
const bisi = { firstName: "Bisi", service: "", startsAt: at("15:00") };
const base = { businessName: "Glow Studio", day: "2026-12-19", today: [], owedCount: 0, owedKobo: 0, toCheck: 0 };

describe("morningBriefText", () => {
  it("leads with the day, then payments to check, then who owes, then the tap", () => {
    expect(morningBriefText({ ...base, today: [chi, bisi, ada], owedCount: 2, owedKobo: 2_100_000, toCheck: 1 })).toEqual({
      title: "Good morning · Glow Studio",
      body: "3 appointments today. First: Ada, Knotless braids at 9:00am. 1 payment to check. 2 people owe you ₦21,000. Tap to see what to do.",
      url: "/app",
      tag: "morning-2026-12-19",
    });
  });

  it("names the one appointment, and a customer without a service", () => {
    expect(morningBriefText({ ...base, today: [ada] }).body).toBe("1 appointment today: Ada, Knotless braids at 9:00am. Tap to see what to do.");
    expect(morningBriefText({ ...base, today: [bisi] }).body).toBe("1 appointment today: Bisi at 3:00pm. Tap to see what to do.");
  });

  it("a quiet day nudges them to share their page, and still says what's waiting", () => {
    expect(morningBriefText(base).body).toBe("Nothing booked today yet. Share your page on your WhatsApp status to fill the day.");
    expect(morningBriefText({ ...base, owedCount: 1, owedKobo: 600_000, toCheck: 2 }).body).toBe(
      "Nothing booked today yet. Share your page on your WhatsApp status to fill the day. 2 payments to check. 1 person owes you ₦6,000. Tap to see what to do.",
    );
  });

  it("never carries a phone number", () => {
    const t = morningBriefText({ ...base, today: [ada, chi], owedCount: 3, owedKobo: 100_000, toCheck: 1 });
    expect(`${t.title} ${t.body}`).not.toMatch(/\+?234|0[789]0\d{8}/);
  });
});

describe("briefDue", () => {
  it("is due at 07:00 WAT only", () => {
    expect(briefDue(new Date("2026-12-19T06:00:00Z"))).toBe(true);
    expect(briefDue(new Date("2026-12-19T12:00:00Z"))).toBe(false);
    expect(briefDue(new Date("2026-12-19T17:00:00Z"))).toBe(false);
  });
});

describe("the morning brief with Tikka Plus", () => {
  it("says today's status is ready", () => {
    const a = morningBriefText({ businessName: "Glow", day: "2026-12-23", today: [], owedCount: 0, owedKobo: 0, toCheck: 0, status: true });
    expect(a.body).toBe("Nothing booked today yet. Today's status is ready to post. Tap to see what to do.");
  });
});
