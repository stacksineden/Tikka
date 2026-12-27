import { describe, expect, it } from "vitest";
import { ownWords } from "./own-words";

describe("the owner's own section", () => {
  it("turns typed numbers into points, keeping the words", () => {
    expect(ownWords("1. Payment validates bookings (at least 40% down payment)\n2. Please try not to come late\n3. A 1hr prior notice before a change.")).toEqual({
      intro: null,
      points: [{ text: "Payment validates bookings (at least 40% down payment)" }, { text: "Please try not to come late" }, { text: "A 1hr prior notice before a change." }],
      rest: [],
    });
  });
  it("reads bullets, 1) and tabs, an intro and a last line", () => {
    const w = ownWords("Before you come:\n- Come on time\n• No extra guests\n\nThank you!");
    expect(w).toEqual({ intro: "Before you come:", points: [{ text: "Come on time" }, { text: "No extra guests" }], rest: ["Thank you!"] });
    expect(ownWords("1)\tCome early\n 2)\tBring a photo").points).toEqual([{ text: "Come early" }, { text: "Bring a photo" }]);
  });
  it("picks out the first word when every point has one", () => {
    expect(ownWords("1.\tTalk. Book the free check.\n2.\tPlan. We give you one price.").points).toEqual([
      { lead: "Talk", text: "Book the free check." },
      { lead: "Plan", text: "We give you one price." },
    ]);
  });
  it("leaves ordinary text, prices and times alone", () => {
    expect(ownWords("We use only new blades.\n\n30 minutes late means a new booking.")).toEqual({ intro: "We use only new blades.", points: [], rest: ["30 minutes late means a new booking."] });
    expect(ownWords("10,000 deposit\n2 hours max").points).toEqual([]);
    expect(ownWords("10:30am is the last slot\n9:00am is the first").points).toEqual([]);
    expect(ownWords("2.5 hours for braids\n1.5 hours for wigs").points).toEqual([]);
  });
  it("joins a point that runs onto the next line", () => {
    expect(ownWords("1. Pay the deposit\nto hold your time\n2. Come on time").points).toEqual([{ text: "Pay the deposit to hold your time" }, { text: "Come on time" }]);
  });
});
