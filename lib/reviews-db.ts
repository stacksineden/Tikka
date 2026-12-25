import "server-only";

import type { ReviewRecord, ReviewState } from "./redeem";
import { adminClient } from "./supabase/admin";
import { createClient } from "./supabase/server";
import type { Review } from "./types";

// Reviews for businesses in Supabase (rule 6). submit_review() checks redeemed, within 30 days,
// once per claim; report_review() checks the caller owns the business. The checks live there.

interface ReviewRow {
  id: string;
  display_name: string;
  rating: number;
  body: string | null;
  created_at: string;
  status?: "visible" | "reported" | "hidden";
  drop_title?: string | null;
  drops?: { title: string } | null;
  from_booking?: boolean | null;
  booking_id?: string | null;
  service_name?: string | null;
}

function reviewFrom(r: ReviewRow): Review {
  return {
    id: r.id,
    name: r.display_name,
    rating: r.rating,
    text: r.body ?? undefined,
    dropName: r.drops?.title ?? r.drop_title ?? r.service_name ?? "",
    fromBooking: r.from_booking === true || !!r.booking_id || undefined,
    at: r.created_at,
    status: r.status ?? "visible",
  };
}

/** The business page, the claim page and the card link: reviews on show, newest first. */
export async function dbPublicReviews(businessId: string): Promise<Review[]> {
  const sb = await createClient();
  const { data } = await sb.rpc("get_business_reviews", { p_business: businessId, p_page: 0 });
  return ((data ?? []) as ReviewRow[]).map(reviewFrom);
}

/** The owner's Reviews screen: every review, including ones Tikka hid after a report. */
export async function dbOwnerReviews(businessId: string): Promise<Review[]> {
  const sb = await createClient();
  const { data } = await sb
    .from("reviews")
    .select("id, display_name, rating, body, created_at, status, booking_id, service_name, drops(title)")
    .eq("business_id", businessId)
    .order("created_at", { ascending: false })
    .limit(200);
  return ((data ?? []) as unknown as ReviewRow[]).map(reviewFrom);
}

/** Visits already reviewed (booking and claim ids; a Tikka and its booking share one review), so Follow up doesn't ask again. */
export async function dbReviewedVisits(businessId: string): Promise<Set<string>> {
  const { data } = await (await createClient()).from("reviews").select("booking_id, claim_id").eq("business_id", businessId).order("created_at", { ascending: false }).limit(1000);
  return new Set((data ?? []).flatMap((r: { booking_id: string | null; claim_id: string | null }) => [r.booking_id, r.claim_id].filter((x): x is string => !!x)));
}

export interface ReviewPageDb {
  state: ReviewState;
  firstName: string;
  shownAs: string;
  reward: string;
  businessSlug: string;
  review?: ReviewRecord;
}

/** /t/[token]/review: the view token is the secret, so this runs on the server only. */
export async function dbReviewPage(viewToken: string): Promise<ReviewPageDb | null> {
  const { data } = await adminClient().rpc("review_page", { p_view_token: viewToken });
  const j = data as {
    state: ReviewState;
    first_name: string;
    shown_name: string;
    reward: string;
    business_slug: string;
    review: { rating: number; body: string | null; at: string; status: string } | null;
  } | null;
  if (!j) return null;
  return {
    state: j.state,
    firstName: j.first_name,
    shownAs: j.shown_name,
    reward: j.reward,
    businessSlug: j.business_slug,
    review: j.review ? { rating: j.review.rating, body: j.review.body ?? undefined, at: j.review.at, status: j.review.status === "reported" ? "reported" : "visible" } : undefined,
  };
}

/** submit_review's answer: 'ok' or why not. */
export async function dbSubmitReview(viewToken: string, rating: number, body?: string): Promise<string> {
  const { data, error } = await adminClient().rpc("submit_review", { p_view_token: viewToken, p_rating: rating, p_body: body ?? null });
  if (error) return "error";
  return (data as { kind: string }).kind;
}

/** The owner flags a review for Tikka. */
export async function dbReportReview(reviewId: string, reason: string): Promise<boolean> {
  const sb = await createClient();
  const { data, error } = await sb.rpc("report_review", { p_review: reviewId, p_reason: reason });
  return !error && data === true;
}

/* ------------------------------------------------ reviews from a booking pass (20261227100000) */

export interface PassReviewDb {
  state: "open" | "not_visited" | "reviewed" | "closed";
  shownAs: string;
  service: string;
  review?: ReviewRecord;
}

/** /bk/[token]: whether this booking can be reviewed. The view token is the secret: server only. */
export async function dbPassReview(viewToken: string): Promise<PassReviewDb | null> {
  const { data, error } = await adminClient().rpc("booking_review_page", { p_token: viewToken });
  if (error || !data) return null;
  const j = data as { state: PassReviewDb["state"]; shown_name: string; service: string; review: { rating: number; body: string | null; at: string; status: string } | null };
  return {
    state: j.state,
    shownAs: j.shown_name,
    service: j.service,
    review: j.review ? { rating: j.review.rating, body: j.review.body ?? undefined, at: j.review.at, status: j.review.status === "reported" ? "reported" : "visible" } : undefined,
  };
}

/** submit_booking_review's answer: 'ok' or why not. */
export async function dbSubmitPassReview(viewToken: string, rating: number, body?: string): Promise<string> {
  const { data, error } = await adminClient().rpc("submit_booking_review", { p_token: viewToken, p_rating: rating, p_body: body ?? null });
  if (error) return "error";
  return (data as { kind: string }).kind;
}
