import { describe, expect, it } from "vitest";
import { askCustomerMessage, askPassMessage, linkLabel, owedLine, passAlertText, passJobs, passLine, passMoney, passOwed, workLink, type JobPass, type PassState } from "./pass-job";

const now = new Date("2027-02-01T09:00:00Z");
const pass = (state: PassState, x: Partial<JobPass> = {}): JobPass => ({
  id: "p", bookingId: "b", memberId: "m", name: "Ada Obi", does: "Makeup", phone: "+2348030000001", percent: 10, token: "t", onTikka: false, state,
  firstName: "Bisi", customerPhone: "+2348030000002", service: "Bridal makeup", startsAt: "2027-02-13T06:00:00Z", wholeDay: true, viewToken: "v", ...passMoney(10_000_000, 3_000_000, 10), ...x,
});

describe("the money", () => {
  it("₦100,000 with ₦30,000 paid at 10%: keep ₦10,000, send ₦20,000, the customer pays ₦70,000", () => {
    expect(passMoney(10_000_000, 3_000_000, 10)).toEqual({ totalKobo: 10_000_000, paidKobo: 3_000_000, shareKobo: 1_000_000, owedKobo: 2_000_000, leftKobo: 7_000_000 });
  });
  it("nothing paid: the new person owes the share; 0% passes it all on", () => {
    expect(passMoney(5_000_000, 0, 15).owedKobo).toBe(-750_000);
    expect(passMoney(5_000_000, 2_000_000, 0).owedKobo).toBe(2_000_000);
    expect(passMoney(1_234_500, 0, 5).shareKobo % 100).toBe(0);
  });
  it("in the owner's words", () => {
    expect(owedLine(pass("moved"))).toBe("You send Ada ₦20,000");
    expect(owedLine(pass("moved", { owedKobo: -750_000 }))).toBe("Ada sends you ₦7,500");
    expect(owedLine(pass("moved", { owedKobo: 0 }))).toBe("Nothing to send each other");
  });
});

describe("where their work is", () => {
  it("takes a handle or a link", () => {
    expect(workLink("@ada.glam")).toBe("https://instagram.com/ada.glam");
    expect(workLink("adaglam")).toBe("https://instagram.com/adaglam");
    expect(workLink("instagram.com/adaglam")).toBe("https://instagram.com/adaglam");
    expect(workLink("http://adaglam.com")).toBe("https://adaglam.com/");
  });
  it("refuses anything else", () => {
    for (const bad of ["", "my page", "javascript:alert(1)", "https://user:pw@evil.com", "https://localhost"]) expect(workLink(bad)).toBeNull();
  });
  it("reads short", () => {
    expect(linkLabel("https://www.instagram.com/adaglam/?hl=en")).toBe("instagram.com/adaglam");
    expect(linkLabel("https://adaglam.com/")).toBe("adaglam.com");
  });
});

describe("messages", () => {
  it("the first message never says who the customer is", () => {
    const m = askPassMessage("Kemi Glam", pass("new"), "https://x/job/t");
    expect(m).not.toContain("Bisi");
    expect(m).toContain("bridal makeup job on");
  });
  it("the customer hears same time, same price", () => {
    expect(askCustomerMessage("Kemi Glam", pass("accepted"), "u")).toContain("same time, same price");
  });
  it("a push for each answer", () => {
    const v = { businessName: "Kemi Glam", name: "Ada Obi", customer: "Bisi", service: "Bridal makeup", startsAt: "2027-02-13T06:00:00Z" };
    expect(passAlertText({ ...v, state: "accepted" })!.title).toBe("Ada will take it · Kemi Glam");
    expect(passAlertText({ ...v, state: "moved" })!.title).toBe("Bisi is happy with Ada · Kemi Glam");
    expect(passAlertText({ ...v, state: "asked" })).toBeNull();
  });
});

describe("what's next", () => {
  it("says it on the Calendar card, and nothing once it's over", () => {
    expect(passLine(pass("customer"))).toBe("Ada said yes. Waiting for Bisi");
    expect(passLine(pass("off"))).toBeNull();
  });
  it("Things to do: a yes at once, silence after a day, or 3 hours when it's close", () => {
    expect(passJobs([pass("accepted")], now)[0].title).toBe("Ada will take the job");
    expect(passJobs([pass("asked", { askedAt: "2027-02-01T02:00:00Z" })], now)).toEqual([]);
    expect(passJobs([pass("asked", { askedAt: "2027-01-31T02:00:00Z" })], now)).toHaveLength(1);
    expect(passJobs([pass("asked", { askedAt: "2027-02-01T02:00:00Z", startsAt: "2027-02-02T06:00:00Z" })], now)).toHaveLength(1);
  });
  it("sending money on is due at once; asking for a share waits for the day", () => {
    expect(passJobs([pass("moved")], now)[0].title).toBe("Send Ada ₦20,000");
    expect(passJobs([pass("moved", { settledAt: "x" })], now)).toEqual([]);
    const back = { owedKobo: -750_000 };
    expect(passJobs([pass("moved", back)], now)).toEqual([]);
    expect(passJobs([pass("moved", back)], new Date("2027-02-14T09:00:00Z"))[0].title).toBe("Ada owes you ₦7,500");
  });
  it("Money knows what isn't the owner's", () => {
    expect(passOwed([pass("moved"), pass("moved", { id: "q", owedKobo: -5 }), pass("asked")])).toEqual({ kobo: 2_000_000, people: 1, href: "/app/bookings/pass/b" });
  });
});
