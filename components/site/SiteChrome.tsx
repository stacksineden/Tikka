import Image from "next/image";
import Link from "next/link";
import { Logo } from "./Logo";
import { SiteMenu } from "./SiteMenu";
import { WithHat } from "@/components/site/SantaHat";
import { SEARCH_PITCH } from "@/lib/features";
import { storesLink } from "@/lib/stores";

// Search and the marketplace are frozen (lib/features.ts): still in the footer, not in the header.
const NAV = [
  ...(SEARCH_PITCH ? [{ href: "/find", label: "Find a business" }] : []),
  { href: "/#website", label: "How it works" },
  { href: "/#pricing", label: "Pricing" },
  { href: "/#faq", label: "FAQs" },
  ...(SEARCH_PITCH ? [{ href: "/drops", label: "Offers" }] : []),
  { href: storesLink("tikka-header"), label: "Stores" },
];

/** Sits on the night stage at the top of the landing page. */
export function SiteHeader() {
  return (
    <header className="relative mx-auto flex h-16 w-full max-w-6xl items-center justify-between gap-4 px-5 sm:h-20 sm:px-6">
      <Link href="/" className="shrink-0" aria-label="Tikka home">
        <WithHat height={28}>
          <Image src="/brand/tikka-lockup-reversed.svg" alt="Tikka" width={96} height={28} priority />
        </WithHat>
      </Link>
      <nav aria-label="Main" className="hidden items-center gap-1 md:flex">
        {NAV.map((n) => (
          <a
            key={n.href}
            href={n.href}
            className="text-label rounded-md px-3 py-2 text-on-night-muted transition-colors hover:text-on-night"
          >
            {n.label}
          </a>
        ))}
      </nav>
      <div className="flex items-center gap-2">
        <Link href="/sign-in" className="text-label hidden rounded-md px-3 py-2.5 text-on-night hover:bg-night-raised md:block">
          Sign in
        </Link>
        <Link href="/sign-up" className="btn btn-paper min-h-10 px-4 text-label">
          Start free
        </Link>
        <SiteMenu links={NAV} />
      </div>
    </header>
  );
}

export function SiteFooter() {
  return (
    <footer className="border-t border-line bg-surface">
      <div className="mx-auto grid max-w-6xl gap-10 px-5 py-12 sm:px-6 md:grid-cols-[1.4fr_1fr_1fr]">
        <div className="max-w-xs">
          <Logo />
          <p className="text-body mt-4 text-ink-muted">
            Your booking page, with a business manager behind it. For makeup artists, lash techs and beauty businesses anywhere in Nigeria. Made in Nigeria.
          </p>
        </div>
        <div>
          <h2 className="text-label text-ink">For businesses</h2>
          <ul className="text-body mt-3 grid gap-2 text-ink-muted">
            <li><Link className="hover:text-ink" href="/">Tikka for businesses</Link></li>
            <li><Link className="hover:text-ink" href="/sign-up">Start free</Link></li>
            <li><Link className="hover:text-ink" href="/sign-in">Sign in</Link></li>
            <li><Link className="hover:text-ink" href="/#pricing">Pricing</Link></li>
            <li><Link className="hover:text-ink" href="/help">Help</Link></li>
          </ul>
        </div>
        <div>
          <h2 className="text-label text-ink">Tikka</h2>
          <ul className="text-body mt-3 grid gap-2 text-ink-muted">
            {SEARCH_PITCH && <li><Link className="hover:text-ink" href="/find">Find a business</Link></li>}
            {SEARCH_PITCH && <li><Link className="hover:text-ink" href="/drops">Offers near you</Link></li>}
            <li><a className="hover:text-ink" href={storesLink("tikka-footer")}>Tikka Stores</a></li>
            <li><Link className="hover:text-ink" href="/#faq">FAQs</Link></li>
            <li><Link className="hover:text-ink" href="/privacy">Privacy policy</Link></li>
            <li><Link className="hover:text-ink" href="/terms">Terms</Link></li>
            <li><Link className="hover:text-ink" href="/acceptable-use">Acceptable use</Link></li>
          </ul>
        </div>
      </div>
      <div className="border-t border-line">
        <p className="text-caption mx-auto max-w-6xl px-5 py-5 text-ink-muted sm:px-6">© 2026 Tikka. Booking on Tikka is free for customers.</p>
      </div>
    </footer>
  );
}
