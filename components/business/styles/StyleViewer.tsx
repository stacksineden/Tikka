"use client";

import { ChevronLeft, ChevronRight, X } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";

type Item = { src: string; full?: string; poster?: string; kind: string; cap: string };

/**
 * The full-screen viewer for the newer page styles. Any [data-view] tile on the page opens it, with
 * the other tiles of its set (data-view-set) to swipe through. Photos and videos (videos play only
 * here). Escape, the arrows and a swipe work; it fades and scales in (transform and opacity only).
 */
export function StyleViewer({ rootId = "biz", cls }: { rootId?: string; cls: string }) {
  const [view, setView] = useState<{ items: Item[]; at: number } | null>(null);
  const [shown, setShown] = useState(false);
  const back = useRef<HTMLElement | null>(null);
  const touch = useRef<number | null>(null);
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const root = document.getElementById(rootId);
    if (!root) return;
    const onClick = (e: MouseEvent) => {
      const t = (e.target as Element).closest<HTMLElement>("[data-view]");
      if (!t || !root.contains(t)) return;
      e.preventDefault();
      const set = Array.from(root.querySelectorAll<HTMLElement>(`[data-view-set="${t.dataset.viewSet}"]`)).filter((el) => el.offsetParent !== null || el === t);
      back.current = t;
      setView({
        items: set.map((el) => ({ src: el.dataset.src!, full: el.dataset.full, poster: el.dataset.poster, kind: el.dataset.kind ?? "photo", cap: el.dataset.cap ?? "" })),
        at: Math.max(0, set.indexOf(t)),
      });
    };
    root.addEventListener("click", onClick);
    return () => root.removeEventListener("click", onClick);
  }, [rootId]);

  const close = useCallback(() => {
    setShown(false);
    window.setTimeout(() => {
      setView(null);
      back.current?.focus({ preventScroll: true });
    }, matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : 280);
  }, []);
  const step = useCallback((by: number) => setView((v) => (v ? { ...v, at: (v.at + by + v.items.length) % v.items.length } : v)), []);

  useEffect(() => {
    if (!view) return;
    const html = document.documentElement;
    const was = html.style.overflow;
    html.style.overflow = "hidden";
    const raf = requestAnimationFrame(() => setShown(true));
    box.current?.querySelector<HTMLElement>("[data-close]")?.focus({ preventScroll: true });
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") close();
      if (e.key === "ArrowRight") step(1);
      if (e.key === "ArrowLeft") step(-1);
    };
    window.addEventListener("keydown", onKey);
    return () => {
      cancelAnimationFrame(raf);
      html.style.overflow = was;
      window.removeEventListener("keydown", onKey);
    };
    // Only when it opens or closes, not on every step.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [!!view]);

  if (!view) return null;
  const it = view.items[view.at];
  const many = view.items.length > 1;
  return (
    <div
      ref={box}
      className={`sv ${cls}-sv ${shown ? "sv-on" : ""}`}
      role="dialog"
      aria-modal="true"
      aria-label="Photo viewer"
      onTouchStart={(e) => (touch.current = e.touches[0].clientX)}
      onTouchEnd={(e) => {
        if (touch.current === null) return;
        const dx = e.changedTouches[0].clientX - touch.current;
        touch.current = null;
        if (Math.abs(dx) > 50 && many) step(dx < 0 ? 1 : -1);
      }}
    >
      <button type="button" className="sv-x" onClick={close} aria-label="Close" data-close>
        <X size={22} strokeWidth={1.5} aria-hidden="true" />
      </button>
      <figure className="sv-fig" key={view.at}>
        {it.kind === "video" ? (
          <video src={it.src} poster={it.poster} controls autoPlay playsInline className="sv-media" />
        ) : (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={it.src} srcSet={it.full && it.full !== it.src ? `${it.src} 1000w, ${it.full} 1600w` : undefined} sizes="100vw" alt={it.cap} className="sv-media" />
        )}
      </figure>
      <div className="sv-foot">
        <span className="sv-cap">{it.cap}</span>
        {many && (
          <span className="sv-n">
            {String(view.at + 1).padStart(2, "0")} / {String(view.items.length).padStart(2, "0")}
          </span>
        )}
      </div>
      {many && (
        <>
          <button type="button" className="sv-nav sv-prev" onClick={() => step(-1)} aria-label="Previous">
            <ChevronLeft size={26} strokeWidth={1.5} aria-hidden="true" />
          </button>
          <button type="button" className="sv-nav sv-next" onClick={() => step(1)} aria-label="Next">
            <ChevronRight size={26} strokeWidth={1.5} aria-hidden="true" />
          </button>
        </>
      )}
    </div>
  );
}
