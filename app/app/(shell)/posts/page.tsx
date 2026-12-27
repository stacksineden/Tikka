import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { PlusGate } from "@/components/plus/PlusGate";
import { ReadyPosts } from "@/components/posts/ReadyPosts";
import { LoadingGrid } from "@/components/ui/Loading";
import { getBusiness, getBusinessReviews, leadsNow } from "@/lib/data";
import { watParts } from "@/lib/bookings";
import { statusWeek } from "@/lib/status-calendar";
import { statusInput } from "@/lib/status-calendar-data";
import { plusUnlocked } from "@/lib/plus";
import { postReviews, postServices, quoteText, reviewerName, workPhotos } from "@/lib/ready-posts";
import { getOwnerUser } from "@/lib/session";
import { READY_POSTS } from "@/lib/features";

// Ready posts (Tikka Plus phase 2 step 3, docs/PLUS_PHASES.md): pictures for WhatsApp status and
// Instagram in the business's own brand and page style, from its own services, reviews, free times
// and work photos. Owners only; drawn by /api/posts/image.

export const metadata: Metadata = { title: "Ready posts" };

async function Posts() {
  if (!READY_POSTS) redirect("/app");
  await connection();
  const user = await getOwnerUser();
  if (!user) redirect("/app/redeem");
  const b = await getBusiness(user);
  if (!b) redirect("/app");
  if (!plusUnlocked(b)) {
    return (
      <div className="mx-auto grid max-w-2xl gap-5 px-4 pb-10 pt-4 sm:px-6 lg:pt-8">
        <h1 className="text-title">Ready posts</h1>
        <PlusGate
          title="Posts for your status, ready every week"
          lines={[
            "Your services and prices, your free times this week, your best reviews and your before and afters",
            "In your colours and your page style, made from your own work",
            "Tap Share and post it on WhatsApp or Instagram",
          ]}
        />
      </div>
    );
  }
  const now = await leadsNow(user);
  const [reviews, plan] = await Promise.all([
    getBusinessReviews(user.id, { ownerView: true })
      .catch(() => [])
      .then(postReviews),
    statusInput(user, b, now, { free: true }),
  ]);
  return (
    <div className="mx-auto grid max-w-3xl gap-5 px-4 pb-10 pt-4 sm:px-6 lg:pt-8">
      <ReadyPosts
        slug={b.slug}
        link={`usetikka.com/${b.slug}`}
        services={postServices(b).flatMap((s) => (s.id ? [{ id: s.id, name: s.name }] : []))}
        reviews={reviews.map((r) => ({ id: r.id, line: `${reviewerName(r)}: ${quoteText(r.text ?? "").slice(0, 50)}` }))}
        photos={workPhotos(b).map((p) => ({ id: p.id, thumb: p.thumbUrl || p.url }))}
        week={statusWeek(plan)}
        today={watParts(now).day}
      />
    </div>
  );
}

export default function ReadyPostsPage() {
  return (
    <Suspense fallback={<LoadingGrid className="mx-auto max-w-3xl px-4 pt-4" />}>
      <Posts />
    </Suspense>
  );
}
