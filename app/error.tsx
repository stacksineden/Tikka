"use client";

// Every page's error screen (there's one root layout), instead of Next's bare "Application error".
//
// The usual cause (15 Dec 2026): a page left open across a deployment. Its buttons and forms call
// server actions by an id from the old build; the new build doesn't have that id, so Next throws
// UnrecognizedActionError (or a missing script chunk fails to load). The action never ran, so a
// reload is safe and is all it takes: we do it once by ourselves, then ask if it happens again.

import { RefreshCw } from "lucide-react";
import { unstable_isUnrecognizedActionError } from "next/navigation";
import { useEffect, useState } from "react";

const RELOADED = "tikka.reloaded-for-update";

function fromOldVersion(error: Error): boolean {
  if (unstable_isUnrecognizedActionError(error)) return true;
  const { name, message } = error as Error;
  if (name === "UnrecognizedActionError" || name === "ChunkLoadError") return true;
  return /Server Action .* was not found|Failed to find Server Action|Loading (CSS )?chunk|dynamically imported module/i.test(message ?? "");
}

/** Reload by ourselves once a minute at most, so a page that keeps failing never loops. */
function mayReload(): boolean {
  if (typeof window === "undefined") return false;
  return Date.now() - Number(sessionStorage.getItem(RELOADED) ?? 0) > 60_000;
}

export default function ErrorPage({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  const stale = fromOldVersion(error);
  const [reloading] = useState(() => stale && mayReload());

  useEffect(() => {
    if (!reloading) return;
    sessionStorage.setItem(RELOADED, String(Date.now()));
    window.location.reload();
  }, [reloading]);

  if (reloading) return <p className="grid min-h-dvh place-items-center bg-surface text-body text-ink-muted">Loading the latest Tikka…</p>;

  return (
    <div className="flex min-h-dvh flex-col bg-surface text-ink">
      <section role="alert" className="mx-auto grid w-full max-w-xl flex-1 content-center justify-items-center gap-5 px-5 py-10 text-center">
        <span className="grid size-20 place-items-center rounded-pill bg-brand-soft text-brand">
          <RefreshCw size={36} aria-hidden="true" />
        </span>
        <div className="grid gap-2">
          <h1 className="text-heading">{stale ? "Tikka was just updated" : "Something went wrong"}</h1>
          <p className="text-body-lg text-ink-muted">
            {stale ? "Reload the page to get the latest version, then try again." : "Try again. If it keeps happening, reload the page."}
          </p>
        </div>
        <div className="grid w-full max-w-sm gap-2.5">
          <button type="button" className="btn btn-lg w-full rounded-pill" onClick={() => window.location.reload()}>
            Reload the page
          </button>
          {!stale && (
            <button type="button" className="btn btn-secondary btn-lg w-full rounded-pill" onClick={reset}>
              Try again
            </button>
          )}
        </div>
        <p className="text-caption text-ink-muted">
          Still stuck?{" "}
          <a href="mailto:hello@usetikka.com?subject=A%20page%20that%20wouldn%27t%20load" className="font-semibold text-brand underline underline-offset-4">
            hello@usetikka.com
          </a>
        </p>
      </section>
    </div>
  );
}
