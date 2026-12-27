"use client";

// One optional question once they've booked: do they want to hear about this business's offers?

import { useState } from "react";

export function PassOffers({ token, business }: { token: string; business: string }) {
  const [state, setState] = useState<"ask" | "busy" | "yes" | "error">("ask");
  if (state === "yes")
    return (
      <p role="status" className="text-body rounded-card border border-line bg-surface-raised p-4">
        Lovely. {business} will tell you when there&apos;s an offer.
      </p>
    );
  return (
    <section className="grid gap-3 rounded-card border border-line bg-surface-raised p-4">
      <p className="text-body">Want to hear when {business} has offers?</p>
      <button
        type="button"
        disabled={state === "busy"}
        className="text-label min-h-12 justify-self-start rounded-pill border border-line-strong px-5"
        onClick={async () => {
          setState("busy");
          const ok = await fetch("/api/booking-offers", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ token }) }).then((r) => r.ok, () => false);
          setState(ok ? "yes" : "error");
        }}
      >
        Yes, tell me
      </button>
      {state === "error" && (
        <p role="alert" className="text-caption text-danger">
          That didn&apos;t save. Try again.
        </p>
      )}
    </section>
  );
}
