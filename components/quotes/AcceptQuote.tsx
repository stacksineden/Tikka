"use client";

// The bride's one button on her quote: it holds the date and opens her booking pass, where she
// pays the deposit the usual way. Paystack needs an email for its receipt, so it's asked here.

import { Loader2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";

const PROBLEM: Record<string, string> = {
  taken: "This date is no longer free. Message the business.",
  ended: "This price has ended. Ask the business for a new one.",
  cancelled: "The business cancelled this quote. Message them.",
  no_pay: "This business can't take the deposit online right now. Message them to pay.",
  bad_email: "Type your email so Paystack can send your receipt.",
  off: "This business isn't taking bookings right now.",
  slow_down: "Too many tries. Wait a little and try again.",
};

export function AcceptQuote({ token, label, askEmail }: { token: string; label: string; askEmail: boolean }) {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function go(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setBusy(true);
    try {
      const res = await fetch("/api/quote/accept", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ token, email }) });
      const data = (await res.json()) as { ok: boolean; pass?: string; reason?: string };
      if (data.ok && data.pass) {
        router.push(`/bk/${data.pass}`);
        return;
      }
      setError(PROBLEM[data.reason ?? ""] ?? "Something went wrong. Try again.");
    } catch {
      setError("Couldn't connect. Check your connection and try again.");
    }
    setBusy(false);
  }

  return (
    <form onSubmit={go} className="grid gap-3">
      {askEmail && (
        <label className="grid gap-1">
          <span className="text-label">Your email, for the receipt</span>
          <input className="input h-12" type="email" inputMode="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" required />
        </label>
      )}
      <button type="submit" className="biz-btn min-h-[52px] w-full text-[17px]" style={{ background: "var(--biz)", color: "var(--on-biz)" }} disabled={busy}>
        {busy && <Loader2 className="animate-spin" aria-hidden="true" />} {label}
      </button>
      {error && (
        <p role="alert" className="text-caption text-danger">
          {error}
        </p>
      )}
    </form>
  );
}
