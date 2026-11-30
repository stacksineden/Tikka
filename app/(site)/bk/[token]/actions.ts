"use server";

import { submitPassReview } from "@/lib/bookings-data";

export type PassReviewFormState = { ok?: boolean; error?: string } | undefined;

/** A review from the booking pass: submit_booking_review() checks they came in, 30 days, once. */
export async function sendPassReview(token: string, _prev: PassReviewFormState, form: FormData): Promise<PassReviewFormState> {
  if (!/^[0-9a-z_-]{8,64}$/i.test(token)) return { error: "We couldn't find that booking." };
  const r = await submitPassReview(token, form.get("rating"), form.get("body"));
  return r.ok ? { ok: true } : { error: r.error };
}
