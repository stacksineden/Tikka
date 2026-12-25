"use client";

// "Add a customer" (10 Dec 2026): a customer the business had before Tikka, by name and WhatsApp
// number. The number is who they are, so a number that's already a customer says so ("0803 … is
// already saved as Tolu") and opens them instead, or changes their name there. Once added, their
// page opens so the owner can add their past visits.

import { Loader2, UserPlus } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { addClientAction, saveClientNameAction } from "@/app/app/client-actions";
import { Sheet } from "@/components/today/Sheet";
import { formatPhone, phoneKey } from "@/lib/clients";
import { PHONE_HINT } from "@/lib/phone";

export type KnownClient = { key: string; name: string; phone: string };

const same = (a: string, b: string) => a.trim().toLowerCase().replace(/\s+/g, " ") === b.trim().toLowerCase().replace(/\s+/g, " ");
const href = (key: string) => `/app/leads/${encodeURIComponent(key)}`;

export function AddClientButton({ known }: { known: KnownClient[] }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className="btn min-h-11 shrink-0 rounded-pill px-4 text-sm">
        <UserPlus size={18} aria-hidden="true" /> Add a customer
      </button>
      {open && <AddClientSheet known={known} onClose={() => setOpen(false)} />}
    </>
  );
}

function AddClientSheet({ known, onClose }: { known: KnownClient[]; onClose: () => void }) {
  const router = useRouter();
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [error, setError] = useState("");
  const [pending, start] = useTransition();
  const p = phoneKey(phone);
  const existing = p ? known.find((c) => c.phone === p) : undefined;
  const ok = !!p && name.trim().length >= 2 && !existing;

  function save() {
    start(async () => {
      const r = await addClientAction(name, phone).catch(() => ({ kind: "error" as const, key: undefined }));
      if (r.kind === "added" && r.key) {
        // Close first: the Customers page stays alive behind the customer's page, sheet and all.
        onClose();
        router.push(`${href(r.key)}?added=1`);
        return;
      }
      if (r.kind === "exists" && r.key) return setError(`${formatPhone(r.key)} is already one of your customers. Search for it on Customers.`);
      if (r.kind === "too_many") return setError("You've added as many customers as Tikka allows. Message Tikka for help.");
      setError("Couldn't add them. Check the name and number and try again.");
    });
  }

  return (
    <Sheet title="Add a customer" onClose={onClose}>
      <p className="text-body text-ink-muted">Someone who came to you before Tikka. Next, you can add their past visits.</p>
      <label className="grid gap-1.5">
        <span className="text-label">Their name</span>
        <input className="input h-12" value={name} onChange={(e) => (setName(e.target.value.slice(0, 30)), setError(""))} autoComplete="off" placeholder="e.g. Ada Obi" />
      </label>
      <label className="grid gap-1.5">
        <span className="text-label">Their WhatsApp number</span>
        <input className="input h-12" inputMode="tel" value={phone} onChange={(e) => (setPhone(e.target.value), setError(""))} autoComplete="off" placeholder="e.g. 0803 123 4567" />
        {phone.trim() && !p && <span className="text-caption text-ink-muted">{PHONE_HINT}</span>}
      </label>

      {existing && <Existing existing={existing} typed={name} onLeave={onClose} />}

      {!existing && (
        <button type="button" className="btn btn-lg w-full rounded-pill" disabled={!ok || pending} onClick={save}>
          {pending && <Loader2 className="animate-spin" aria-hidden="true" />}
          Add customer
        </button>
      )}
      {error && (
        <p role="alert" className="text-caption text-danger">
          {error}
        </p>
      )}
    </Sheet>
  );
}

/** The number is already a customer: open them, or (another name typed) change their name to it. */
function Existing({ existing, typed, onLeave }: { existing: KnownClient; typed: string; onLeave: () => void }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState("");
  const first = existing.name.split(" ")[0];
  const other = typed.trim().length >= 2 && !same(typed, existing.name);
  return (
    <div role="group" aria-label="Already a customer" className="grid gap-2.5 rounded-md bg-brand-soft p-3.5">
      <p className="text-body">
        <span className="font-mono">{formatPhone(existing.phone)}</span> is already saved as <b>{existing.name}</b>. One number is one customer, so their visits stay together.
      </p>
      <Link href={href(existing.key)} onClick={onLeave} className="btn btn-lg w-full rounded-pill">
        Open {first}
      </Link>
      {other && (
        <button
          type="button"
          className="btn btn-secondary min-h-12 w-full rounded-pill"
          disabled={pending}
          onClick={() =>
            start(async () => {
              const r = await saveClientNameAction(existing.phone, typed).catch(() => ({ ok: false }));
              if (!r.ok) return setError("Couldn't change their name. Try again.");
              onLeave();
              router.push(href(existing.key));
            })
          }
        >
          {pending && <Loader2 className="animate-spin" aria-hidden="true" />}
          Change their name to {typed.trim()}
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
