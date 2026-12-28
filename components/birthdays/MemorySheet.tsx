"use client";

// A birthday message with a photo of a look they had here (lib/birthday-memory.ts). The owner sees the
// photo and the words, can change both, then shares them to the client from their own WhatsApp. A WhatsApp
// link can't carry a photo, so the phone's own share screen does, and the owner picks the client there.
// Some phones share the photo and leave the words out: they're copied too, ready to paste.

import { ImageIcon, MessageCircle, Share2 } from "lucide-react";
import { useEffect, useState } from "react";
import { FileThumb } from "@/components/files/FileThumb";
import { Sheet } from "@/components/today/Sheet";
import type { Memory } from "@/lib/birthday-memory";
import { waLink } from "@/lib/leads";

const MAX_MESSAGE = 1000;
/** "2 Jan 2026": these go back a year or more. */
const dayYear = (iso: string) => new Intl.DateTimeFormat("en-GB", { timeZone: "Africa/Lagos", day: "numeric", month: "short", year: "numeric" }).format(new Date(iso));
/** A photo's address (the preview page's are addresses already). */
const src = (id: string) => (id.startsWith("/") ? id : `/api/files?id=${encodeURIComponent(id)}`);

export function MemorySheet({ name, phone, memory, plain, skip, onSent, onSkip, onClose }: { name: string; phone: string; memory: Memory; /** The usual words, for sending without a photo. */ plain: string; /** The words on the button that takes them off the list. */ skip?: string; onSent: () => void; onSkip?: () => void; onClose: () => void }) {
  const first = name.trim().split(/\s+/)[0] || name;
  const [id, setId] = useState(memory.pick);
  const [changing, setChanging] = useState(false);
  const [theirs, setTheirs] = useState(false);
  const [edit, setEdit] = useState<string | null>(null);
  const [error, setError] = useState("");
  const look = memory.looks.find((l) => l.id === id) ?? memory.looks[0];
  const near = memory.near.includes(look.id);
  const text = edit ?? (near && theirs ? memory.birthdayMessage : memory.message);
  // Fetched before the tap: phones only open their share screen straight from one.
  const [photo, setPhoto] = useState<{ id: string; file: File | null } | null>(null);
  const address = src(look.id);
  useEffect(() => {
    let on = true;
    void fetch(address)
      .then(async (r) => (r.ok ? new File([await r.blob()], "photo.jpg", { type: "image/jpeg" }) : null))
      .catch(() => null)
      .then((file) => on && setPhoto({ id: look.id, file }));
    return () => {
      on = false;
    };
  }, [address, look.id]);
  const file = photo?.id === look.id ? photo.file : undefined;
  const can = file ? canShare(file) : undefined;
  const href = waLink(phone, plain);

  async function share() {
    if (!file) return;
    setError("");
    void navigator.clipboard?.writeText(text.trim()).catch(() => {});
    try {
      await navigator.share({ files: [file], text: text.trim() });
    } catch (e) {
      if ((e as Error).name !== "AbortError") setError("Your phone didn't open its share screen. Try again, or send it without the photo.");
      return;
    }
    onSent();
  }

  return (
    <Sheet title={`${first}'s birthday`} onClose={onClose}>
      {file === null ? (
        <p className="text-body rounded-md bg-surface-sunken px-4 py-3 text-ink-muted">The photo didn&apos;t load. Check your network, or send the message without it.</p>
      ) : (
        <div className="grid justify-items-center gap-1.5">
          {/* eslint-disable-next-line @next/next/no-img-element -- a private photo, straight from storage */}
          <img src={address} alt={`${first}, ${look.service}`} className="h-56 w-auto max-w-full rounded-card bg-surface-sunken object-contain" />
          <p className="text-caption text-ink-muted">
            {look.service} · {dayYear(look.at)}
          </p>
        </div>
      )}
      {memory.looks.length > 1 &&
        (changing ? (
          <ul className="-mx-4 flex gap-2 overflow-x-auto px-4 py-1" aria-label="Their photos">
            {memory.looks.map((l) => (
              <li key={l.id} className="shrink-0">
                <button type="button" aria-pressed={l.id === look.id} aria-label={`${l.service}, ${dayYear(l.at)}`} onClick={() => (setId(l.id), setTheirs(false))} className={`block w-20 rounded-md ${l.id === look.id ? "outline-3 outline-offset-1 outline-brand" : ""}`}>
                  <FileThumb file={{ name: "", kind: "photo", thumb: src(l.id) }} className="rounded-md" />
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <button type="button" className="inline-flex min-h-11 items-center gap-2 justify-self-center px-2 font-semibold text-brand" onClick={() => setChanging(true)}>
            <ImageIcon size={18} aria-hidden="true" /> Use another photo
          </button>
        ))}
      {near && (
        <label className="text-body flex min-h-12 items-center gap-3 rounded-md border border-line bg-surface-raised px-4 py-2">
          <input type="checkbox" className="size-5 shrink-0 accent-brand" checked={theirs} onChange={(e) => (setTheirs(e.target.checked), setEdit(null))} />
          This was their last birthday look
        </label>
      )}
      <div className="grid gap-1">
        <label htmlFor="memory-text" className="text-label">
          The message
        </label>
        <textarea id="memory-text" value={text} onChange={(e) => setEdit(e.target.value.slice(0, MAX_MESSAGE))} rows={Math.min(8, Math.max(4, Math.ceil(text.length / 38)))} className="text-body w-full resize-y rounded-md border border-line bg-surface-raised p-3" />
        {edit !== null && (
          <button type="button" className="text-label min-h-11 justify-self-start px-1 text-brand" onClick={() => setEdit(null)}>
            Use ours again
          </button>
        )}
      </div>
      {error && (
        <p role="alert" className="text-body text-danger">
          {error}
        </p>
      )}
      <div className="grid gap-2">
        {file !== null && can !== false && (
          <>
            <button type="button" className="btn btn-lg w-full rounded-pill" disabled={!file || !text.trim()} onClick={() => void share()}>
              <Share2 aria-hidden="true" /> {file ? "Share photo and message" : "Getting the photo…"}
            </button>
            <p className="text-caption text-ink-muted">Choose WhatsApp, then {first}. The message is copied too: if only the photo shows, paste it in.</p>
          </>
        )}
        {can === false && <p className="text-body rounded-md bg-surface-sunken px-4 py-3">To send the photo, open this on your phone. This browser can&apos;t share it to WhatsApp.</p>}
        {href && (
          <a href={href} target="_blank" rel="noopener noreferrer" onClick={onSent} className="btn btn-secondary min-h-12 w-full rounded-pill">
            <MessageCircle aria-hidden="true" /> Send without the photo
          </a>
        )}
        {onSkip && (
          <button type="button" className="text-label min-h-11 text-ink-muted" onClick={onSkip}>
            {skip ?? `Don't message ${first}`}
          </button>
        )}
      </div>
    </Sheet>
  );
}

function canShare(file: File): boolean {
  try {
    return !!navigator.canShare?.({ files: [file] });
  } catch {
    return false;
  }
}
