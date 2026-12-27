"use client";

// One optional picture of the style they want, on the booking sheet's details screen (27 Dec 2026). It uploads while
// they carry on; booking waits for it only if it's still going, and never fails because of it.

import { ImagePlus, X } from "lucide-react";
import { useRef, useState } from "react";
import { prepareLook } from "@/lib/media-client";

export interface Look {
  url: string;
  /** Its key once it's uploaded; null when it didn't go. */
  key: Promise<string | null>;
}

async function upload(slug: string, photo: string): Promise<string | null> {
  try {
    const res = await fetch("/api/look", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ slug, photo }), signal: AbortSignal.timeout(30_000) });
    const d = (await res.json()) as { ok: boolean; look?: string };
    return d.ok && d.look ? d.look : null;
  } catch {
    return null;
  }
}

export function LookPicker({ slug, business, look, onChange }: { slug: string; business: string; look: Look | null; onChange: (l: Look | null) => void }) {
  const file = useRef<HTMLInputElement>(null);
  const current = useRef<string | null>(look?.url ?? null);
  const [error, setError] = useState("");
  async function pick(f: File | undefined) {
    if (!f) return;
    setError("");
    try {
      const url = await prepareLook(f);
      const key = upload(slug, url);
      current.current = url;
      onChange({ url, key });
      if ((await key) === null && current.current === url) {
        onChange(null);
        setError("That picture didn't go. Try again, or carry on without it.");
      }
    } catch {
      setError("That picture didn't work. Try another one.");
    }
  }
  return (
    <div className="grid gap-1.5">
      <input ref={file} type="file" accept="image/*" className="sr-only" tabIndex={-1} aria-hidden="true" onChange={(e) => (void pick(e.target.files?.[0]), (e.target.value = ""))} />
      {look ? (
        <div className="flex items-center gap-3 rounded-md border border-line bg-surface-raised p-2">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={look.url} alt="Your inspo" className="size-16 shrink-0 rounded-md object-cover" />
          <span className="text-body min-w-0 flex-1">{business} will see this with your booking.</span>
          <button type="button" aria-label="Remove the picture" className="grid size-11 shrink-0 place-items-center text-ink-muted" onClick={() => ((current.current = null), onChange(null))}>
            <X size={20} aria-hidden="true" />
          </button>
        </div>
      ) : (
        <button type="button" onClick={() => file.current?.click()} className="flex min-h-14 items-center gap-3 rounded-md border border-line-strong bg-surface-raised px-4 py-2.5 text-left">
          <ImagePlus size={20} className="shrink-0" aria-hidden="true" />
          <span className="grid">
            <span className="text-label">Do you have any inspo in mind? Send us the picture</span>
            <span className="text-caption text-ink-muted">A screenshot or a photo you saved is fine. You can skip this.</span>
          </span>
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
