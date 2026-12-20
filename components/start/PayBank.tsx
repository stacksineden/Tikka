"use client";

import { CircleCheck, Loader2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { banksAction, checkAccountAction, demoBanksAction, demoCheckAccountAction } from "@/app/app/payout-actions";
import type { Bank } from "@/lib/paystack";

// Setup's "How customers pay you" (docs/DIRECT_TRANSFERS.md §12, screen 8): the bank and the account
// number; as soon as the 10th digit is in, the bank's name for it shows with "Is this your account?".
// Saving happens when the owner taps Continue (savePayoutAction checks the name with the bank again).

export type PickedBank = { code: string; number: string; name: string } | null;

const PROBLEM: Record<string, string> = {
  not_found: "The bank couldn't find that account. Check the bank and the 10 digits.",
  bad_number: "Type the 10-digit account number and pick the bank.",
  cant_check: "We couldn't reach the bank just now. Try again in a minute, or skip this for now.",
  closed: "Adding a bank account isn't open for your business right now. Skip this for now.",
  slow_down: "Too many tries. Wait a little and try again.",
};

// The demo (development only) asks Paystack for real (demoBanksAction, demoCheckAccountAction) and
// saves nothing. If Paystack can't be reached it falls back to a short list, and a made-up number (or
// no answer) gets a pretend name, so any 10 digits work as the demo says.
const DEMO_BANKS: Bank[] = [
  { code: "044", name: "Access Bank" },
  { code: "058", name: "GTBank" },
  { code: "50515", name: "Moniepoint MFB" },
  { code: "999992", name: "OPay Digital Services Limited (OPay)" },
  { code: "232", name: "Sterling Bank" },
];

export function PayBank({ value, onChange, demo = false }: { value: PickedBank; onChange: (v: PickedBank) => void; demo?: boolean }) {
  const [banks, setBanks] = useState<Bank[] | null>(null);
  const [bank, setBank] = useState(value?.code ?? "");
  const [number, setNumber] = useState(value?.number ?? "");
  const [found, setFound] = useState<string | null>(value?.name ?? null);
  const [checking, setChecking] = useState(false);
  const [error, setError] = useState("");
  const asked = useRef("");

  useEffect(() => {
    let live = true;
    (demo ? demoBanksAction().then((b) => (b.length ? b : DEMO_BANKS)) : banksAction()).then((b) => live && setBanks(b));
    return () => {
      live = false;
    };
  }, [demo]);

  // The name from the bank, once the bank and all 10 digits are in.
  useEffect(() => {
    const key = `${bank}|${number}`;
    if (!bank || number.length !== 10 || asked.current === key || value) return;
    asked.current = key;
    setChecking(true);
    setError("");
    (demo
      ? demoCheckAccountAction(bank, number).then((r) => (r.kind === "cant_check" || r.kind === "not_found" ? ({ kind: "found", name: "ADA OKORO BEAUTY (DEMO)" } as const) : r))
      : checkAccountAction(bank, number))
      .then((r) => {
        if (asked.current !== key) return;
        if (r.kind === "found") setFound(r.name);
        else setError(PROBLEM[r.kind] ?? "Something went wrong. Try again.");
      })
      .finally(() => setChecking(false));
  }, [bank, number, value, demo]);

  const reset = () => {
    asked.current = "";
    setFound(null);
    setError("");
    onChange(null);
  };

  if (value) {
    return (
      <div className="flex items-start gap-3 rounded-card border border-success bg-success-soft p-4">
        <CircleCheck size={22} className="mt-0.5 shrink-0 text-success" aria-hidden="true" />
        <div className="min-w-0 flex-1">
          <b className="block">{value.name}</b>
          <span className="text-caption text-ink-muted">
            {banks?.find((b) => b.code === value.code)?.name ?? "Your bank"} · ••••{value.number.slice(-4)}
          </span>
        </div>
        <button
          type="button"
          className="text-label min-h-11 px-2 text-brand"
          onClick={() => {
            // Back to what they typed, so they can fix the bank or a digit without starting again.
            setBank(value.code);
            setNumber(value.number);
            asked.current = `${value.code}|${value.number}`;
            setFound(value.name);
            onChange(null);
          }}
        >
          Change
        </button>
      </div>
    );
  }

  return (
    <div className="grid gap-3">
      <label className="grid gap-1">
        <span className="text-label">Your bank</span>
        <select className="input h-13 text-[17px]" value={bank} onChange={(e) => (setBank(e.target.value), reset())} disabled={!banks?.length}>
          <option value="">{banks === null ? "Loading banks…" : banks.length ? "Pick your bank" : "Banks couldn't load. Skip this for now."}</option>
          {banks?.map((b) => (
            <option key={b.code} value={b.code}>
              {b.name}
            </option>
          ))}
        </select>
      </label>
      <label className="grid gap-1">
        <span className="text-label">Account number</span>
        <input
          className="input text-code h-13 text-[18px] tracking-[0.08em]"
          inputMode="numeric"
          autoComplete="off"
          maxLength={10}
          placeholder="10 digits"
          value={number}
          onChange={(e) => (setNumber(e.target.value.replace(/\D/g, "").slice(0, 10)), reset())}
        />
      </label>
      {checking && (
        <p className="text-body flex items-center gap-2 text-ink-muted">
          <Loader2 size={18} className="animate-spin" aria-hidden="true" /> Asking your bank for the name…
        </p>
      )}
      {found && (
        <div className="grid gap-3 rounded-card border border-line bg-surface-raised p-4">
          <div>
            <span className="text-caption text-ink-muted">The bank says this account belongs to</span>
            <div className="text-title">{found}</div>
          </div>
          <p className="text-body">Is this your account? Customers send their deposits straight to it.</p>
          <div className="grid grid-cols-2 gap-2.5">
            <button type="button" className="btn min-h-12 rounded-pill" onClick={() => onChange({ code: bank, number, name: found })}>
              Yes, it&apos;s mine
            </button>
            <button type="button" className="btn btn-secondary min-h-12 rounded-pill" onClick={() => (reset(), setNumber(""))}>
              No, that&apos;s not it
            </button>
          </div>
        </div>
      )}
      {error && (
        <p role="alert" className="text-caption text-danger">
          {error}
        </p>
      )}
    </div>
  );
}
