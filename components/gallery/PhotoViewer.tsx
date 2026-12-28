"use client";

// One photo or video at full size, like the phone's own photos: swipe (or the arrows) to the next one,
// with what can be done to it underneath. A real dialog, so a sheet opened from it sits on top.

import { ChevronLeft, ChevronRight, Loader2, Play, X } from "lucide-react";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import type { StoredFile } from "@/lib/client-files-data";

export function PhotoViewer({ files, at, onMove, onClose, thumb, children }: { files: StoredFile[]; at: string; onMove: (id: string) => void; onClose: () => void; thumb: (id: string) => string; children: React.ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  // Closed by us, not the person (the same rule as Sheet).
  const quiet = useRef(0);
  const from = useRef<{ x: number; y: number } | null>(null);
  const i = files.findIndex((f) => f.id === at);
  const f = files[i];
  const move = (by: number) => {
    const next = files[i + by];
    if (next) onMove(next.id);
  };
  useEffect(() => {
    const d = ref.current;
    const q = quiet;
    if (d && !d.open) d.showModal();
    return () => {
      if (d?.open) {
        q.current++;
        d.close();
      }
    };
  }, []);
  const key = useEffectEvent((e: KeyboardEvent) => {
    if ((e.target as Element | null)?.closest?.("dialog") !== ref.current) return;
    if (e.key === "ArrowRight") move(1);
    if (e.key === "ArrowLeft") move(-1);
  });
  useEffect(() => {
    const on = (e: KeyboardEvent) => key(e);
    window.addEventListener("keydown", on);
    return () => window.removeEventListener("keydown", on);
  }, []);
  if (!f) return null;
  const full = `/api/files?id=${f.id}&how=open`;
  return (
    <dialog
      ref={ref}
      aria-label={`${i + 1} of ${files.length}`}
      onClose={(e) => {
        if (e.target !== e.currentTarget) return;
        if (quiet.current > 0) quiet.current--;
        else onClose();
      }}
      className="m-0 h-dvh max-h-none w-full max-w-none bg-night p-0 text-on-night"
    >
      <div className="grid h-full grid-rows-[auto_minmax(0,1fr)_auto]">
        <div className="flex items-center justify-between px-2 pt-[calc(8px+env(safe-area-inset-top))] pb-2">
          <button type="button" onClick={onClose} className="inline-flex min-h-12 items-center gap-2 rounded-pill px-3 font-semibold">
            <X size={24} aria-hidden="true" /> Close
          </button>
          <span className="px-3 tabular-nums">
            {i + 1} of {files.length}
          </span>
        </div>
        <div
          className="relative grid min-h-0 place-items-center px-0 sm:px-20"
          onTouchStart={(e) => (from.current = e.touches.length === 1 ? { x: e.touches[0].clientX, y: e.touches[0].clientY } : null)}
          onTouchEnd={(e) => {
            const s = from.current;
            from.current = null;
            if (!s || f.kind === "video") return;
            const x = e.changedTouches[0].clientX - s.x;
            const y = e.changedTouches[0].clientY - s.y;
            if (Math.abs(x) > 45 && Math.abs(x) > Math.abs(y) * 1.5) move(x < 0 ? 1 : -1);
          }}
        >
          {f.kind === "video" ? (
            <video key={f.id} src={full} poster={f.preview ? thumb(f.id) : undefined} controls playsInline preload="none" className="size-full object-contain" />
          ) : f.preview ? (
            <BigPhoto key={f.id} src={thumb(f.id)} />
          ) : (
            <a href={full} target="_blank" rel="noopener noreferrer" className="btn btn-secondary min-h-12 rounded-pill">
              <Play size={18} aria-hidden="true" /> Open this one
            </a>
          )}
          {i > 0 && <Arrow side="left" onClick={() => move(-1)} />}
          {i < files.length - 1 && <Arrow side="right" onClick={() => move(1)} />}
        </div>
        <div className="mx-auto grid w-full max-w-xl gap-2 px-3 pt-3 pb-[calc(16px+env(safe-area-inset-bottom))]">{children}</div>
      </div>
    </dialog>
  );
}

/** The photo, with a spinner until it's there. */
function BigPhoto({ src }: { src: string }) {
  const [state, setState] = useState<"loading" | "here" | "failed">("loading");
  return (
    <>
      {state === "loading" && <Loader2 size={36} className="animate-spin" role="status" aria-label="Loading" />}
      {state === "failed" ? (
        <p role="alert" className="px-6 text-center">
          This photo didn&apos;t load. Check your network, then open it again.
        </p>
      ) : (
        // eslint-disable-next-line @next/next/no-img-element -- private files, straight from storage
        <img src={src} alt="" onLoad={() => setState("here")} onError={() => setState("failed")} className="absolute inset-0 size-full object-contain sm:inset-x-20 sm:w-[calc(100%-160px)]" />
      )}
    </>
  );
}

/** Computers: phones swipe, and keep the photo clear. */
function Arrow({ side, onClick }: { side: "left" | "right"; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} aria-label={side === "left" ? "The one before" : "The next one"} className={`absolute top-1/2 hidden size-12 -translate-y-1/2 place-items-center rounded-pill bg-night-raised sm:grid ${side === "left" ? "left-4" : "right-4"}`}>
      {side === "left" ? <ChevronLeft size={26} aria-hidden="true" /> : <ChevronRight size={26} aria-hidden="true" />}
    </button>
  );
}
