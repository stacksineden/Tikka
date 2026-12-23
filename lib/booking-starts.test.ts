import { describe, expect, it } from "vitest";
import { startAlertHours, startAlertText, startMessage, startWhen } from "./booking-starts";

const s = { firstName: "Ada", service: "Gel X nails", startsAt: "2026-12-29T10:00:00Z" };

describe("didn't finish booking", () => {
  it("writes the time in WAT", () => {
    expect(startWhen(s.startsAt)).toBe("Tue 29 Dec at 11:00am");
  });
  it("asks if they still want it, and for another time once it has passed", () => {
    expect(startMessage(s, "Glow Studio", "https://usetikka.com/glow", new Date("2026-12-23T09:00:00Z"))).toBe(
      "Hi Ada, it's Glow Studio. I saw you wanted to book Gel X nails for Tue 29 Dec at 11:00am but didn't finish. Do you still want to come in? I can book you in. Or pick a time here: https://usetikka.com/glow",
    );
    expect(startMessage(s, "Glow Studio", "x", new Date("2026-12-30T09:00:00Z"))).toContain("Would you like another time?");
  });
  it("tells the owner who and what", () => {
    expect(startAlertText({ ...s, businessName: "Glow Studio" })).toEqual({
      title: "Ada didn't finish booking · Glow Studio",
      body: "They wanted Gel X nails on Tue 29 Dec at 11:00am. Tap to message them.",
    });
  });
  it("alerts from 7am to 9pm WAT only", () => {
    expect(startAlertHours(new Date("2026-12-23T05:59:00Z"))).toBe(false);
    expect(startAlertHours(new Date("2026-12-23T06:00:00Z"))).toBe(true);
    expect(startAlertHours(new Date("2026-12-23T19:59:00Z"))).toBe(true);
    expect(startAlertHours(new Date("2026-12-23T20:00:00Z"))).toBe(false);
  });
});
