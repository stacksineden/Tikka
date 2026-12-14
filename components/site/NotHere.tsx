// When a page isn't there (14 Dec 2026): Tikka's own branded page instead of Next's bare "404",
// for a mistyped or old link (app/not-found.tsx) and for a business page that's switched off
// (UnavailablePage). Plain words, a way home, a way to find a business, and who to ask.

import { Compass, PauseCircle } from "lucide-react";
import Link from "next/link";
import { Logo } from "./Logo";

export function NotHere({ kind = "missing" }: { kind?: "missing" | "unavailable" }) {
  const unavailable = kind === "unavailable";
  const Icon = unavailable ? PauseCircle : Compass;
  return (
    <div className="flex min-h-dvh flex-col bg-surface text-ink">
      <header className="mx-auto flex w-full max-w-xl items-center px-5 pt-5">
        <Link href="/" aria-label="Tikka home" className="inline-flex min-h-11 items-center">
          <Logo height={26} />
        </Link>
      </header>
      <section aria-labelledby="not-here-title" className="mx-auto grid w-full max-w-xl flex-1 content-center justify-items-center gap-5 px-5 py-10 text-center">
        <span className="grid size-20 place-items-center rounded-pill bg-brand-soft text-brand">
          <Icon size={38} aria-hidden="true" />
        </span>
        <div className="grid gap-2">
          <h1 id="not-here-title" className="text-heading">{unavailable ? "This page isn't available right now" : "We can't find that page"}</h1>
          <p className="text-body-lg text-ink-muted">
            {unavailable
              ? "This business's page is switched off for now. If you've booked with them, message them directly."
              : "The link may be old, or a letter may be missing. Check it, or start again from Tikka's home page."}
          </p>
        </div>
        <div className="grid w-full max-w-sm gap-2.5">
          <Link href="/" className="btn btn-lg w-full rounded-pill">
            Go to Tikka&apos;s home page
          </Link>
          <Link href="/find" className="btn btn-secondary btn-lg w-full rounded-pill">
            Find a business near you
          </Link>
        </div>
        <p className="text-caption text-ink-muted">
          Run a business on Tikka?{" "}
          <Link href="/app" className="font-semibold text-brand underline underline-offset-4">
            Open your dashboard
          </Link>
          <br />
          Need help?{" "}
          <a href="mailto:hello@usetikka.com?subject=A%20page%20I%20couldn%27t%20open" className="font-semibold text-brand underline underline-offset-4">
            hello@usetikka.com
          </a>
        </p>
      </section>
    </div>
  );
}
