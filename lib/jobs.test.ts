import { describe, expect, it } from "vitest";
import { jobs, jobsSummary, openOn, owedText, tomorrowText, type JobsInput } from "./jobs";
import type { FollowUp } from "./follow-up";

// Saturday 19 Dec 2026, 10:00 WAT.
const now = new Date("2026-12-19T09:00:00Z");
const base: JobsInput = {
  now,
  businessName: "Glow Studio",
  link: "https://usetikka.com/glow",
  payments: 0,
  owed: [],
  tomorrow: [],
  tikkas: [],
  followUps: [],
  tomorrowCount: 1,
  canBook: true,
  marks: [],
};
const fu = (over: Partial<FollowUp> = {}): FollowUp => ({
  phone: "+2348030000009",
  clientKey: "p:+2348030000009",
  name: "Kemi Ade",
  kind: "due",
  ref: "2026-11-01",
  why: "Due back · knotless braids 7 weeks ago",
  message: "Hi Kemi, …",
  also: [],
  ...over,
});

describe("jobs", () => {
  it("puts money first, then reminders, Tikkas ending, follow-ups and a free day", () => {
    const list = jobs({
      ...base,
      payments: 2,
      owed: [{ saleId: "s1", phone: "+2348030000001", name: "Bisi Ola", item: "Knotless braids", owedKobo: 600000, at: "2026-12-14T12:00:00Z", linkWaiting: false }],
      tomorrow: [{ bookingId: "b1", phone: "+2348030000002", name: "Tolu", service: "Soft glam", startsAt: "2026-12-20T09:00:00Z", token: "tok", leftKobo: 0 }],
      tikkas: [{ key: "k1", phone: "+2348030000003", name: "Ada", reward: "Free hair wash" }],
      followUps: [fu()],
      tomorrowCount: 0,
    });
    expect(list.map((j) => j.kind)).toEqual(["payments", "owed", "tomorrow", "tikka", "follow_up", "quiet"]);
    expect(list[0]).toMatchObject({ title: "Check 2 payments", href: "/app/check-payments" });
    expect(list[1]).toMatchObject({ title: "Remind Bisi about ₦6,000", mark: { via: "job", kind: "owed", ref: "s1" } });
    expect(list[2].message).toContain("tomorrow at 10:00");
    expect(list[2].message).toContain("https://usetikka.com/bk/tok");
    expect(list[3].message).toContain("ends today");
  });

  it("leaves out today's balances, ones with a payment link waiting, and rests a sent reminder for 3 days", () => {
    const owed = [
      { saleId: "today", phone: "+2348030000001", name: "A", item: "Wash", owedKobo: 100000, at: "2026-12-19T08:00:00Z", linkWaiting: false },
      { saleId: "link", phone: "+2348030000001", name: "B", item: "Wash", owedKobo: 100000, at: "2026-12-10T08:00:00Z", linkWaiting: true },
      { saleId: "sent", phone: "+2348030000001", name: "C", item: "Wash", owedKobo: 100000, at: "2026-12-10T08:00:00Z", linkWaiting: false },
      { saleId: "old", phone: "+2348030000001", name: "D", item: "Wash", owedKobo: 100000, at: "2026-12-10T08:00:00Z", linkWaiting: false },
    ];
    const marks = [
      { kind: "owed", ref: "sent", skipped: false, at: "2026-12-17T09:00:00Z" },
      { kind: "owed", ref: "old", skipped: false, at: "2026-12-15T09:00:00Z" },
    ];
    expect(jobs({ ...base, owed, marks }).map((j) => j.id)).toEqual(["owed:old"]);
  });

  it("reminds about tomorrow once, and only for tomorrow", () => {
    const tomorrow = [
      { bookingId: "b1", phone: "+2348030000002", name: "Tolu", service: "Soft glam", startsAt: "2026-12-20T09:00:00Z", leftKobo: 500000 },
      { bookingId: "b2", phone: "+2348030000002", name: "Tolu", service: "Soft glam", startsAt: "2026-12-21T09:00:00Z", leftKobo: 0 },
      { bookingId: "b3", phone: "+2348030000004", name: "Sade", service: "Lashes", startsAt: "2026-12-20T07:00:00Z", leftKobo: 0 },
    ];
    const list = jobs({ ...base, tomorrow, marks: [{ kind: "tomorrow", ref: "b3", skipped: true, at: "2026-12-19T08:00:00Z" }] });
    expect(list.map((j) => j.id)).toEqual(["tomorrow:b1"]);
    expect(list[0].message).toContain("₦5,000 to pay on the day");
  });

  it("asks each person once: a follow-up for someone already on the list is left out", () => {
    const list = jobs({
      ...base,
      owed: [{ saleId: "s1", phone: "+2348030000009", name: "Kemi", item: "Wash", owedKobo: 100000, at: "2026-12-10T08:00:00Z", linkWaiting: false }],
      followUps: [fu(), fu({ phone: "+2348030000010", clientKey: "p:2", name: "Lola" })],
    });
    expect(list.map((j) => j.title)).toEqual(["Remind Kemi about ₦1,000", "Message Lola"]);
  });

  it("sends the loyalty card from Who to message, where it's made", () => {
    const [j] = jobs({ ...base, followUps: [fu({ kind: "card", message: "" })] });
    expect(j).toMatchObject({ title: "Send Kemi their loyalty card", href: "/app/follow-up", mark: undefined });
  });

  it("offers to fill tomorrow only when it's open, bookable, empty and not done", () => {
    const sunday = { weekdays: { open: true, from: "09:00", to: "18:00" }, saturday: { open: true, from: "09:00", to: "18:00" }, sunday: { open: false, from: "09:00", to: "18:00" } };
    expect(jobs({ ...base, tomorrowCount: 0 }).map((j) => j.kind)).toEqual(["quiet"]);
    expect(jobs({ ...base, tomorrowCount: 0, hours: sunday })).toEqual([]); // tomorrow is Sunday, closed
    expect(jobs({ ...base, tomorrowCount: 0, canBook: false })).toEqual([]);
    expect(jobs({ ...base, tomorrowCount: 0, marks: [{ kind: "quiet", ref: "2026-12-20", skipped: true, at: now.toISOString() }] })).toEqual([]);
  });

  it("never jobs a client without a number", () => {
    const list = jobs({
      ...base,
      owed: [{ saleId: "s1", name: "Walk-in", item: "Wash", owedKobo: 100000, at: "2026-12-10T08:00:00Z", linkWaiting: false }],
      tomorrow: [{ bookingId: "b1", name: "Tolu", service: "Soft glam", startsAt: "2026-12-20T09:00:00Z", leftKobo: 0 }],
      tikkas: [{ key: "k", name: "Ada", reward: "Free wash" }],
    });
    expect(list).toEqual([]);
  });
});

