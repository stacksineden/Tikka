"use client";

import { X } from "lucide-react";
import { useEffect, useRef } from "react";

/** A bottom sheet (a modal dialog): tap outside or the X to close. `wide` makes it a large window in
 *  the middle of the screen on a computer. */
export function Sheet({ title, onClose, wide = false, children }: { title: string; onClose: () => void; wide?: boolean; children: React.ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  // Closes we made ourselves, not the person: each fires one "close" event that mustn't report back.
  const quiet = useRef(0);
  useEffect(() => {
    const d = ref.current;
    const q = quiet; // the counter itself (it must be the live one when the cleanup runs)
    if (d && !d.open) d.showModal();
    // The page went into the background (the app keeps pages you leave alive) or the sheet went away:
    // close it quietly, or an open sheet left behind stops every tap on the next page.
    return () => {
      if (d?.open) {
        q.current++;
        d.close();
      }
    };
  }, []);
  return (
    <dialog
      ref={ref}
      onClose={(e) => {
        // React hands a sheet opened from inside this one's close up to here too: that isn't ours.
        if (e.target !== e.currentTarget) return;
        if (quiet.current > 0) quiet.current--;
        else onClose();
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      aria-label={title}
      className={`sheet m-0 mt-auto w-full max-w-none bg-transparent p-0 sm:mx-auto sm:max-w-[480px] ${wide ? "lg:!my-auto lg:!inset-0 lg:!h-fit lg:max-w-[960px]" : ""}`}
    >
      <div className={`grid max-h-[88dvh] auto-rows-max gap-4 overflow-y-auto rounded-t-[24px] bg-surface px-4 pt-3 pb-[calc(20px+env(safe-area-inset-bottom))] text-ink ${wide ? "lg:rounded-[24px] lg:px-8 lg:pb-8" : ""}`}>
        <div className={`mx-auto h-1 w-10 rounded-pill bg-line-strong/40 ${wide ? "lg:invisible" : ""}`} aria-hidden="true" />
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-title">{title}</h2>
          <button type="button" onClick={onClose} className="grid size-11 place-items-center rounded-pill bg-surface-sunken text-ink-muted" aria-label="Close">
            <X size={20} aria-hidden="true" />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  );
}

export function Chip({ on, onClick, children }: { on: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button type="button" aria-pressed={on} onClick={onClick} className={`inline-flex min-h-11 items-center rounded-pill border px-4 font-semibold ${on ? "border-brand bg-brand text-on-brand" : "border-line-strong bg-surface-raised"}`}>
      {children}
    </button>
  );
}

/** A naira amount box; the number shows with thousands separators. */
export function NairaInput({ id, value, onChange, label }: { id: string; value: number; onChange: (n: number) => void; label: string }) {
  return (
    <div className="flex h-13 items-center rounded-md border border-line-strong bg-surface-raised pl-4 focus-within:outline-2 focus-within:outline-brand">
      <span className="text-ink-muted">₦</span>
      <input
        id={id}
        aria-label={label}
        inputMode="numeric"
        className="h-full min-w-0 flex-1 bg-transparent pr-3 pl-1 text-[17px] outline-none"
        value={value ? value.toLocaleString("en-NG") : ""}
        onChange={(e) => onChange(Number(e.target.value.replace(/\D/g, "")) || 0)}
        placeholder="0"
      />
    </div>
  );
}

/** The lowest deposit percentage an owner can pick; the server clamps to the same. */
export const MIN_DEPOSIT_PERCENT = 10;

/** A percentage box (0 to 100) with a % after the number. */
export function PercentInput({ id, value, onChange, label }: { id: string; value: number; onChange: (n: number) => void; label: string }) {
  return (
    <div className="flex h-13 w-32 items-center rounded-md border border-line-strong bg-surface-raised pr-4 focus-within:outline-2 focus-within:outline-brand">
      <input
        id={id}
        aria-label={label}
        inputMode="numeric"
        className="h-full min-w-0 flex-1 bg-transparent pr-1 pl-4 text-right text-[17px] outline-none"
        value={value ? String(value) : ""}
        onChange={(e) => onChange(Math.min(100, Number(e.target.value.replace(/\D/g, "").slice(0, 3)) || 0))}
        placeholder="30"
      />
      <span className="text-ink-muted">%</span>
    </div>
  );
}
