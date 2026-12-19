"use client";

// A service's photo (19 Dec 2026): owners had to find "Photo (optional)" at the bottom of the
// service sheet, and setup never asked, so most services went on the page without one. Now the
// photo sits near the top of the service sheet on Your page and in setup, and the owner can tap one
// of the photos they already added to their work instead of uploading again.

import { ImagePlus, Loader2, Trash2 } from "lucide-react";
import { useRef, useState } from "react";
import { prepareService, uploadPhoto, type MediaKind, type Prepared } from "@/lib/media-client";
import { focalPosition } from "@/lib/page";
import type { PortfolioPhoto } from "@/lib/types";

/** Pick a photo, compress it in the browser, hand back a data URL. */
export function PhotoPick({
  label,
  kind,
  onPick,
  prepare,
  busyLabel = "Uploading…",
}: {
  label: string;
  kind: MediaKind;
  onPick: (url: string) => void;
  prepare: (f: File) => Promise<Prepared>;
  busyLabel?: string;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string>();
  return (
    <span className="grid gap-1">
      <button type="button" className="btn btn-secondary min-h-11 justify-self-start px-4 text-label" disabled={busy} onClick={() => input.current?.click()}>
        {busy ? <Loader2 className="animate-spin" /> : <ImagePlus />}
        {busy ? busyLabel : label}
      </button>
      {problem && (
        <span role="alert" className="text-caption font-semibold text-danger">
          {problem}
        </span>
      )}
      <input
        ref={input}
        type="file"
        accept="image/png,image/jpeg,image/webp"
        hidden
        onChange={async (e) => {
          const f = e.target.files?.[0];
          if (!f) return;
          setBusy(true);
          setProblem(undefined);
          try {
            // Compressed here, uploaded to storage, and only the link is saved.
            onPick(await uploadPhoto(await prepare(f), kind));
          } catch (err) {
            setProblem((err as Error).message);
          } finally {
            setBusy(false);
            e.target.value = "";
          }
        }}
      />
    </span>
  );
}


/** Where a service card crops a photo when the owner hasn't chosen: the upper third. */
export const SERVICE_FOCAL = { x: 0.5, y: 0.3 };

/** Tap the part of a service photo that matters; the card (4:5) crops around it. */
function ServiceFocus({ url, focal, onChange }: { url: string; focal: { x: number; y: number }; onChange: (f: { x: number; y: number }) => void }) {
  return (
    <div className="grid gap-2">
      <span className="text-label">Tap the part of the photo that matters most</span>
      <div className="flex items-end gap-3">
        <button
          type="button"
          className="relative min-w-0 overflow-hidden rounded-md"
          aria-label="Set the focus point"
          onClick={(e) => {
            const r = e.currentTarget.getBoundingClientRect();
            onChange({ x: (e.clientX - r.left) / r.width, y: (e.clientY - r.top) / r.height });
          }}
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={url} alt="Your service photo" className="block max-h-64 w-auto max-w-[220px]" />
          <span
            className="pointer-events-none absolute size-7 -translate-x-1/2 -translate-y-1/2 rounded-pill border-[3px] border-surface-raised shadow-raised"
            style={{ left: `${focal.x * 100}%`, top: `${focal.y * 100}%` }}
            aria-hidden="true"
          />
        </button>
        <div className="grid shrink-0 gap-1">
          <span className="text-caption text-ink-muted">On your page</span>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={url} alt="" className="aspect-[4/5] w-20 rounded-sm object-cover" style={{ objectPosition: focalPosition(focal) }} />
        </div>
      </div>
    </div>
  );
}


/** How many of their work photos show before "See all". */
const FIRST_SHOWN = 8;

/**
 * The photo on a service: the one they have (with where the card crops it) or none, the photos
 * from their work to tap, and an upload. Videos aren't offered: the card is a still.
 */
export function ServicePhotoField({
  url,
  focal,
  work,
  onChange,
}: {
  url?: string;
  focal?: { x: number; y: number };
  /** Their work, newest first is fine; videos are left out here. */
  work: PortfolioPhoto[];
  onChange: (p: { imageUrl?: string; focal?: { x: number; y: number } }) => void;
}) {
  const photos = work.filter((p) => p.kind !== "video" && p.url);
  const [choosing, setChoosing] = useState(!url);
  const [all, setAll] = useState(false);
  const shown = all ? photos : photos.slice(0, FIRST_SHOWN);
  const pick = (u: string) => {
    onChange({ imageUrl: u, focal: SERVICE_FOCAL });
    setChoosing(false);
  };

  return (
    <div className="grid gap-2">
      <span className="text-label">Photo</span>
      {url ? (
        <ServiceFocus url={url} focal={focal ?? SERVICE_FOCAL} onChange={(f) => onChange({ imageUrl: url, focal: f })} />
      ) : (
        <span className="text-caption text-ink-muted">A photo of this service makes people more likely to book it.</span>
      )}
      {url && !choosing && (
        <div className="flex flex-wrap gap-2">
          <button type="button" className="btn btn-secondary min-h-11 px-4 text-label" onClick={() => setChoosing(true)}>
            <ImagePlus aria-hidden="true" /> Change photo
          </button>
          <button type="button" className="btn btn-ghost min-h-11 px-3 text-label text-danger" onClick={() => onChange({ imageUrl: undefined, focal: undefined })}>
            <Trash2 aria-hidden="true" /> Remove
          </button>
        </div>
      )}
      {choosing && (
        <div className="grid gap-2">
          {photos.length > 0 && (
            <>
              <span className="text-caption text-ink-muted">Tap one from your work</span>
              <ul className="grid grid-cols-4 gap-1.5">
                {shown.map((p) => (
                  <li key={p.id}>
                    <button
                      type="button"
                      onClick={() => pick(p.url)}
                      aria-label={p.caption ? `Use ${p.caption}` : "Use this photo"}
                      aria-pressed={p.url === url}
                      className={`block aspect-square w-full overflow-hidden rounded-sm ${p.url === url ? "ring-3 ring-brand" : ""}`}
                    >
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={p.thumbUrl || p.url} alt="" loading="lazy" className="size-full object-cover" />
                    </button>
                  </li>
                ))}
              </ul>
              {photos.length > FIRST_SHOWN && !all && (
                <button type="button" className="text-label min-h-11 justify-self-start text-brand" onClick={() => setAll(true)}>
                  See all {photos.length}
                </button>
              )}
            </>
          )}
          <div className="flex flex-wrap items-start gap-2">
            <PhotoPick label={photos.length ? "Upload another" : "Add a photo"} kind="service" prepare={prepareService} onPick={pick} />
            {url && (
              <button type="button" className="btn btn-ghost min-h-11 px-3 text-label" onClick={() => setChoosing(false)}>
                Keep this one
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
