import { describe, expect, it } from "vitest";
import {
  emptyStretches,
  fillSlots,
  gapLabel,
  moveBooking,
  recordPayment,
  replyFor,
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
      offer: "free edge tidy",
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
      "Your free edge tidy is still waiting. I have tomorrow at 1pm free.",
    );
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
    const r = moveBooking("Move Tola to 9am tomorrow", facts());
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