describe("words", () => {
  it("talks like the owner, with one question", () => {
    expect(owedText({ name: "Bisi Ola", business: "Glow Studio", owedKobo: 600000, item: "Knotless braids" })).toBe(
      "Hi Bisi, it's Glow Studio. Just a reminder about the ₦6,000 left from your knotless braids. Can you send it today by transfer?",
    );
    expect(tomorrowText({ name: "Tolu", business: "Glow Studio", service: "Soft glam", startsAt: "2026-12-20T09:00:00Z", leftKobo: 0 })).toBe(
      "Hi Tolu, it's Glow Studio. You're booked for soft glam tomorrow at 10:00am. Still good for you?",
    );
  });

  it("sums the list up", () => {
    expect(jobsSummary([])).toBe("You're all caught up.");
    const list = jobs({
      ...base,
      payments: 1,
      tomorrow: [{ bookingId: "b1", phone: "+2348030000002", name: "Tolu", service: "Soft glam", startsAt: "2026-12-20T09:00:00Z", leftKobo: 0 }],
      followUps: [fu()],
    });
    expect(jobsSummary(list)).toBe("1 payment check, 1 reminder and 1 message");
  });

  it("uses no gambling words", () => {
    const all = JSON.stringify(jobs({ ...base, payments: 1, tikkas: [{ key: "k", phone: "+2348030000003", name: "Ada", reward: "Free wash" }], tomorrowCount: 0 }));
    expect(all).not.toMatch(/\b(win|winner|luck|lucky|jackpot|odds|bet|stake|lottery|raffle)\b/i);
  });

  it("knows which days are open", () => {
    expect(openOn(undefined, "2026-12-20")).toBe(true);
  });
});

