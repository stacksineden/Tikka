import type { Metadata } from "next";
import { cookies } from "next/headers";
import { notFound } from "next/navigation";
import { redirectIfMoved } from "@/lib/moved";
import { Suspense } from "react";
import { getBookingRules } from "@/lib/bookings-data";
import { ClaimFlow } from "@/components/claim/ClaimFlow";
import { claimMode, turnstileSiteKey } from "@/lib/claim-mode";
import { faceFromBusiness } from "@/components/tikka/TikkaCard";
import { claimCookie, claimProfile, parseSource, VISITOR_COOKIE } from "@/lib/claim";
import { getBrowserClaim, getBusinessBySlug, getBusinessReviews, getPublicDrop, posterOf, recordEvent } from "@/lib/data";
import { count, place, shortDate } from "@/lib/format";
import { qrSvg } from "@/lib/qr";
import { counterLink } from "@/lib/codes";
import { siteUrl } from "@/lib/supabase/env";
import { getSessionUser } from "@/lib/session";

// The claim page (PRD A1). Server-rendered: the sealed wrapper is in the first HTML, before
// any JavaScript runs. The client only drives the beats (components/claim/ClaimFlow.tsx).

export async function generateMetadata({ params }: PageProps<"/d/[business]/[drop]">): Promise<Metadata> {
  const { business, drop } = await params;
  const found = await getPublicDrop(business, drop);
  if (!found) return { title: "Offer not found" };
  const { business: b, drop: d } = found;
  // Plain words for people who've never heard of Tikka: this is what WhatsApp and the browser tab
  // show when the link is shared, so it matches the page's own headline ("Get a reward from …").
  const title = `Get a reward from ${b.name}`;
  const description = `${b.name} in ${place(b.area, b.city)} is giving rewards to ${count(d.total)} people, until ${shortDate(d.endsAt)}. Open the link to see yours, then use it at ${b.name}.`;
  const image = `/api/og/drop?b=${encodeURIComponent(business)}&d=${encodeURIComponent(drop)}`;
  return {
    title: { absolute: title },
    description,
    openGraph: { title, description, type: "website", images: [{ url: image, width: 1200, height: 630, alt: `A reward from ${b.name}` }] },
    twitter: { card: "summary_large_image", title, description, images: [image] },
    robots: { index: false },
  };
}

async function Claim({ params, searchParams }: PageProps<"/d/[business]/[drop]">) {
  const [{ business: businessSlug, drop: dropSlug }, query, jar] = await Promise.all([params, searchParams, cookies()]);
  const found = await getPublicDrop(businessSlug, dropSlug);
  if (!found) {
    await redirectIfMoved(businessSlug, (to) => `/d/${to}/${encodeURIComponent(dropSlug)}`, query);
    notFound();
  }
  const { business: b, drop } = found;

  const source = parseSource(query.c);
  const visitorId = jar.get(VISITOR_COOKIE)?.value;
  // QR visits from a poster: kept only if it's this business's poster.
  const posterId = source === "qr" ? await posterOf(businessSlug, typeof query.p === "string" ? query.p : undefined) : undefined;
  // The business's own team, signed in, isn't counted (the check is in record_drop_event()).
  if (visitorId) await recordEvent(drop.id, "view", source, visitorId, posterId, (await getSessionUser())?.id);

  const owner = await getBusinessBySlug(businessSlug);
  const [reviews, card, rules] = await Promise.all([
    owner ? getBusinessReviews(owner.ownerId) : [],
    getBrowserClaim(drop.id, jar.get(claimCookie(drop.id))?.value, visitorId),
    owner ? getBookingRules(owner.ownerId, owner.business) : null,
  ]);

  return (
    <ClaimFlow
      businessSlug={businessSlug}
      face={faceFromBusiness(b)}
      profile={claimProfile(b)}
      reviews={reviews.slice(0, 20).map((r) => ({ name: r.name, text: r.text, rating: r.rating, fromBooking: r.fromBooking }))}
      drop={drop}
      source={source}
      posterId={posterId}
      claimed={card ? { ...card, qr: await qrSvg(counterLink(card.card.code, siteUrl())) } : undefined}
      claimMode={claimMode()}
      turnstileSiteKey={claimMode() === "page" ? turnstileSiteKey() : undefined}
      booking={rules ? {} : undefined}
    />
  );
}

export default function Page(props: PageProps<"/d/[business]/[drop]">) {
  return (
    <Suspense fallback={<div className="tk-page" aria-busy="true" />}>
      <Claim {...props} />
    </Suspense>
  );
}
