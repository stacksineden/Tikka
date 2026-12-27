import type { Metadata } from "next";
import { Logo } from "@/components/site/Logo";
import Link from "next/link";
import { HeroPhones } from "@/components/landing/HeroPhones";
import { APP_METADATA } from "@/lib/splash";

// A shared sign-up or invite link speaks to the owner (27 Dec 2026), not to someone booking.
const TITLE = "Get booked while your hands are busy";
const DESCRIPTION = "For makeup, lashes, nails, hair and gele. Clients see your price, pick a time and pay the deposit while you work. Free to start.";
export const metadata: Metadata = {
  ...APP_METADATA,
  description: DESCRIPTION,
  openGraph: { title: TITLE, description: DESCRIPTION, siteName: "Tikka", type: "website" },
  twitter: { card: "summary_large_image", title: TITLE, description: DESCRIPTION },
};

export default function AuthLayout({ children }: LayoutProps<"/">) {
  return (
    <div className="grid min-h-dvh lg:grid-cols-[1fr_minmax(0,560px)]">
      <div className="flex flex-col px-4 py-6 sm:px-10">
        {/* Sign in, sign up and passwords are for businesses: the logo goes to For businesses. */}
        <Link href="/" className="self-start" aria-label="Tikka for businesses">
          <Logo priority />
        </Link>
        <main className="mx-auto flex w-full max-w-[400px] flex-1 flex-col justify-center py-10">{children}</main>
        <p className="text-caption text-center text-ink-muted">© 2026 Tikka</p>
      </div>

      {/* The homepage hero's story, so signing up feels like the same place. Wide screens only: on a phone the form comes first. */}
      <aside className="relative hidden bg-night lg:block">
        <div className="sticky top-0 flex h-dvh flex-col items-center justify-center overflow-hidden px-8">
          <HeroPhones base="/landing/hero" solo />
          <p className="text-heading relative mt-9 text-center text-on-night">
            Get booked while
            <br />
            your hands are busy
          </p>
        </div>
      </aside>
    </div>
  );
}
