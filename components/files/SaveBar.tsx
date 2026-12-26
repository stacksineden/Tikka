"use client";

import { Check, CircleAlert, Download, X } from "lucide-react";

const R = 20;
const ROUND = 2 * Math.PI * R;

/** How much of a file is in, on the photo itself. */
export function ProgressRing({ share }: { share: number }) {
  const p = Math.max(0, Math.min(1, share));
  return (
    <span className="relative grid size-14 place-items-center">
      <svg viewBox="0 0 48 48" className="absolute inset-0 -rotate-90" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="4">
        <circle cx="24" cy="24" r={R} opacity="0.3" />
        <circle cx="24" cy="24" r={R} strokeLinecap="round" strokeDasharray={ROUND} strokeDashoffset={ROUND * (1 - Math.max(0.03, p))} />
      </svg>
      <span className="text-caption font-semibold tabular-nums">{Math.floor(p * 100)}%</span>
    </span>
  );
}

export type SaveView = { kind: "getting"; thumb?: string; title: string; /** null: the browser doesn't say. */ share: number | null } | { kind: "ready"; thumb?: string; title: string; how: string } | { kind: "note"; text: string; failed: boolean } | null;

/** The bar at the bottom of the customer's page: what's downloading, wherever they've scrolled to. */
export function SaveBar({ view, onSave, onStop }: { view: SaveView; onSave: () => void; onStop?: () => void }) {
  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-0 z-20 px-3 pb-[calc(12px+env(safe-area-inset-bottom))] lg:left-auto lg:right-6 lg:w-[420px] lg:pb-6">
      <span className="sr-only" role="status">
        {view ? (view.kind === "note" ? view.text : view.title) : ""}
      </span>
      {view && (
        <div className="save-bar pointer-events-auto relative overflow-hidden rounded-card border border-line bg-surface-raised text-ink shadow-raised">
          <div className="flex min-h-16 items-center gap-3 py-2 pr-1 pl-3">
            {view.kind === "note" && view.failed ? (
              <CircleAlert size={20} className="shrink-0 text-danger" aria-hidden="true" />
            ) : view.kind === "note" && !view.text.startsWith("Done") ? (
              <Download size={20} className="shrink-0 text-ink-muted" aria-hidden="true" />
            ) : view.kind === "note" ? (
              <Check size={20} className="shrink-0 text-success" aria-hidden="true" />
            ) : view.thumb ? (
              // eslint-disable-next-line @next/next/no-img-element -- preview files
              <img src={view.thumb} alt="" className="size-11 shrink-0 rounded-md object-cover" />
            ) : (
              <Download size={20} className="shrink-0" aria-hidden="true" />
            )}
            <span className="grid min-w-0 flex-1" aria-hidden="true">
              {view.kind === "note" ? (
                <span className="text-body">{view.text}</span>
              ) : (
                <>
                  <b className="text-body">{view.title}</b>
                  <span className="text-caption text-ink-muted tabular-nums">{view.kind === "ready" ? view.how : view.share === null ? "Keep this page open" : `${Math.floor(view.share * 100)}% · keep this page open`}</span>
                </>
              )}
            </span>
            {view.kind === "ready" && (
              <button type="button" onClick={onSave} className="biz-btn rounded-pill! min-h-12 shrink-0 px-5" style={{ background: "var(--biz)", color: "var(--on-biz)" }}>
                Save
              </button>
            )}
            {onStop && (
              <button type="button" onClick={onStop} className="grid size-11 shrink-0 place-items-center text-ink-muted" aria-label={view.kind === "getting" ? "Stop downloading" : "Close"}>
                <X size={18} aria-hidden="true" />
              </button>
            )}
          </div>
          {view.kind === "getting" && view.share !== null && <span className="absolute inset-x-0 bottom-0 h-1 origin-left transition-transform" style={{ background: "var(--biz)", transform: `scaleX(${Math.max(0.02, view.share)})` }} aria-hidden="true" />}
        </div>
      )}
    </div>
  );
}
