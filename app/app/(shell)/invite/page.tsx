import type { Metadata } from "next";
import { Check, Gift } from "lucide-react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { InviteLink } from "@/components/plus/PlusActions";
import { LoadingGrid } from "@/components/ui/Loading";
import { isDbId } from "@/lib/data";
import { shortDate } from "@/lib/format";
import { dbMyReferral } from "@/lib/pilot-db";
import { getOwnerUser } from "@/lib/session";
import { siteUrl } from "@/lib/supabase/env";

// "Invite a business" (back on 11 Dec 2026; supabase/migrations/20261224150000_active_and_referrals.sql):
// the owner's own link and code, how it works, and who joined. Each business that joins through it
// and gets going (private.is_active()) gives the owner 30 days of Tikka Plus with that month's drop,
// added by the daily job (reward_referrals()). No limit. Owners only.

export const metadata: Metadata = { title: "Invite a business" };

/** What a month of Tikka Plus gives them, spelled out (never just "Plus"). */
const PLUS_GIVES = [
  "Everyone to message, with the words ready",
  "A loyalty card for your regulars, on their WhatsApp",
  "Get clients' photos and videos off your phone: 50 GB",
  "60 new photos and videos on your page",
];

async function Invite() {
  await connection();
  const user = await getOwnerUser();
  if (!user) redirect("/app/redeem");
  const invite = isDbId(user.id) ? await dbMyReferral() : null;
  const url = invite ? `${siteUrl()}/join/${invite.code}` : null;

  return (
    <div className="mx-auto grid max-w-xl grid-cols-1 gap-5 px-4 pb-10 pt-4 sm:px-6 lg:pt-8">
      <div>
        <h1 className="text-heading">Invite a business</h1>
        <p className="text-body mt-1 text-ink-muted">Know a business that should take bookings and deposits? Send them your link. When they get going, you get a month of Tikka Plus free.</p>
      </div>

      <section className="grid gap-3 rounded-card border border-line bg-surface-raised p-5">
        <div className="flex items-center gap-3">
          <span className="grid size-11 shrink-0 place-items-center rounded-full bg-gold-soft text-gold-text">
            <Gift size={22} aria-hidden="true" />
          </span>
          <h2 className="text-title">A free month for every business</h2>
        </div>
        <ul className="grid gap-1.5">
          {PLUS_GIVES.map((g) => (
            <li key={g} className="text-body flex gap-2">
              <Check size={18} className="mt-0.5 shrink-0 text-success" aria-hidden="true" />
              {g}
            </li>
          ))}
        </ul>
        <p className="text-caption text-ink-muted">Each month is 30 days on top of any Tikka Plus you have. There&apos;s no limit.</p>
      </section>

      {url && invite ? (
        <section className="grid gap-3 rounded-card border border-line bg-surface-raised p-5">
          <h2 className="text-title">Your link</h2>
          <InviteLink url={url} joined={0} rewarded={0} />
          <p className="text-caption text-ink-muted">
            Or give them your code, <b className="font-mono text-ink">{invite.code}</b>. They type it as their referral code when they set up.
          </p>
        </section>
      ) : (
        <p className="text-body rounded-md bg-surface-sunken px-4 py-3 text-ink-muted">Your invite link shows here once your business is on Tikka.</p>
      )}

      <section className="grid gap-3 rounded-card border border-line bg-surface-raised p-5">
        <h2 className="text-title">How it works</h2>
        <ol className="grid gap-3">
          {[
            ["They sign up with your link", "Within 30 days of opening it, on the same phone. Or they type your code when they set up."],
            ["They get going", "Their page has 3 photos and prices, bookings are on, their link is in their Instagram or WhatsApp bio, and a client books them."],
            ["You get a month free", "30 days of Tikka Plus, added by itself the next morning."],
          ].map(([t, d], i) => (
            <li key={t} className="flex gap-3">
              <span className="grid size-8 shrink-0 place-items-center rounded-full bg-brand-soft font-mono text-label text-brand">{i + 1}</span>
              <span className="text-body">
                <b className="block">{t}</b>
                <span className="text-ink-muted">{d}</span>
              </span>
            </li>
          ))}
        </ol>
      </section>

      {invite && (
        <section className="grid gap-3 rounded-card border border-line bg-surface-raised p-5">
          <h2 className="text-title">Who joined with your link</h2>
          {invite.businesses.length === 0 ? (
            <p className="text-body text-ink-muted">Nobody yet. Businesses show here as soon as they set up.</p>
          ) : (
            <>
              <p className="text-body text-ink-muted">
                {invite.joined} joined · {invite.rewarded} free {invite.rewarded === 1 ? "month" : "months"} earned
              </p>
              <ul className="grid gap-2">
                {invite.businesses.map((b, i) => (
                  <li key={i} className="flex items-center justify-between gap-3 rounded-md border border-line px-4 py-3">
                    <span className="min-w-0">
                      <b className="text-body block truncate">{b.name}</b>
                      <span className="text-caption text-ink-muted">Joined {shortDate(b.joinedAt)}</span>
                    </span>
                    <span
                      className={`shrink-0 rounded-pill px-2.5 py-1 text-[12px] font-semibold ${b.rewardedAt ? "bg-success-soft text-success" : "bg-surface-sunken text-ink-muted"}`}
                    >
                      {b.rewardedAt ? `Month earned ${shortDate(b.rewardedAt)}` : b.active ? "Earned: added tomorrow" : "Getting set up"}
                    </span>
                  </li>
                ))}
              </ul>
            </>
          )}
        </section>
      )}

      <Link href="/app/plus" className="text-label justify-self-start text-brand underline">
        See everything in Tikka Plus
      </Link>
    </div>
  );
}

export default function InvitePage() {
  return (
    <Suspense fallback={<LoadingGrid tiles={0} className="mx-auto max-w-xl px-4 py-6" />}>
      <Invite />
    </Suspense>
  );
}
