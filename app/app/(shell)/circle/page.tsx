import { YOUR_CIRCLE } from "@/lib/features";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { CircleScreen } from "@/components/circle/CircleScreen";
import { PlusGate } from "@/components/plus/PlusGate";
import { LoadingGrid } from "@/components/ui/Loading";
import { dayLabel } from "@/lib/bookings";
import { circleUrl } from "@/lib/circle";
import { getCircle, getCircleLink } from "@/lib/circle-data";
import { owedLine, passHref } from "@/lib/pass-job";
import { getPasses } from "@/lib/pass-job-data";
import { getBusiness } from "@/lib/data";
import { plusUnlocked } from "@/lib/plus";
import { getOwnerUser } from "@/lib/session";
import { siteUrl } from "@/lib/supabase/env";

// Your circle (lib/circle.ts): people the owner brings on jobs. Owners only; adding is Tikka Plus.

export const metadata: Metadata = { title: "Your circle" };

async function Circle() {
  await connection();
  const user = await getOwnerUser();
  if (!user) redirect("/app/redeem");
  const b = await getBusiness(user);
  if (!b) redirect("/app");
  const [people, passes] = await Promise.all([getCircle(user, b), getPasses(user, b)]);
  // Hidden (lib/features.ts), except for an owner who already has people in it or passed a job.
  if (!YOUR_CIRCLE && !people.length && !passes.length) redirect("/app");
  const passed = passes.filter((p) => p.state === "moved").reverse();
  const plus = plusUnlocked(b);
  const token = plus ? await getCircleLink(user, b) : null;
  return (
    <div className="mx-auto grid max-w-2xl gap-5 px-4 pb-10 pt-4 sm:px-6 lg:pt-8">
      {!plus && (
        <PlusGate
          title="Bring your circle, send one price"
          lines={["Share one link, and your gele artist, photographer or anyone you trust adds themselves", "Ask them in one tap and see who's in", "Your client pays you once, and sees who's coming, not what each person gets", "Can't do a job? Pass it to one of them and keep a share"]}
        />
      )}
      {(plus || people.length > 0) && <CircleScreen people={people} canAdd={plus} business={b.name} link={token ? circleUrl(siteUrl(), token) : null} />}
      {passed.length > 0 ? (
        <section className="grid gap-2" aria-labelledby="c-passed">
          <h2 id="c-passed" className="text-title">
            Jobs you passed
          </h2>
          <ul className="divide-y divide-line overflow-hidden rounded-card border border-line bg-surface-raised">
            {passed.map((p) => (
              <li key={p.id}>
                <Link href={passHref(p.bookingId)} className="flex min-h-14 items-center gap-3 px-4 py-3">
                  <span className="min-w-0 flex-1">
                    <b className="block [overflow-wrap:anywhere]">
                      {p.name} · {p.service}
                    </b>
                    <span className="text-caption block text-ink-muted">
                      For {p.firstName}, {dayLabel(p.startsAt)}
                    </span>
                  </span>
                  <span className={`text-caption shrink-0 rounded-pill px-2.5 py-1 font-semibold ${p.settledAt || !p.owedKobo ? "bg-success-soft text-success" : "bg-gold-soft text-gold-text"}`}>{p.settledAt || !p.owedKobo ? "Settled" : owedLine(p)}</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ) : (
        plus && people.length > 0 && <p className="text-caption text-ink-muted">Can&apos;t do a booking? Pass it to one of them: on Calendar, tap More on the booking, then Pass this job to someone.</p>
      )}
    </div>
  );
}

export default function CirclePage() {
  return (
    <Suspense fallback={<LoadingGrid className="mx-auto max-w-2xl px-4 pt-4" />}>
      <Circle />
    </Suspense>
  );
}
