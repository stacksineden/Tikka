import "@/components/business/site.css";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { JobView } from "@/components/circle/JobView";
import { LoadingGrid } from "@/components/ui/Loading";
import { dayLabel } from "@/lib/bookings";
import { PassedJobView } from "@/components/circle/PassedJobView";
import { getTeamJob } from "@/lib/circle-data";
import { getPassedJob } from "@/lib/pass-job-data";
import { getBusiness, isDbId } from "@/lib/data";
import { getOwnerUser } from "@/lib/session";

// Someone's own job on a team (lib/circle.ts), or a job passed to them (lib/pass-job.ts), from the lead's WhatsApp. No sign-in: the link is the
// key. Signed in to their own business, they can put it on their calendar. Never indexed.

export async function generateMetadata({ params }: PageProps<"/job/[token]">): Promise<Metadata> {
  const { token } = await params;
  const x = await getTeamJob(token, null);
  if (!x) {
    const p = await getPassedJob(token, null);
    if (!p) return { title: "Your job", robots: { index: false, follow: false } };
    const title = `A job from ${p.lead.name}`;
    const description = `${p.job.service}, ${dayLabel(p.job.startsAt)}.`;
    return { title: { absolute: title }, description, openGraph: { title, description, type: "website" }, robots: { index: false, follow: false } };
  }
  const title = `A job with ${x.lead.name}`;
  const description = `${x.job.does}, ${dayLabel(x.job.startsAt)}.`;
  return { title: { absolute: title }, description, openGraph: { title, description, type: "website" }, robots: { index: false, follow: false } };
}

async function Job({ params }: { params: PageProps<"/job/[token]">["params"] }) {
  const { token } = await params;
  const user = await getOwnerUser().catch(() => null);
  const mine = user && isDbId(user.id) ? await getBusiness(user).catch(() => null) : null;
  const x = await getTeamJob(token, mine);
  if (!x) {
    const p = await getPassedJob(token, mine);
    if (!p) notFound();
    return <PassedJobView job={p.job} lead={p.lead} mine={mine && mine.id !== p.lead.id ? mine.name : null} />;
  }
  return <JobView job={x.job} lead={x.lead} mine={mine && mine.id !== x.lead.id ? mine.name : null} />;
}

export default function Page(props: PageProps<"/job/[token]">) {
  return (
    <main data-theme="light" className="min-h-dvh bg-surface-sunken text-ink">
      <Suspense fallback={<LoadingGrid bare tiles={0} rows={4} className="mx-auto max-w-md px-4 py-8" />}>
        <Job params={props.params} />
      </Suspense>
    </main>
  );
}
