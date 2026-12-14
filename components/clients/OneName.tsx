"use client";

import { Loader2 } from "lucide-react";
import { useState, useTransition } from "react";
import { saveClientNameAction } from "@/app/app/client-actions";
import { formatPhone, nameClash, phoneKey } from "@/lib/clients";

export type KnownCustomer = { name: string; phone: string };

/**
 * One name per number (4 Dec 2026). When a known number is typed with another name ("Mofyn" for
 * 0803 … saved as "Mofinyinfoluwa"), the form asks: use the saved name, or change their name to the
 * new one everywhere. Until then the form waits (`waiting`). A known number typed with no name yet
 * fills the name in (`fillFrom`). Used by New sale, Add a booking and a payment link from a customer.
 */
export function useOneName(customers: KnownCustomer[] | undefined, name: string, phone: string, setName: (n: string) => void) {
  // "phone|name" the owner chose to keep (their name was changed to it).
  const [kept, setKept] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const [error, setError] = useState("");
  const list = customers ?? [];
  const found = nameClash(list, name, phone);
  const key = `${phoneKey(phone)}|${name.trim().toLowerCase().replace(/\s+/g, " ")}`;
  const clash = found && kept !== key ? found : null;

  /** On the number field's change: a known number fills in an empty name. */
  function fillFrom(next: string) {
    const p = phoneKey(next);
    if (!p || name.trim()) return;
    const c = list.find((x) => phoneKey(x.phone) === p);
    if (c) setName(c.name);
  }

  const ui = clash ? (
    <div role="group" aria-label="Same customer" className="grid gap-2.5 rounded-md bg-brand-soft p-3.5">
      <p className="text-body">
        <span className="font-mono">{formatPhone(clash.phone)}</span> is saved as <b>{clash.name}</b>.
      </p>
      <button type="button" className="btn btn-lg w-full rounded-pill" onClick={() => (setName(clash.name), setError(""))}>
        Use {clash.name}
      </button>
      <button
        type="button"
        className="btn btn-secondary min-h-12 w-full rounded-pill"
        disabled={pending}
        onClick={() =>
          start(async () => {
            const r = await saveClientNameAction(clash.phone, name).catch(() => ({ ok: false }));
            if (r.ok) {
              setKept(key);
              setError("");
            } else setError("Couldn't change their name. Try again.");
          })
        }
      >
        {pending && <Loader2 className="animate-spin" aria-hidden="true" />}
        Change their name to {name.trim()}
      </button>
      <p className="text-caption text-ink-muted">One number is one customer, so their visits and money stay together. Someone else using their phone? Keep {clash.name.split(" ")[0]}.</p>
      {error && (
        <p role="alert" className="text-caption text-danger">
          {error}
        </p>
      )}
    </div>
  ) : null;

  return { waiting: !!clash, ui, fillFrom };
}
