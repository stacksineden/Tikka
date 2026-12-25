"use client";

// Joining someone's circle from their link (lib/circle.ts): name, what they do, WhatsApp number.

import { BadgeCheck, Loader2 } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { CIRCLE_LIMITS, DOES_IDEAS } from "@/lib/circle";
import { PHONE_HINT } from "@/lib/phone";

const PROBLEM: Record<string, string> = {
  bad_name: "Type your name.",
  bad_does: "Say what you do, like Gele.",
  bad_phone: PHONE_HINT,
  own: "This is your own circle. Send the link to the people you work with.",
  closed: "This circle isn't taking new people right now.",
  not_found: "This link has changed. Ask for the new one.",
  slow_down: "Too many tries. Wait a little and try again.",
};

export function JoinCircle({ token, lead, invite, onTikka }: { token: string; lead: string; invite?: string; onTikka: boolean }) {
  const [name, setName] = useState("");
  const [does, setDoes] = useState("");
  const [phone, setPhone] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState(false);
  async function join(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const res = await fetch("/api/circle/join", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ token, name, does, phone }) });
      const data = (await res.json()) as { ok: boolean; reason?: string };
      if (data.ok) setDone(true);
      else setError(PROBLEM[data.reason ?? ""] ?? "That didn't work. Try again.");
    } catch {
      setError("Couldn't connect. Check your connection and try again.");
    }
    setBusy(false);
  }
  if (done)
    return (
      <div className="grid gap-4" role="status">
        <p className="text-body flex items-start gap-2 font-semibold text-success">
          <BadgeCheck size={20} className="mt-0.5 shrink-0" aria-hidden="true" /> You&apos;re in {lead}&apos;s circle.
        </p>
        <p className="text-body">When there&apos;s a job for you, {lead} sends you a link on WhatsApp with the day, the place and what you get. You say yes or no each time.</p>
        {!onTikka && (
          <Link href={invite ? `/join/${invite}` : "/"} className="grid gap-0.5 rounded-card border border-line px-4 py-3">
            <b>Want your own booking page?</b>
            <span className="text-caption text-ink-muted">Customers pick a time and pay you a deposit. It&apos;s free on Tikka.</span>
          </Link>
        )}
      </div>
    );
  return (
    <form className="grid gap-4" onSubmit={join} noValidate>
      <label className="grid gap-1.5">
        <span className="text-label">Your name</span>
        <input className="input h-12" value={name} onChange={(e) => setName(e.target.value.slice(0, CIRCLE_LIMITS.name))} autoComplete="name" />
      </label>
      <div className="grid gap-2">
        <label className="grid gap-1.5">
          <span className="text-label">What do you do?</span>
          <input className="input h-12" value={does} onChange={(e) => setDoes(e.target.value.slice(0, CIRCLE_LIMITS.does))} autoComplete="off" placeholder="e.g. Gele" />
        </label>
        {!does.trim() && (
          <div className="flex flex-wrap gap-2">
            {DOES_IDEAS.slice(0, 8).map((d) => (
              <button key={d} type="button" className="min-h-11 rounded-pill border border-line bg-surface px-4 text-sm" onClick={() => setDoes(d)}>
                {d}
              </button>
            ))}
          </div>
        )}
      </div>
      <label className="grid gap-1.5">
        <span className="text-label">Your WhatsApp number</span>
        <input className="input h-12" inputMode="tel" value={phone} onChange={(e) => setPhone(e.target.value)} autoComplete="tel" placeholder="e.g. 0803 123 4567" />
        <span className="text-caption text-ink-muted">Only {lead} sees it, to message you about jobs.</span>
      </label>
      <button type="submit" disabled={busy} className="biz-btn min-h-[52px] w-full text-[17px]" style={{ background: "var(--biz)", color: "var(--on-biz)" }}>
        {busy && <Loader2 className="animate-spin" aria-hidden="true" />} Join
      </button>
      {error && (
        <p role="alert" className="text-caption text-danger">
          {error}
        </p>
      )}
    </form>
  );
}
