"use client";

import { X } from "lucide-react";
import { useState } from "react";
import { matchesSearch, phoneKey, phoneTail } from "@/lib/clients";

// "Did a customer send them?" on Add booking and They're here now: for a new customer, the owner can
// pick the customer who told them about the business, so that customer earns their loyalty thank-you
// once the friend comes in and pays (like the Bring a friend link). Optional; only while loyalty has a
// thank-you for friends.

export function WhoSentThem({
  customers,
  friendPhone,
  thanks,
  value,
  onChange,
}: {
  customers: { name: string; phone: string }[];
  /** The new customer's number: never offered as their own sender. */
  friendPhone: string;
  /** What the sender gets: "a free photoshoot", "₦2,000 off any service". */
  thanks: string;
  value: { name: string; phone: string } | null;
  onChange: (v: { name: string; phone: string } | null) => void;
}) {
  const [q, setQ] = useState("");
  const me = phoneKey(friendPhone);
  if (value)
    return (
      <div className="grid gap-1.5 rounded-md bg-surface-sunken px-4 py-3">
        <div className="flex items-center justify-between gap-3">
          <span className="text-body">
            Sent by <b>{value.name}</b> <span className="font-mono text-caption text-ink-muted">{phoneTail(value.phone)}</span>
          </span>
          <button type="button" className="grid size-11 shrink-0 place-items-center rounded-pill text-ink-muted" aria-label="Nobody sent them" onClick={() => onChange(null)}>
            <X size={18} aria-hidden="true" />
          </button>
        </div>
        <span className="text-caption text-ink-muted">
          {value.name.split(/\s+/)[0]} gets {thanks} once they come in and pay.
        </span>
      </div>
    );
  const t = q.trim().toLowerCase();
  const list = t ? customers.filter((c) => phoneKey(c.phone) !== me && matchesSearch(c, t)).slice(0, 6) : [];
  return (
    <div className="grid gap-1.5">
      <label className="grid gap-1.5">
        <span className="text-label">Did a customer send them? (optional)</span>
        <input className="input h-12" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Type the customer's name or number" autoComplete="off" />
      </label>
      {list.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {list.map((c) => (
            <button key={c.phone} type="button" className="btn btn-secondary min-h-11 rounded-pill px-4" onClick={() => (onChange(c), setQ(""))}>
              {c.name} <span className="font-mono text-xs font-normal opacity-80">{phoneTail(c.phone)}</span>
            </button>
          ))}
        </div>
      )}
      {t && list.length === 0 && <span className="text-caption text-ink-muted">None of your customers match.</span>}
      <span className="text-caption text-ink-muted">They get {thanks} once this new customer comes in and pays.</span>
    </div>
  );
}
