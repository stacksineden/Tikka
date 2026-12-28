import { describe, expect, it } from "vitest";
import { changedMessage, daysLeft, deletesAt, deliveryMessage, deliveryState, endingMessage, fileKind, fileSize, filesWord, fitting, lastDay, type Delivery } from "./client-files";

const f = (kind: "photo" | "video", bytes = 1e6) => ({ id: "x", name: "x", kind, bytes, url: "" });
const d: Delivery = { id: "1", name: "Bimpe Ade", what: "Birthday shoot", files: [f("photo"), f("photo"), f("video")], sentAt: "2026-12-25T14:00:00Z" };

describe("sending files", () => {
  it("keeps them to the end of the 14th day, Nigerian time", () => {
    expect(deletesAt(d.sentAt).toISOString()).toBe("2027-01-08T23:00:00.000Z");
    expect(lastDay(d.sentAt)).toBe("Friday 8 January");
    // 00:30 on the 26th in Nigeria is still the 25th in UTC
    expect(lastDay("2026-12-25T23:30:00Z")).toBe("Saturday 9 January");
  });
  it("counts down and then they're gone", () => {
    expect(daysLeft(d.sentAt, new Date(d.sentAt))).toBe(14);
    expect(deliveryState(d, new Date("2027-01-05T22:59:00Z"))).toBe("ready");
    expect(deliveryState(d, new Date("2027-01-06T08:00:00Z"))).toBe("ending");
    expect(daysLeft(d.sentAt, new Date("2027-01-08T08:00:00Z"))).toBe(0);
    expect(deliveryState(d, new Date("2027-01-08T22:59:00Z"))).toBe("ending");
    expect(deliveryState(d, new Date("2027-01-08T23:00:00Z"))).toBe("gone");
    expect(deliveryState({ ...d, endsAt: "2026-12-27T10:00:00Z" }, new Date("2026-12-27T10:00:01Z"))).toBe("gone");
    expect(deliveryState({ ...d, deletedAt: d.sentAt }, new Date(d.sentAt))).toBe("gone");
  });
  it("only takes photos and videos", () => {
    expect([fileKind("image/heic"), fileKind("video/quicktime"), fileKind("application/pdf"), fileKind("")]).toEqual(["photo", "video", null, null]);
  });
  it("says sizes and counts plainly", () => {
    expect([fileSize(400), fileSize(8_400_000), fileSize(1_420_000_000), fileSize(100e9)]).toEqual(["1 KB", "8 MB", "1.4 GB", "100 GB"]);
    expect(filesWord(d.files)).toBe("2 photos and 1 video");
    expect(filesWord([f("photo")])).toBe("1 photo");
  });
  it("stops at the month's room", () => {
    const { fit, left } = fitting([f("video", 3e9), f("video", 9e9), f("photo", 1e6)], 96e9, 100e9);
    expect(fit.map((x) => x.bytes)).toEqual([3e9, 1e6]);
    expect(left).toBe(1);
  });
  it("tells the client the last day, link last", () => {
    expect(deliveryMessage(d, "Imole Studio", "L")).toBe("Hi Bimpe, it's Imole Studio. Your photos and video are ready! Please save them to your phone now. The link only works until Friday 8 January. L");
    expect(changedMessage(d, "Imole Studio", "L")).toBe("Hi Bimpe, it's Imole Studio. I've updated your link. Please open it again and save your photos and video to your phone now. It only works until Friday 8 January. L");
    expect(endingMessage({ ...d, files: [f("video")] }, "Imole Studio", "L")).toContain("lose it. L");
  });
});
