import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { ClaimFlow } from "@/components/claim/ClaimFlow";
import { faceFromBusiness } from "@/components/tikka/TikkaCard";
import { claimProfile } from "@/lib/claim";
import { getBookingRules, getTikkaForBooking } from "@/lib/bookings-data";
import { whenLabel } from "@/lib/bookings";
import { getBusinessReviews, getCardBusinessName, getCardPage } from "@/lib/data";
import { qrSvg } from "@/lib/qr";
import { counterLink } from "@/lib/codes";
import { siteUrl } from "@/lib/supabase/env";
import { getComeBack } from "@/lib/come-back";

// A claimer's card (PRD A2), linked from the WhatsApp message. The token is the only key:
// it shows this one card and nothing about any other claimer.

// Plain words if they forward it: someone who's never heard of Tikka sees whose reward it is.
export async function generateMetadata({ params }: PageProps<"/t/[token]">): Promise<Metadata> {
  const { token } = await params;
  const name = await getCardBusinessName(token);
  const title = name ? `Your reward from ${name}` : "Your reward";
  return { title: { absolute: title }, openGraph: { title }, robots: { index: false, follow: false } };
}

async function Card({ params }: PageProps<"/t/[token]">) {
  const { token } = await params;
  const page = await getCardPage(token);
  if (!page) notFound();
  const [reviews, rules] = await Promise.all([getBusinessReviews(page.ownerId), getBookingRules(page.ownerId, page.business)]);
  // Bookings on: "Book a time to use it" (or the booking it already has). Unused, unexpired Tikkas only.
  const tikka = rules ? await getTikkaForBooking(token, page.ownerId, page.business) : null;
  // Used: their next visit, any reward and the loyalty card (the second visit).
  const comeBack = page.status.redeemedAt ? await getComeBack("claim", token) : null;
  return (
    <ClaimFlow
      view="card"
      firstVisit={page.firstVisit}
      businessSlug={page.businessSlug}
      face={faceFromBusiness(page.business)}
      profile={claimProfile(page.business)}
      reviews={reviews.slice(0, 20).map((r) => ({ name: r.name, text: r.text, rating: r.rating, fromBooking: r.fromBooking }))}
      drop={page.drop}
      source="wa"
      claimed={{ card: page.card, status: page.status, qr: await qrSvg(counterLink(page.card.code, siteUrl())) }}
      comeBack={comeBack}
      booking={tikka ? { booked: tikka.booking ? { when: whenLabel(tikka.booking.startsAt), token: tikka.booking.token } : undefined } : undefined}
    />
  );
}

export default function Page(props: PageProps<"/t/[token]">) {
  return (
    <Suspense fallback={<div className="tk-page" aria-busy="true" />}>
      <Card {...props} />
    </Suspense>
  );
}
