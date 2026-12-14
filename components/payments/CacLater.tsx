"use client";

import { Camera, Check, ChevronDown, Loader2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useRef, useState, useTransition } from "react";
import { addCacAction } from "@/app/app/payout-actions";
import { uploadKycPhoto } from "@/lib/media-client";

/**
 * Get paid, once the ID is sent as "not registered": a registered business adds its BN or RC number
 * and CAC certificate here, any time (docs/DIRECT_TRANSFERS.md §12). Optional, folded, and it never
 * sends the ID back for review.
 */
export function CacLater() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [type, setType] = useState<"bn" | "rc" | "">("");
  const [num, setNum] = useState("");
  const [photo, setPhoto] = useState("");
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState(false);
  const [pending, start] = useTransition();
  const input = useRef<HTMLInputElement>(null);

  if (done)
    return (
      <p role="status" className="text-body flex items-center gap-2 rounded-card border border-line bg-surface-raised p-4">
        <Check size={18} className="shrink-0 text-success" aria-hidden="true" />
        Saved. Your CAC papers are with us.
      </p>
    );

  async function pick(file: File | undefined) {
    if (!file) return;
    setError("");
    setUploading(true);
    try {
      setPhoto(await uploadKycPhoto(file, "cac"));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setUploading(false);
    }
  }

  function save() {
    if (!type) return setError("Pick business name (BN) or company (RC).");
    if (!num.trim()) return setError(`Type your ${type.toUpperCase()} number.`);
    if (!photo) return setError("Add a photo of your CAC certificate.");
    setError("");
    start(async () => {
      const r = await addCacAction({ registered: type, cacNumber: num, cacPhoto: photo });
      if (!r.ok) return setError(r.error);
      setDone(true);
      router.refresh();
    });
  }

  return (
    <section className="rounded-card border border-line bg-surface-raised">
      <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className="flex min-h-14 w-full items-center justify-between gap-3 px-4 text-left sm:px-5">
        <span>
          <span className="text-body block font-semibold">Registered with CAC?</span>
          <span className="text-caption text-ink-muted">Add your papers any time (optional)</span>
        </span>
        <ChevronDown size={20} className={`shrink-0 text-ink-muted transition-transform ${open ? "rotate-180" : ""}`} aria-hidden="true" />
      </button>
      {open && (
        <div className="border-t border-line px-4 pt-3 pb-4 sm:px-5">
          <p className="text-body text-ink-muted">Not registered is fine. If you are, your BN or RC number helps customers trust who they pay.</p>
          <div className="mt-3 grid gap-2" role="radiogroup" aria-label="Registered as">
            {(
              [
                ["bn", "Business name (BN)"],
                ["rc", "Company (RC)"],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                role="radio"
                aria-checked={type === id}
                onClick={() => (setType(id), setError(""))}
                className={`min-h-12 rounded-md border px-3 text-left text-body ${type === id ? "border-brand bg-brand-soft font-semibold" : "border-line"}`}
              >
                {label}
              </button>
            ))}
          </div>
          {type && (
            <>
              <label htmlFor="cac-later-num" className="text-label mt-4 block">
                {type === "bn" ? "BN number" : "RC number"}
              </label>
              <input
                id="cac-later-num"
                className="input mt-1.5 w-full"
                inputMode="numeric"
                value={num}
                maxLength={14}
                placeholder={type === "bn" ? "BN 1234567" : "RC 1234567"}
                onChange={(e) => (setNum(e.target.value), setError(""))}
              />
              <button
                type="button"
                onClick={() => input.current?.click()}
                disabled={uploading}
                className={`mt-3 flex min-h-12 w-full items-center justify-center gap-2 rounded-md border px-3 text-body ${photo ? "border-success bg-success-soft font-semibold text-success" : "border-dashed border-line-strong text-ink-muted"}`}
              >
                {uploading ? <Loader2 size={18} className="animate-spin" aria-hidden="true" /> : photo ? <Check size={18} aria-hidden="true" /> : <Camera size={18} aria-hidden="true" />}
                {uploading ? "Adding…" : photo ? "Your CAC certificate added · change" : "Your CAC certificate"}
              </button>
              <input ref={input} type="file" accept="image/*" className="sr-only" tabIndex={-1} aria-hidden="true" onChange={(e) => (pick(e.target.files?.[0]), (e.target.value = ""))} />
            </>
          )}
          {error && (
            <p role="alert" className="text-caption mt-2 font-semibold text-danger">
              {error}
            </p>
          )}
          <button type="button" className="btn btn-lg mt-4 w-full" onClick={save} disabled={pending || uploading}>
            {pending ? <Loader2 className="animate-spin" aria-hidden="true" /> : null}
            {pending ? "Saving…" : "Save"}
          </button>
          <p className="text-caption mt-3 text-ink-muted">Only Tikka&apos;s review team sees your documents. It doesn&apos;t change your ID check.</p>
        </div>
      )}
    </section>
  );
}
