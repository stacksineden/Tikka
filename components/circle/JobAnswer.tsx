"use client";

// The buttons on someone's own team job link (lib/circle.ts): I'm in or I can't make it, and for people
// signed in to their own business, their calendar and Money.

import { CalendarPlus, Loader2, Wallet } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { connectJobAction, jobToMoneyAction } from "@/app/app/circle-actions";
import { passToMoneyAction } from "@/app/app/pass-actions";

const PROBLEM: Record<string, string> = {
  removed: "You're not needed on this job any more.",
  off: "This job isn't going ahead.",
  past: "This job has already happened.",
  paid: "You've been paid for this job.",
  slow_down: "Too many taps. Wait a little and try again.",
};

export function JobAnswer({ token, answer, lead }: { token: string; answer?: "in" | "out"; lead: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState<"in" | "out" | null>(null);
  const [error, setError] = useState("");
  async function say(yes: boolean) {
    setBusy(yes ? "in" : "out");
    setError("");
    try {
      const res = await fetch("/api/job/answer", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ token, in: yes }) });
      const data = (await res.json()) as { ok: boolean; reason?: string };
      if (data.ok) router.refresh();
      else setError(PROBLEM[data.reason ?? ""] ?? "That didn't work. Try again.");
    } catch {
      setError("Couldn't connect. Check your connection and try again.");
    }
    setBusy(null);
  }
  const yes = (
    <button type="button" disabled={!!busy} onClick={() => say(true)} className="biz-btn min-h-[52px] w-full text-[17px]" style={{ background: "var(--biz)", color: "var(--on-biz)" }}>
      {busy === "in" && <Loader2 className="animate-spin" aria-hidden="true" />} I&apos;m in
    </button>
  );
  return (
    <div className="grid gap-2">
      {answer !== "in" && (answer === "out" ? <p className="text-caption text-ink-muted">Changed your mind? Tell {lead} here, if they still need you.</p> : null)}
      {answer !== "in" && yes}
      {answer !== "out" && (
        <button type="button" disabled={!!busy} onClick={() => say(false)} className={answer === "in" ? "text-label min-h-11 justify-self-center px-3 text-ink-muted underline underline-offset-4" : "biz-btn min-h-12 w-full border border-line-strong"}>
          {busy === "out" && <Loader2 className="animate-spin" aria-hidden="true" />} {answer === "in" ? "I can't make it any more" : "I can't make it"}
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

export function JobMine({ token, kind, business }: { token: string; kind: "connect" | "disconnect" | "money" | "passed-money"; business: string }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState("");
  const go = () =>
    start(async () => {
      const r = kind === "money" ? await jobToMoneyAction(token) : kind === "passed-money" ? await passToMoneyAction(token) : await connectJobAction(token, kind === "connect");
      if (r.ok) router.refresh();
      else setError(r.error);
    });
  return (
    <div className="grid gap-1.5">
      <button type="button" disabled={pending} onClick={go} className={kind === "disconnect" ? "text-caption min-h-11 justify-self-start text-ink-muted underline underline-offset-4" : "biz-btn min-h-12 w-full border border-line-strong"}>
        {pending ? <Loader2 className="animate-spin" aria-hidden="true" /> : kind.endsWith("money") ? <Wallet size={18} aria-hidden="true" /> : kind === "connect" ? <CalendarPlus size={18} aria-hidden="true" /> : null}
        {kind === "connect" ? "Put it on my calendar" : kind.endsWith("money") ? "Add it to my Money" : `Not ${business}? Disconnect`}
      </button>
      {error && (
        <p role="alert" className="text-caption text-danger">
          {error}
        </p>
      )}
    </div>
  );
}
