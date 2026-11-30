import { describe, expect, it } from "vitest";
import { isMondayWat, visitAlertText, visitSource, weekLine } from "./page-visits";

const p = (q = "") => new URLSearchParams(q);

describe("visitSource", () => {
  it("uses the page's own markers first", () => {
    expect(visitSource("https://instagram.com/", p("c=card"))).toBe("card");
    expect(visitSource("", p("src=wa"))).toBe("whatsapp");
    expect(visitSource("", p("utm_source=instagram"))).toBe("instagram");
    expect(visitSource("", p("src=poster"))).toBe("poster");
  });
  it("reads the site that sent them", () => {
    expect(visitSource("https://l.instagram.com/?u=x", p())).toBe("instagram");
    expect(visitSource("https://www.tiktok.com/", p())).toBe("tiktok");
    expect(visitSource("https://lm.facebook.com/", p())).toBe("facebook");
    expect(visitSource("https://www.google.com.ng/", p())).toBe("google");
    expect(visitSource("https://usetikka.com/search", p())).toBe("tikka");
    expect(visitSource("https://example.org/", p())).toBe("other");
  });
  it("no referrer is a link or typed in", () => {
    expect(visitSource("", p())).toBe("direct");
    expect(visitSource("not a url", p())).toBe("direct");
  });
});

describe("words", () => {
  it("compares the week with the one before", () => {
    expect(weekLine(34, 21)).toBe("34 visits this week, up from 21");
    expect(weekLine(5, 9)).toBe("5 visits this week, down from 9");
    expect(weekLine(1, 0)).toBe("1 visit this week");
    expect(weekLine(4, 4)).toBe("4 visits this week, the same as last week");
  });
  it("the Monday push", () => {
    expect(visitAlertText({ businessName: "Glow", week: 34, prevWeek: 21 }).title).toBe("Your page had 34 visits this week");
    expect(visitAlertText({ businessName: "Glow", week: 34, prevWeek: 21 }).body).toContain("Up from 21");
  });
  it("Monday in WAT", () => {
    expect(isMondayWat(new Date("2026-11-30T07:00:00Z"))).toBe(true);
    expect(isMondayWat(new Date("2026-11-29T23:30:00Z"))).toBe(true);
    expect(isMondayWat(new Date("2026-12-01T07:00:00Z"))).toBe(false);
  });
});
