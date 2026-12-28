import { describe, expect, it } from "vitest";
import {
  slotMessage,
  emptyStretches,
  fillSlots,
  gapLabel,
  moveBooking,
  recordPayment,
  replyFor,
  savedAnswers,
  sparkLocked,
  sparkAnswer,
  sparkBrief,
  whoOwes,
  type SparkFacts,
} from "./spark";

// Thursday 17 Dec 2026, 8:00am WAT.
const NOW = "2026-12-17T07:00:00Z";
const at = (day: string, hhmm: string) =>
  new Date(`${day}T${hhmm}:00+01:00`).toISOString();

const facts = (over: Partial<SparkFacts> = {}): SparkFacts => ({
  business: "Toyin's Touch",
  owner: "Toyin",
  link: "usetikka.com/toyin",
  now: NOW,
  hours: {
    weekdays: { open: true, from: "09:00", to: "18:00" },
    saturday: { open: true, from: "10:00", to: "16:00" },
    sunday: { open: false, from: "", to: "" },
  },
  services: [
    { name: "Knotless braids", price: "₦25,000", minutes: 240 },
    { name: "Silk press", price: "₦12,000", minutes: 90 },
  ],
  bookings: [
    {
      id: "b1",
      name: "Ada Obi",
      phone: "08031110001",
      service: "Silk press",
      startsAt: at("2026-12-17", "09:00"),
      endsAt: at("2026-12-17", "18:00"),
      status: "booked",
      leftKobo: 600_000,
    },
    {
      id: "b2",
      name: "Tola",
      phone: "08031110002",
      service: "Knotless braids",
      startsAt: at("2026-12-18", "09:00"),
      endsAt: at("2026-12-18", "13:00"),
      status: "booked",
      leftKobo: 0,
      token: "tok",
    },
  ],
  owed: [
    {
      name: "Bisi",
      phone: "08031110003",
      item: "Knotless braids",
      owedKobo: 1_000_000,
      at: at("2026-12-15", "10:00"),
    },
  ],
  people: [
    {
      name: "Kemi",
      phone: "08031110004",
      why: "Due back · knotless 6 weeks ago",
      rank: 1,
    },
    {
      name: "Ngozi",
      phone: "08031110005",
      why: "Hasn't used their Tikka · Free edge tidy",
      rank: 2,
      ask: { words: "You still have a free edge tidy with us.", until: "2026-12-20", tikka: "tok1" },
    },
  ],
  money: {
    monthInKobo: 40_000_000,
    monthSpentKobo: 10_000_000,
    lastMonthInKobo: 30_000_000,
    weekInKobo: 8_000_000,
  },
  ...over,
});

describe("emptyStretches", () => {
  it("finds what's left of the open hours after the bookings", () => {
    const g = emptyStretches(facts());
    // Thursday is full (9 to 6); Friday after Tola's braids; Saturday whole day; Sunday closed.
    expect(g.map((x) => gapLabel(x, "2026-12-17"))).toEqual([
      "Tomorrow 1pm–6pm",
      "Saturday 10am–4pm",
    ]);
  });
});

describe("the brief and the lists", () => {
  it("says today's first appointment, who owes and the next empty stretch", () => {
    const b = sparkBrief(facts());
    expect(b.text).toContain("Good morning, Toyin.");
    expect(b.text).toContain("1 appointment today, first Ada at 9am.");
    expect(b.text).toContain("1 person owes you ₦10,000.");
    expect(b.text).toContain("Tomorrow 1pm–6pm is empty");
  });

  it("writes a reminder for each person who owes", () => {
    const r = whoOwes(facts());
    const card = r.cards[0];
    expect(card.kind === "people" && card.rows[0].message).toContain(
      "₦10,000 left",
    );
  });

  it("picks people for each empty stretch, with the offer only they would get", () => {
    const r = fillSlots(facts());
    const first = r.cards[0];
    expect(first.kind).toBe("gap");
    if (first.kind !== "gap") return;
    expect(first.title).toBe("Tomorrow 1pm–6pm is empty");
    expect(first.rows.map((x) => x.name)).toEqual(["Kemi", "Ngozi"]);
    expect(first.rows[1].message).toContain(
      "You still have a free edge tidy with us. I have tomorrow at 1pm free.",
    );
    expect(first.rows[1].message).toContain("usetikka.com/toyin?tikka=tok1");
  });

  it("never promises a reward for a time after it runs out", () => {
    const f = facts();
    f.people = [{ ...f.people[1], ask: { words: "You still have a free edge tidy with us.", until: "2026-12-17", tikka: "tok1" } }];
    const c = fillSlots(f).cards[0];
    const m = c.kind === "gap" ? c.rows[0].message! : "";
    expect(m).toContain("I have tomorrow at 1pm free.");
    expect(m).not.toContain("edge tidy");
    expect(m).not.toContain("tok1");
  });
});

describe("a birthday reward and a free time", () => {
  it("is only promised for a time it's good on", () => {
    const at = (day: string) => slotMessage({ name: "Ada", why: "", rank: 0, ask: { words: "Lashes saved for you.", early: "Your birthday is coming up.", from: "2026-12-20", until: "2026-12-20" } }, { day, from: 600, to: 720 } as Parameters<typeof slotMessage>[1], { business: "Glow", link: "l", now: "2026-12-17T09:00:00Z" } as Parameters<typeof slotMessage>[2]);
    expect(at("2026-12-19")).toContain("Your birthday is coming up. I have");
    expect(at("2026-12-20")).toContain("Lashes saved for you. I have");
    expect(at("2026-12-21")).not.toContain("saved");
  });
});

