import { beforeEach, expect, it, vi } from "vitest";

const send = vi.hoisted(() => vi.fn());
vi.mock("server-only", () => ({}));
vi.mock("web-push", () => ({ default: { setVapidDetails: vi.fn(), sendNotification: send } }));
vi.mock("./push", () => ({ pushConfigured: () => true }));
const phone = (slug: string, more = {}) => ({ endpoint: `https://x/${slug}`, p256dh: "p", auth: "a", businesses: { name: slug, slug, is_demo: false, suspended: false, ...more } });
vi.mock("./supabase/admin", () => ({
  adminClient: () => ({ from: () => ({ select: async () => ({ data: [phone("client"), phone("tikkastudio"), phone("off", { suspended: true }), phone("demo", { is_demo: true })], error: null }) }) }),
}));
import { sendChristmasGreeting } from "./christmas-greeting";

const SIX = new Date("2026-12-25T18:00:05+01:00");
beforeEach(() => {
  send.mockReset();
});

it("sends once to each real business, Tikka's own phones first", async () => {
  send.mockResolvedValue({});
  expect((await sendChristmasGreeting(SIX)).sent).toBe(true);
  expect(send.mock.calls.map((c) => c[0].endpoint)).toEqual(["https://x/tikkastudio", "https://x/client"]);
  expect(JSON.parse(send.mock.calls[1][1]).title).toBe("Merry Christmas, client 🎄");
});
it("stops when Tikka's own phones refuse it", async () => {
  send.mockRejectedValue({ statusCode: 403 });
  expect((await sendChristmasGreeting(SIX)).sent).toBe(false);
  expect(send).toHaveBeenCalledTimes(1);
});
it("does nothing on other days", async () => {
  for (const d of ["2026-12-24T18:00:00+01:00", "2026-12-26T18:00:00+01:00", "2027-12-25T18:00:00+01:00"]) expect((await sendChristmasGreeting(new Date(d))).sent).toBe(false);
  expect(send).not.toHaveBeenCalled();
});
