"use client";

// The bride's payments on her pass (lib/quote-parts.ts): one button for the next one, and "Pay
// everything left" under it. Each opens a payment link, paid like any other.

import { Loader2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";

const PROBLEM: Record<string, string> = {
  paid: "Everything is already paid.",
  settled: "This booking is already closed. Message the business.",
  cancelled: "This booking was cancelled.",
  too_small: "What's left is too small to pay online. Pay it on the day.",
  no_pay: "This can't be paid here right now. Message the business to pay them directly.",
  slow_down: "Too many tries. Wait a little and try again.",
};

export function PayPart({ token, label, allLabel }: { token: string; label: string; allLabel?: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState<"next" | "all" | null>(null);
  const [error, setError] = useState("");

  async function pay(all: boolean) {
    setError("");
    setBusy(all ? "all" : "next");
    try {
      const res = await fetch("/api/book-v2/pay-part", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ token, all }) });
      const data = (await res.json()) as { ok: boolean; url?: string; reason?: string };
      if (data.ok && data.url) {
        router.push(data.url);
        router.refresh();
      } else setError(PROBLEM[data.reason ?? ""] ?? "Something went wrong. Try again.");
    } catch {
      setError("Couldn't connect. Check your connection and try again.");
    }
    setBusy(null);
  }

  return (
    <div className="grid gap-2">
      <button type="button" disabled={!!busy} onClick={() => pay(false)} className="biz-btn min-h-[52px] w-full text-[17px]" style={{ background: "var(--biz)", color: "var(--on-biz)" }}>
        {busy === "next" && <Loader2 className="animate-spin" aria-hidden="true" />} {label}
      </button>
      {allLabel && (
        <button type="button" disabled={!!busy} onClick={() => pay(true)} className="biz-btn min-h-12 w-full border border-line-strong">
          {busy === "all" && <Loader2 className="animate-spin" aria-hidden="true" />} {allLabel}
        </button>
      )}
      {error && (
        <p role="alert" className="text-caption text-danger">
          {error}
        </p>
      )}
    </div>
  );
}
