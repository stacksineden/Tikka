import "@/components/business/site.css";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { bizSerif } from "@/components/business/fonts";
import { JoinCircle } from "@/components/circle/JoinCircle";
import { LoadingGrid } from "@/components/ui/Loading";
import { getCircleInvite } from "@/lib/circle-data";
import { getBusiness, isDbId } from "@/lib/data";
import { getOwnerUser } from "@/lib/session";

// Joining someone's circle (lib/circle.ts), from the link they sent. No sign-in, nothing about any job
// or anyone else in the circle. Never indexed.

export async function generateMetadata({ params }: PageProps<"/circle/[token]">): Promise<Metadata> {
  const x = await getCircleInvite((await params).token);
  const robots = { index: false, follow: false };
  if (!x) return { title: "Join a circle", robots };
  const title = `Join ${x.lead.name}'s circle`;
  const description = `Add your name and what you do, so ${x.lead.name} can call you for jobs.`;
  return { title: { absolute: title }, description, openGraph: { title, description, type: "website" }, robots };
}

async function Invite({ params }: { params: PageProps<"/circle/[token]">["params"] }) {
  const { token } = await params;
  const x = await getCircleInvite(token);
  if (!x) notFound();
  const user = await getOwnerUser().catch(() => null);
  const mine = user && isDbId(user.id) ? await getBusiness(user).catch(() => null) : null;
  const { lead } = x;
  return (
    <div className={`${bizSerif.variable} mx-auto grid max-w-md gap-5 px-4 pb-16 pt-8`} style={{ "--biz": lead.brandColor, "--on-biz": lead.onBrandColor } as React.CSSProperties}>
      <Link href={`/${lead.slug}`} className="text-label text-ink-muted">
        ← {lead.name}
      </Link>
      <section className="overflow-hidden rounded-card border border-line bg-surface-raised shadow-raised">
        <div className="px-5 pb-5 pt-5" style={{ background: "var(--biz)", color: "var(--on-biz)" }}>
          <h1 className="biz-serif text-[30px] leading-tight tracking-[-0.01em]">Join {lead.name}&apos;s circle</h1>
          <p className="text-body mt-1 opacity-90">The people {lead.name} calls when there&apos;s a job.</p>
        </div>
        <div className="px-5 py-5">
          {x.open ? <JoinCircle token={token} lead={lead.name} invite={x.ref} onTikka={!!mine} /> : <p className="text-body">This circle isn&apos;t taking new people right now. Message {lead.name} instead.</p>}
        </div>
      </section>
    </div>
  );
}

export default function Page(props: PageProps<"/circle/[token]">) {
  return (
    <main data-theme="light" className="min-h-dvh bg-surface-sunken text-ink">
      <Suspense fallback={<LoadingGrid bare tiles={0} rows={4} className="mx-auto max-w-md px-4 py-8" />}>
        <Invite params={props.params} />
      </Suspense>
    </main>
  );
}
