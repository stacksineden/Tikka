import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { SignInForm } from "@/components/auth/Forms";
import { demoAllowed } from "@/lib/session";
import { startNewDemoBusiness } from "../actions";

export const metadata: Metadata = { title: "Sign in" };

export default function SignInPage() {
  return (
    <>
      <h1 className="text-heading">Welcome back</h1>
      <p className="text-body mt-2 text-ink-muted">Sign in to see who&apos;s booked, what&apos;s been paid and your customers.</p>
      <div className="mt-8">
        <Suspense>
          <SignInForm />
        </Suspense>
      </div>
      <p className="text-body mt-8 text-ink-muted">
        New to Tikka?{" "}
        <Link href="/sign-up" className="font-semibold text-brand hover:underline">
          Create an account
        </Link>
      </p>
      {/* DEMO (development only): the setup new owners get on production (bank transfers on since
          14 Dec 2026), in memory only. The old Glow Studio and card-setup buttons were removed on
          20 Dec 2026: nobody new sees those screens any more. */}
      {demoAllowed && (
        <form action={startNewDemoBusiness} className="mt-8 rounded-md border border-dashed border-line-strong p-4">
          <p className="text-caption text-ink-muted">Development only: go through setup as a brand-new business, as owners do on the live site. Nothing is saved.</p>
          <button type="submit" className="btn btn-primary mt-3 w-full">
            Start a new business (demo)
          </button>
        </form>
      )}
    </>
  );
}
