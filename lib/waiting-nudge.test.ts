import { describe, expect, it } from "vitest";
import { waitingNudgeText, type Waiting } from "./waiting-nudge";

const none: Waiting = { toCheck: 0, quotes: 0, starts: 0, owed: 0, owedKobo: 0 };
const text = (w: Partial<Waiting>) => waitingNudgeText({ assistant: "Ayo", day: "2026-12-23", waiting: { ...none, ...w } });

describe("the assistant's nudge", () => {
  it("says nothing when nothing is waiting", () => expect(text({})).toBeNull());
  it("names the one person", () => {
    expect(text({ quotes: 1, quoteName: "Ada Obi" })).toMatchObject({ title: "Ayo · 1 thing is waiting for you", body: "Ada wants a quote. Tap, the messages are ready to send.", url: "/app" });
    expect(text({ owed: 1, owedKobo: 600_000, owedName: "bisi" })?.body).toBe("Bisi owes you ₦6,000. Tap, the messages are ready to send.");
  });
  it("lists the kinds, payments first", () => {
    const t = text({ toCheck: 2, starts: 1, startName: "Tola", owed: 3, owedKobo: 2_500_000 });
    expect(t?.title).toBe("Ayo · 6 things are waiting for you");
    expect(t?.body).toBe("2 payments to check, Tola didn't finish booking and 3 people owe you ₦25,000. Tap, the messages are ready to send.");
  });
  it("only payments: nothing to send", () => expect(text({ toCheck: 1 })?.body).toBe("1 payment to check. Tap to check."));
});
