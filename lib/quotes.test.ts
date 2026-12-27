import { describe, expect, it } from "vitest";
import { cleanLines, quoteMessage, quoteProblem, quoteTotal, quoteWhen, sortQuotes, suggestDeposit, type Quote, type QuoteInput } from "./quotes";

const now = new Date("2026-12-19T10:00:00Z");
const base: QuoteInput = {
  firstName: "Ada",
  phone: "+2348031110001",
  title: "Wedding makeup",
  startsAt: "2027-02-14T05:00:00Z",
  wholeDay: true,
  minutes: 60,
  lines: [
    { label: "Bride: glam + gele + lashes", kobo: 15_000_000 },
    { label: "Mum: glam + gele", kobo: 4_000_000 },
    { label: "", kobo: 0 },
  ],
  depositKobo: 10_000_000,
  parts: [],
  days: 7,
};

describe("quotes", () => {
  it("adds up the lines and offers blank rows", () => {
    expect(cleanLines(base.lines)).toHaveLength(2);
    expect(quoteTotal(base.lines)).toBe(19_000_000);
  });

  it("suggests half, rounded up to ₦500, at least ₦1,000", () => {
    expect(suggestDeposit(19_000_000)).toBe(9_500_000);
    expect(suggestDeposit(150_100)).toBe(100_000);
    expect(suggestDeposit(50_000)).toBe(0);
  });

  it("checks what save_quote() checks", () => {
    expect(quoteProblem(base, now)).toBeNull();
    expect(quoteProblem({ ...base, phone: "0803" }, now)).toBe("bad_phone");
    expect(quoteProblem({ ...base, startsAt: "2026-12-01T05:00:00Z" }, now)).toBe("bad_time");
    expect(quoteProblem({ ...base, lines: [{ label: "", kobo: 500_000 }] }, now)).toBe("bad_lines");
    expect(quoteProblem({ ...base, depositKobo: 50_000 }, now)).toBe("bad_deposit");
    expect(quoteProblem({ ...base, depositKobo: 30_000_000 }, now)).toBe("bad_deposit");
    expect(quoteProblem({ ...base, depositKobo: 0 }, now)).toBeNull();
  });

  it("writes the owner's message with the link last", () => {
    const m = quoteMessage("Glow Studio", { ...base, totalKobo: 19_000_000, validUntil: "2026-12-26T10:00:00Z", token: "abc" });
    expect(m).toContain("Hi Ada, it's Glow Studio. Here's your price for your wedding makeup on Sun 14 Feb: ₦190,000.");
    expect(m).toContain("To hold the date, pay ₦100,000.");
    expect(m).toMatch(/usetikka\.com\/qt\/abc$/);
    expect(m).not.toMatch(/win|lucky|reward/i);
  });

  it("keeps the rest in parts, and says so in the message", () => {
    const parts = [{ kobo: 4_500_000, due: "2027-01-15" }, { kobo: 4_500_000, due: "2027-02-07" }];
    expect(quoteProblem({ ...base, parts }, now)).toBeNull();
    expect(quoteProblem({ ...base, parts: parts.slice(1) }, now)).toBe("bad_parts");
    const m = quoteMessage("Glow Studio", { ...base, parts, totalKobo: 19_000_000, validUntil: "2026-12-26T10:00:00Z", token: "abc" });
    expect(m).toContain("To hold the date, pay ₦100,000. Then ₦45,000 by Fri 15 Jan and ₦45,000 by Sun 7 Feb.");
  });

  it("says when", () => {
    expect(quoteWhen({ startsAt: "2027-02-14T05:00:00Z", wholeDay: true })).toBe("Sun 14 Feb, from 6:00am");
  });

  it("puts quotes that need the owner first", () => {
    const q = (id: string, status: Quote["status"], createdAt: string) => ({ id, status, createdAt }) as Quote;
    const list = sortQuotes([q("a", "booked", "2026-12-18"), q("b", "waiting", "2026-12-17"), q("c", "paying", "2026-12-10"), q("d", "waiting", "2026-12-19")]);
    expect(list.map((x) => x.id)).toEqual(["c", "d", "b", "a"]);
  });
});
