import { describe, expect, it } from "vitest";
import type { Booking } from "./bookings";
import { buildClients } from "./clients";
import { byStage, clientStage, stageAction, stageWhy } from "./client-stages";
import type { Sale } from "./ledger";

const now = new Date("2026-11-25T15:00:00Z");
const booking = (id: string, phone: string, name: string, startsAt: string, status: Booking["status"], extra: Partial<Booking> = {}): Booking => ({
  id, service: "Knotless braids", minutes: 360, startsAt, endsAt: startsAt, firstName: name, phone, source: "page", status, code: "BK-X", moved: false, createdAt: startsAt, priceKobo: 2_650_000, viewToken: `tok-${id}`, ...extra,
});
const cash = (id: string, phone: string, name: string, at: string, total: number, paid = total): Sale => ({ id, at, name, phone, item: "Silk press", totalKobo: total, payments: paid ? [{ at, kobo: paid, method: "cash" }] : [] });
const ctx = { business: "Glow Studio", link: "https://usetikka.com/glow" };

function book() {
  return buildClients({
    bookings: [
      // Ada: came, then booked again, and still owes from a sale: money first.
      booking("b1", "+2348031110001", "Ada", "2026-11-20T09:00:00Z", "arrived"),
      booking("b2", "+2348031110001", "Ada", "2026-11-28T09:00:00Z", "booked"),
      // Bisi: booked ahead.
      booking("b3", "+2348031110002", "Bisi", "2026-11-27T09:00:00Z", "booked"),
      // Chi: didn't come.
      booking("b4", "+2348031110003", "Chi", "2026-11-21T09:00:00Z", "no_show"),
      // Dayo: came 5 days ago, once.
      booking("b5", "+2348031110004", "Dayo", "2026-11-20T09:00:00Z", "arrived"),
    ],
    sales: [
      cash("s1", "+2348031110001", "Ada", "2026-11-22T10:00:00Z", 600_000, 400_000),
      // Efe: three visits, the last a week ago.
      cash("s2", "+2348031110005", "Efe", "2026-09-01T10:00:00Z", 500_000),
      cash("s3", "+2348031110005", "Efe", "2026-10-10T10:00:00Z", 500_000),
      cash("s4", "+2348031110005", "Efe", "2026-11-18T10:00:00Z", 500_000),
      // Funmi: last came in August.
      cash("s5", "+2348031110006", "Funmi", "2026-08-01T10:00:00Z", 500_000),
    ],
    claims: [
      // Gbemi: a Tikka still to use.
      { id: "c1", name: "Gbemi", phone: "+2348031110007", reward: "Free wash", claimedAt: "2026-11-24T10:00:00Z", expiresAt: "2026-12-01T10:00:00Z" },
    ],
    notes: {},
    now,
  });
}

describe("customer stages", () => {
  it("puts everyone in one stage, the most pressing first", () => {
    const clients = book();
    const stage = (n: string) => clientStage(clients.find((c) => c.name === n)!, now);
    expect(stage("Ada")).toBe("owes");
    expect(stage("Bisi")).toBe("coming");
    expect(stage("Chi")).toBe("new");
    expect(stage("Gbemi")).toBe("new");
    expect(stage("Dayo")).toBe("came");
    expect(stage("Efe")).toBe("regular");
    expect(stage("Funmi")).toBe("away");
    const s = byStage(clients, now);
    expect(Object.values(s).flat()).toHaveLength(clients.length);
    // The one with a Tikka to use comes first in New.
    expect(s.new.map((c) => c.name)).toEqual(["Gbemi", "Chi"]);
  });

  it("says why, in a few words", () => {
    const clients = book();
    const why = (n: string) => {
      const c = clients.find((x) => x.name === n)!;
      return stageWhy(c, clientStage(c, now), now);
    };
    expect(why("Ada")).toBe("Owes ₦2,000 for Silk press");
    expect(why("Bisi")).toBe("Knotless braids · in 2 days");
    expect(why("Chi")).toBe("Didn't come to their booking 4 days ago");
    expect(why("Gbemi")).toBe("Tikka: Free wash · Use by Tue 1 Dec");
    expect(why("Efe")).toBe("3 visits · last came 7 days ago");
    expect(why("Funmi")).toMatch(/^Last came 4 months ago/);
  });

  it("gives each stage its next thing to do", () => {
    const clients = book();
    const act = (n: string) => {
      const c = clients.find((x) => x.name === n)!;
      return stageAction(c, clientStage(c, now), ctx, now);
    };
    expect(act("Ada")).toMatchObject({ kind: "whatsapp", label: "Remind" });
    expect(act("Bisi")).toMatchObject({ kind: "whatsapp", label: "Send pass" });
    const pass = act("Bisi");
    expect(pass?.kind === "whatsapp" ? pass.text : "").toContain("tok-b3");
    expect(act("Gbemi")).toEqual({ kind: "link", label: "Book them in", href: "/app/bookings?for=%2B2348031110007" });
    expect(act("Dayo")).toMatchObject({ kind: "whatsapp", label: "Ask for a review" });
    expect(act("Efe")).toMatchObject({ kind: "link", label: "Book again" });
    expect(act("Funmi")).toMatchObject({ kind: "whatsapp", label: "Message" });
  });

  it("asks for a review only soon after a booked visit, and needs a number to message", () => {
    const late = new Date("2026-12-10T15:00:00Z");
    const [dayo] = buildClients({ bookings: [booking("b5", "+2348031110004", "Dayo", "2026-11-20T09:00:00Z", "arrived")], sales: [], claims: [], notes: {}, now: late });
    expect(stageAction(dayo, clientStage(dayo, late), ctx, late)).toMatchObject({ label: "Book again" });
    const [walkIn] = buildClients({ bookings: [], sales: [{ ...cash("s", "", "Ngozi", "2026-08-01T10:00:00Z", 500_000), phone: undefined }], claims: [], notes: {}, now });
    expect(clientStage(walkIn, now)).toBe("away");
    expect(stageAction(walkIn, "away", ctx, now)).toBeNull();
  });
});
