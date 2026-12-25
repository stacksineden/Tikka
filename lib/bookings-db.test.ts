import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const row = { id: "b", service: "Wedding makeup", minutes: 180, starts_at: "2027-03-27T05:00:00Z", ends_at: "2027-03-27T08:00:00Z", first_name: "Tomi", source: "owner", status: "booked", code: "BK-4TM9", created_at: "2027-01-09T08:00:00Z" };

describe("a booking from the database", () => {
  it("keeps whether it takes the whole day", async () => {
    const { bookingFrom } = await import("./bookings-db");
    expect(bookingFrom({ ...row, event_day: true }).wholeDay).toBe(true);
    expect(bookingFrom({ ...row, event_day: false }).wholeDay).toBe(false);
  });
});
