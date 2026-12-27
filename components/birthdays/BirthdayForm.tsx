"use client";

// A business's birthday link: name, WhatsApp number, day and month, and the reward is theirs. Also the
// small box on a booking pass, which already knows who they are (`pass`).

import { Cake, CalendarHeart, Loader2 } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { PHONE_HINT } from "@/lib/phone";
import { BirthdayPicker, pickedBirthday } from "./BirthdayPicker";

const PROBLEM: Record<string, string> = {
  bad_name: "Type your name.",
  bad_phone: PHONE_HINT,
  bad_birthday: "Pick the day and the month.",
  closed: "This isn't open right now.",
  slow_down: "Too many tries. Wait a little and try again.",
};
type Done = { label: string; when: string };

async function send(body: Record<string, string>): Promise<{ ok: true; done: Done } | { ok: false; error: string }> {
  try {
    const res = await fetch("/api/birthday", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    const d = (await res.json()) as { ok: boolean; reason?: string } & Done;
    return d.ok ? { ok: true, done: { label: d.label, when: d.when } } : { ok: false, error: PROBLEM[d.reason ?? ""] ?? "That didn't work. Try again." };
  } catch {
    return { ok: false, error: "Couldn't connect. Check your connection and try again." };
  }
}

function Saved({ done, business }: { done: Done; business: string }) {
  return (
    <div className="grid gap-1.5 rounded-card border-2 border-dashed border-line-strong bg-surface-sunken px-4 py-5 text-center">
      <Cake size={28} className="mx-auto" style={{ color: "var(--biz)" }} aria-hidden="true" />
      <span className="text-caption text-ink-muted">Saved for you at {business}</span>
      <b className="biz-serif text-[24px] leading-snug">{done.label}</b>
      <span className="text-body">Any time from {done.when}</span>
    </div>
  );
}

export function BirthdayForm({ slug, business }: { slug: string; business: string }) {
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [when, setWhen] = useState({ month: "", day: "" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState<Done | null>(null);
  async function join(e: React.FormEvent) {
    e.preventDefault();
    if (name.trim().length < 2) return setError(PROBLEM.bad_name);
    if (!pickedBirthday(when)) return setError(PROBLEM.bad_birthday);
    setBusy(true);
    setError("");
    const r = await send({ slug, name, phone, birthday: pickedBirthday(when) });
    if (r.ok) setDone(r.done);
    else setError(r.error);
    setBusy(false);
  }
  if (done)
    return (
      <div className="grid gap-4" role="status">
        <Saved done={done} business={business} />
        <p className="text-body">Book your birthday visit and pay for it as usual. {business} already has this next to your number, so there&apos;s nothing to show or remember.</p>
        <Link href={`/${slug}`} className="biz-btn rounded-md! min-h-[52px] w-full text-[17px]" style={{ background: "var(--biz)", color: "var(--on-biz)" }}>
          <CalendarHeart aria-hidden="true" /> Book your birthday visit
        </Link>
      </div>
    );
  return (
    <form className="grid gap-4" onSubmit={join} noValidate>
      <label className="grid gap-1.5">
        <span className="text-label">Your name</span>
        <input className="input h-13 text-[17px]" value={name} onChange={(e) => setName(e.target.value.slice(0, 30))} autoComplete="name" />
      </label>
      <label className="grid gap-1.5">
        <span className="text-label">Your WhatsApp number</span>
        <input className="input h-13 text-[17px]" inputMode="tel" value={phone} onChange={(e) => setPhone(e.target.value)} autoComplete="tel" placeholder="e.g. 0803 123 4567" />
      </label>
      <div className="grid gap-1.5" role="group" aria-label="Your birthday">
        <span className="text-label">Your birthday</span>
        <BirthdayPicker id="bd" value={when} onChange={setWhen} />
      </div>
      <button type="submit" disabled={busy} className="biz-btn rounded-md! min-h-[52px] w-full text-[17px]" style={{ background: "var(--biz)", color: "var(--on-biz)" }}>
        {busy && <Loader2 className="animate-spin" aria-hidden="true" />} Save my birthday
      </button>
      {error && (
        <p role="alert" className="text-body text-danger">
          {error}
        </p>
      )}
      <p className="text-caption text-ink-muted">Only {business} sees this, and may message you on WhatsApp before your birthday.</p>
    </form>
  );
}

/** On a booking pass: one question, optional. */
export function PassBirthday({ token, business, words }: { token: string; business: string; words: string }) {
  const [when, setWhen] = useState({ month: "", day: "" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState<Done | null>(null);
  if (done)
    return (
      <div role="status">
        <Saved done={done} business={business} />
      </div>
    );
  return (
    <section className="grid gap-3 rounded-card border border-line bg-surface-raised p-4" aria-labelledby="pass-bd">
      <div>
        <h2 id="pass-bd" className="text-title">
          When&apos;s your birthday?
        </h2>
        <p className="text-body text-ink-muted">Add it and get {words}.</p>
      </div>
      <BirthdayPicker id="pass" value={when} onChange={setWhen} />
      <button
        type="button"
        disabled={busy}
        className="biz-btn rounded-md! min-h-12 w-full"
        style={{ background: "var(--biz)", color: "var(--on-biz)" }}
        onClick={async () => {
          if (!pickedBirthday(when)) return setError(PROBLEM.bad_birthday);
          setBusy(true);
          setError("");
          const r = await send({ pass: token, birthday: pickedBirthday(when) });
          if (r.ok) setDone(r.done);
          else setError(r.error);
          setBusy(false);
        }}
      >
        {busy && <Loader2 className="animate-spin" aria-hidden="true" />} Save my birthday
      </button>
      {error && (
        <p role="alert" className="text-caption text-danger">
          {error}
        </p>
      )}
      <p className="text-caption text-ink-muted">Only {business} sees it, and may message you before your birthday.</p>
    </section>
  );
}
