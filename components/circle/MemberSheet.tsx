"use client";

// Add someone to the circle, or change them (lib/circle.ts): their name, what they do and their number.

import { Loader2 } from "lucide-react";
import { useState, useTransition } from "react";
import { saveMemberAction } from "@/app/app/circle-actions";
import { Sheet } from "@/components/today/Sheet";
import { CIRCLE_LIMITS, DOES_IDEAS, type CircleMember } from "@/lib/circle";
import { phoneKey } from "@/lib/clients";

const local = (e164?: string) => (e164?.startsWith("+234") ? "0" + e164.slice(4) : (e164 ?? ""));

export function MemberSheet({ member, does: startDoes = "", onClose, onSaved }: { member?: CircleMember; does?: string; onClose: () => void; onSaved: (m: CircleMember) => void }) {
  const [name, setName] = useState(member?.name ?? "");
  const [does, setDoes] = useState(member?.does ?? startDoes);
  const [phone, setPhone] = useState(local(member?.phone));
  const [error, setError] = useState("");
  const [pending, start] = useTransition();

  const save = () =>
    start(async () => {
      const r = await saveMemberAction(member?.id ?? null, { name, does, phone }).catch(() => ({ ok: false as const, error: "Couldn't connect. Try again." }));
      if (!r.ok) return setError(r.error);
      onSaved({ id: r.id!, name: name.trim(), does: does.trim(), phone: phoneKey(phone) ?? phone, onTikka: member?.phone === phoneKey(phone) ? !!member?.onTikka : false });
    });

  return (
    <Sheet title={member ? `Change ${member.name}` : "Add someone you trust"} onClose={onClose}>
      {/* It can sit inside the quote's form: Enter saves this, never the quote. */}
      <div
        className="grid gap-4"
        onKeyDown={(e) => {
          if (e.key !== "Enter" || !(e.target instanceof HTMLInputElement)) return;
          e.preventDefault();
          if (!pending) save();
        }}
      >
        <label className="grid gap-1.5">
          <span className="text-label">Their name</span>
          <input className="input h-12" value={name} onChange={(e) => (setName(e.target.value.slice(0, CIRCLE_LIMITS.name)), setError(""))} autoComplete="off" placeholder="e.g. Ada" />
        </label>
        <div className="grid gap-2">
          <label className="grid gap-1.5">
            <span className="text-label">What do they do?</span>
            <input className="input h-12" value={does} onChange={(e) => (setDoes(e.target.value.slice(0, CIRCLE_LIMITS.does)), setError(""))} autoComplete="off" placeholder="e.g. Gele" />
          </label>
          {!does.trim() && (
            <div className="flex flex-wrap gap-2">
              {DOES_IDEAS.slice(0, 8).map((d) => (
                <button key={d} type="button" className="min-h-11 rounded-pill border border-line bg-surface px-4 text-sm" onClick={() => (setDoes(d), setError(""))}>
                  {d}
                </button>
              ))}
            </div>
          )}
        </div>
        <label className="grid gap-1.5">
          <span className="text-label">Their WhatsApp number</span>
          <input className="input h-12" inputMode="tel" value={phone} onChange={(e) => (setPhone(e.target.value), setError(""))} autoComplete="off" placeholder="e.g. 0803 123 4567" />
          <span className="text-caption text-ink-muted">They don&apos;t need to be on Tikka. Only you see this number.</span>
        </label>
        <button type="button" className="btn btn-primary btn-lg w-full" disabled={pending} onClick={save}>
          {pending && <Loader2 className="animate-spin" aria-hidden="true" />} Save
        </button>
        {error && (
          <p role="alert" className="text-caption text-danger">
            {error}
          </p>
        )}
      </div>
    </Sheet>
  );
}
