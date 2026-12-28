import { describe, expect, it } from "vitest";
import type { GalleryFolder } from "./client-files-data";
import { daysToDeletion, deletedOn, filesWarning, folderState, galleryClients, galleryView } from "./gallery";

const now = new Date("2027-01-04T10:00:00Z");
const f = (x: Partial<GalleryFolder>): GalleryFolder => ({ id: "a", bookingId: "b", name: "Bisi", service: "Glam", startsAt: "2027-01-02T10:00:00Z", online: true, kept: true, count: 3, bytes: 100, ...x });
const sent = { sentAt: "2027-01-02T10:00:00Z", endsAt: "2027-01-16T23:00:00Z" };

describe("the gallery", () => {
  it("says where each folder stands", () => {
    expect(folderState(f({}), now)).toBe("Not sent yet");
    expect(folderState(f(sent), now)).toBe("Sent · 12 days left");
    expect(folderState(f({ ...sent, downloadedAt: "2027-01-03T10:00:00Z" }), now)).toBe("Sent · they saved them");
    expect(folderState(f({ ...sent, endsAt: "2027-01-03T10:00:00Z" }), now)).toBe("Sent 2 Jan");
  });
  it("shows one row per client, by number, with the name the owner uses", () => {
    const rows = galleryClients([f({ id: "new", phone: "+1" }), f({ id: "x", name: "Bisi" }), f({ id: "old", phone: "+1", cover: "c", ...sent })], { "+1": "Bisi Ade" }, now);
    expect(rows.map((r) => [r.id, r.name, r.count, r.bytes, r.cover, r.state])).toEqual([
      ["new", "Bisi Ade", 6, 200, "c", "Sent · 12 days left"],
      ["x", "Bisi", 3, 100, undefined, "Not sent yet"],
    ]);
  });
  it("finds who hasn't been sent theirs, and what clients saved, biggest first", () => {
    const got = { ...sent, downloadedAt: "2027-01-03T10:00:00Z" };
    const rows = galleryClients([f({ id: "a1", phone: "+1" }), f({ id: "b1", phone: "+2", ...got, bytes: 50 }), f({ id: "a2", phone: "+1", ...got, bytes: 80 }), f({ id: "a3", phone: "+1", ...got, bytes: 90 }), f({ id: "c1", phone: "+3", ...sent })], {}, now);
    expect(galleryView(rows, "unsent").map((r) => r.unsent)).toEqual(["a1"]);
    expect(galleryView(rows, "space").map((r) => r.saved)).toEqual([{ id: "a3", bytes: 170 }, { id: "b1", bytes: 50 }]);
    expect(galleryView(rows, "all")).toHaveLength(3);
  });
  it("counts down to the day the files go, Nigerian time", () => {
    expect(deletedOn("2027-01-27")).toBe("Wednesday 27 January");
    expect(daysToDeletion("2027-01-27", new Date("2027-01-26T22:59:00Z"))).toBe(1);
    expect(daysToDeletion("2027-01-27", new Date("2027-01-26T23:30:00Z"))).toBe(0);
  });
  it("warns in plain words, always with the date", () => {
    const at = (iso: string) => filesWarning({ endsOn: "2027-01-31", files: 14, business: "Glow" }, new Date(iso));
    expect(at("2027-01-01T07:00:00Z").title).toBe("You have 30 days to keep your files");
    expect(at("2027-01-16T07:00:00Z").title).toBe("You have 15 days to keep your files");
    expect(at("2027-01-24T07:00:00Z").title).toBe("One week left to keep your files");
    expect(at("2027-01-30T07:00:00Z").title).toBe("Your files will be deleted tomorrow");
    expect(at("2027-01-30T07:00:00Z").body).toBe("Glow has 14 files in the gallery and your plan has ended. Renew, or save them to your phone, before Sunday 31 January. After that they're gone for good.");
  });
});