describe("setup jobs on Things to do", () => {
  const setup = { count: 4, first: "Add photos of your work", assistant: "Ada", ask: "Help me set things up" };
  it("comes last, opens the assistant, and rests for the week once taken off", () => {
    const list = jobs({ ...base, setup });
    expect(list.at(-1)).toMatchObject({ kind: "setup", ask: setup.ask, action: "Start" });
    expect(list.at(-1)!.detail).toContain("Ada");
    const { kind, ref } = list.at(-1)!.mark!;
    expect(jobs({ ...base, setup, marks: [{ kind, ref: ref, skipped: true, at: now.toISOString() }] }).some((j) => j.kind === "setup")).toBe(false);
    expect(jobs(base).some((j) => j.kind === "setup")).toBe(false);
  });
});

describe("quote requests on Things to do", () => {
  it("is one job after payments, counted per person in the summary", () => {
    const list = jobs({ ...base, payments: 1, quoteRequests: [{ name: "Ada Obi", service: "Bridal makeup" }, { name: "Bisi", service: "Gele" }] });
    expect(list.map((j) => j.kind)).toEqual(["payments", "quotes"]);
    expect(list[1].title).toBe("2 people want a quote");
    expect(list[1].href).toBe("/app/quotes");
    expect(jobsSummary(list)).toBe("1 payment check and 2 quotes to send");
  });
  it("names one person", () => {
    const [j] = jobs({ ...base, quoteRequests: [{ name: "Ada Obi", service: "Bridal makeup" }] });
    expect(j.title).toBe("Ada wants a quote");
    expect(j.detail).toBe("Bridal makeup");
  });
});

describe("today's status (Tikka Plus)", () => {
  const now = new Date("2026-12-23T08:00:00+01:00");
  const base = { now, businessName: "Glow", link: "x", payments: 0, owed: [], tomorrow: [], tikkas: [], followUps: [], tomorrowCount: 0, canBook: true, marks: [] };
  it("is a job once a day, and takes the place of 'nothing booked tomorrow'", () => {
    const list = jobs({ ...base, status: { title: "Ada's review" } });
    expect(list.map((j) => [j.kind, j.title])).toEqual([["status", "Today's status is ready"]]);
    expect(list[0].href).toBe("/app/posts#today");
    expect(jobs({ ...base, status: { title: "x" }, marks: [{ kind: "status", ref: "2026-12-23", skipped: false, at: now.toISOString() }] })).toEqual([]);
    expect(jobs({ ...base, status: null }).map((j) => j.kind)).toEqual(["quiet"]);
    expect(jobsSummary(list)).toBe("1 status to post");
  });
});

describe("didn't finish booking", () => {
  it("comes before balances and is free for everyone", () => {
    const list = jobs({
      ...base,
      owed: [{ saleId: "s1", phone: "+2348030000001", name: "Bisi", item: "Braids", owedKobo: 600000, at: "2026-01-01T12:00:00Z", linkWaiting: false }],
      followUps: [fu(), fu({ kind: "started", ref: "st1", clientKey: null, name: "Ada", phone: "+2348030000099", why: "Wanted Gel X nails" })],
    });
    expect(list.map((j) => j.kind)).toEqual(["started", "owed", "follow_up"]);
    expect(list[0]).toMatchObject({ title: "Ada didn't finish booking", free: true, mark: { via: "follow_up", kind: "started", ref: "st1" } });
    expect(list[2].free).toBeUndefined();
  });
});

describe("last month's report", () => {
  const report = { month: "2026-12", name: "December", line: "14 clients came in, 5 of them new", full: true };
  it("doesn't promise Free the whole report", () => {
    expect(jobs({ ...base, report: { ...report, full: false } }).find((x) => x.kind === "report")?.title).toBe("Your December in numbers");
  });
  it("shows for everyone until it's opened", () => {
    const j = jobs({ ...base, report }).find((x) => x.kind === "report");
    expect(j).toMatchObject({ title: "Your December report is ready", detail: report.line, free: true, href: "/app/report?m=2026-12" });
    expect(jobs({ ...base, report, marks: [{ kind: "report", ref: "2026-12", skipped: false, at: "2027-01-01T10:00:00Z" }] }).some((x) => x.kind === "report")).toBe(false);
  });
});
