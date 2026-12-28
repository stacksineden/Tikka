import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { onToast, readToast, toast } from "./toast";

beforeEach(() => void vi.useFakeTimers());
afterEach(() => (toast.clear(), vi.useRealTimers()));

describe("the message at the top", () => {
  it("stays while something is working, and goes by itself once it's done", () => {
    toast.working("Deleting…");
    vi.advanceTimersByTime(60_000);
    expect(readToast()?.text).toBe("Deleting…");
    toast.done("Deleted.");
    vi.advanceTimersByTime(3900);
    expect(readToast()).toMatchObject({ kind: "done", text: "Deleted." });
    vi.advanceTimersByTime(200);
    expect(readToast()).toBeNull();
  });
  it("keeps a problem longer, and never lets an old timer take away a new message", () => {
    toast.done("Saved.");
    vi.advanceTimersByTime(3000);
    toast.fail("That didn't work.");
    vi.advanceTimersByTime(6000);
    expect(readToast()?.kind).toBe("fail");
    vi.advanceTimersByTime(1100);
    expect(readToast()).toBeNull();
  });
  it("doesn't pop in again for each step of the same work", () => {
    const seen = vi.fn();
    const off = onToast(seen);
    toast.working("Saving 1 of 2…");
    const id = readToast()!.id;
    toast.working("Saving 2 of 2…");
    expect(readToast()!.id).toBe(id);
    toast.done("Saved.");
    expect(readToast()!.id).not.toBe(id);
    expect(seen).toHaveBeenCalledTimes(3);
    off();
  });
});