describe("doing things by asking", () => {
  it("records a payment only as a card to approve", () => {
    const r = recordPayment("Bisi paid 6k cash", facts());
    expect(r?.cards[0]).toMatchObject({
      kind: "approve",
      title: "Record Bisi's payment",
    });
    expect(r?.cards[0].kind === "approve" && r.cards[0].lines).toContain(
      "₦4,000 still left after this",
    );
  });

  it("never takes a transfer on trust: the owner checks their bank app", () => {
    expect(recordPayment("Bisi sent ₦10,000", facts())?.text).toContain(
      "Check your bank app",
    );
  });

  it("moves a booking and warns about a clash", () => {
    // Already booked for that very time: it says so and asks, with nothing to approve.
    expect(moveBooking("Move Tola to 9am tomorrow", facts())).toMatchObject({ cards: [], asked: { id: "b2" } });
    const r = moveBooking("Move Tola to 10am tomorrow", facts());
    expect(r?.cards[0]).toMatchObject({
      kind: "approve",
      title: "Move Tola's Knotless braids",
    });
    expect(moveBooking("move tola to 3pm today", facts())?.text).toContain(
      "Ada is booked then",
    );
  });
});

describe("Reply for me", () => {
  it("answers with the real price and free times on the day they asked", () => {
    const r = replyFor(
      "Hi, how much for knotless? Are you free Saturday?",
      facts(),
    );
    const d = r.cards[0];
    expect(d.kind === "draft" && d.text).toContain(
      "Knotless braids is ₦25,000 and takes about 4 hours.",
    );
    expect(d.kind === "draft" && d.text).toContain("I'm free Saturday at 10am");
  });

  it("routes a pasted question to Reply for me", () => {
    expect(
      sparkAnswer("Hi, how much is silk press?", facts()).cards[0].kind,
    ).toBe("draft");
    expect(sparkAnswer("something odd", facts()).text).toContain(
      "can't do that one yet",
    );
  });
});

describe("Spark for real (22 Dec 2026)", () => {
  it("an approved payment goes onto the right bill", () => {
    const owes = recordPayment("Bisi paid 5k cash", facts({ owed: [{ ...facts().owed[0], saleId: "s1" }] }))!;
    expect(owes.cards[0]).toMatchObject({ kind: "approve", act: { kind: "pay_sale", saleId: "s1", kobo: 500_000, method: "cash" } });
    const booked = recordPayment("Ada paid 6000 transfer", facts())!;
    expect(booked.cards[0]).toMatchObject({ act: { kind: "pay_booking", bookingId: "b1", kobo: 600_000, method: "transfer" } });
  });

  it("a move carries the new time and a message to tell them", () => {
    const r = moveBooking("Move Tola to 3pm", facts())!;
    const c = r.cards[0] as Extract<(typeof r.cards)[number], { kind: "approve" }>;
    expect(c.act).toMatchObject({ kind: "move", bookingId: "b2", startsAt: new Date(at("2026-12-18", "15:00")).toISOString() });
    expect(c.tell?.text).toContain("3pm");
  });

  it("blocking an afternoon covers 12pm to 5pm", () => {
    const r = sparkAnswer("Block Friday afternoon", facts());
    const c = r.cards[0] as Extract<(typeof r.cards)[number], { kind: "approve" }>;
    expect(c.act).toEqual({ kind: "block", startsAt: at("2026-12-18", "12:00"), endsAt: at("2026-12-18", "17:00"), note: "Blocked with Spark" });
  });

  it("saved answers use their prices, free times, place, and their own answers first", () => {
    const r = savedAnswers(facts({ place: "Lekki, Lagos", saved: [{ id: "r1", title: "Home service", body: "Yes! Book here: {link}" }] }));
    const drafts = r.cards.filter((c) => c.kind === "draft") as Extract<(typeof r.cards)[number], { kind: "draft" }>[];
    expect(drafts[0]).toMatchObject({ title: "Home service", text: "Yes! Book here: usetikka.com/toyin", saved: { id: "r1" } });
    expect(drafts.find((d) => d.title === "Your prices")?.text).toContain("Knotless braids: ₦25,000 (4 hours)");
    expect(drafts.find((d) => d.title === "Free times this week")?.text).toContain("• Tomorrow: 1pm, 3pm, 5pm");
    expect(drafts.find((d) => d.title === "Where you are")?.text).toContain("Lekki, Lagos");
    expect(sparkAnswer("Saved answers", facts()).cards.length).toBeGreaterThan(2);
  });

  it("without Tikka Plus: counts only, never a name or number", () => {
    const r = sparkLocked(facts());
    expect(r.text).toContain("1 appointment today");
    expect(r.text).toContain("₦10,000 owed");
    expect(r.text).not.toMatch(/Ada|Bisi|Kemi|Ngozi/);
    expect(JSON.stringify(r)).not.toContain("0803");
    expect(r.cards[0].kind).toBe("plus");
  });
});

describe("best days and filling one day", () => {
  const facts = { business: "Glow", owner: "Funmi", link: "usetikka.com/glow", now: "2026-12-23T08:00:00Z", services: [], bookings: [], owed: [], people: [], money: { monthInKobo: 0, monthSpentKobo: 0, lastMonthInKobo: 0, weekInKobo: 0 } } as unknown as SparkFacts;
  it("fills only the day asked for", () => {
    const r = sparkAnswer("Fill my Tuesday", facts);
    expect(r.cards).toHaveLength(1);
    expect(r.cards[0]).toMatchObject({ kind: "gap", title: expect.stringContaining("Tuesday") });
    expect(sparkAnswer("Fill my empty slots", facts).text).toContain("next 3 days");
  });
  it("says so when it can't tell the best days yet", () => {
    expect(sparkAnswer("Which are my best days?", facts).text).toMatch(/can't tell yet/);
  });
});
