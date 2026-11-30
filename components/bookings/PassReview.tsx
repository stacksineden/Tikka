"use client";

// The booking pass's review box (20261227100000_booking_reviews.sql): once the business marked the
// booking Arrived, the customer rates the visit here, once, within 30 days (rule 6). Before that, and
// after, it shows what they need to know; a review already sent shows as sent.

import { Check, Star } from "lucide-react";
import { useActionState, useState } from "react";
import { sendPassReview, type PassReviewFormState } from "@/app/(site)/bk/[token]/actions";
import { REVIEW_MAX, REVIEW_WINDOW_DAYS, type PassReviewState, type ReviewRecord } from "@/lib/redeem";

const WORDS = ["", "Not good", "Could be better", "Okay", "Good", "Loved it"];

function Stars({ n, size = 18 }: { n: number; size?: number }) {
  return (
    <span className="inline-flex gap-0.5" aria-label={`${n} out of 5`}>
      {[1, 2, 3, 4, 5].map((i) => (
        <Star key={i} size={size} className={i <= n ? "fill-current text-[var(--biz)]" : "text-line-strong"} aria-hidden="true" />
      ))}
    </span>
  );
}

export function PassReview({
  token,
  businessName,
  shownAs,
  state,
  review,
}: {
  token: string;
  businessName: string;
  shownAs: string;
  state: PassReviewState;
  review?: ReviewRecord;
}) {
  const [sent, action, pending] = useActionState<PassReviewFormState, FormData>(sendPassReview.bind(null, token), undefined);
  const [rating, setRating] = useState(0);
  const [body, setBody] = useState("");

  if (state === "not_visited") return null;
  if (state === "closed" && !review) return null;

  const box = "grid gap-3 rounded-card border border-line bg-surface-raised p-4";

  if (sent?.ok || review) {
    return (
      <section className={box} aria-label="Your review">
        <p className="text-label flex items-center gap-1.5 text-ink-muted">
          <Check size={16} aria-hidden="true" /> Your review
        </p>
        {review ? <Stars n={review.rating} /> : <Stars n={rating} />}
        {(review?.body ?? (body.trim() || undefined)) && <p className="text-body">&ldquo;{review?.body ?? body.trim()}&rdquo;</p>}
        <p className="text-caption text-ink-muted">Thanks. It&apos;s on {businessName}&apos;s page now, shown as {shownAs}.</p>
      </section>
    );
  }

  return (
    <section className={box} aria-label={`Review ${businessName}`}>
      <div>
        <h2 className="text-title">How was your visit?</h2>
        <p className="text-body mt-1 text-ink-muted">Your review helps {businessName} and the next customer. You have {REVIEW_WINDOW_DAYS} days after your visit.</p>
      </div>
      <form action={action} className="grid gap-3" noValidate>
        <fieldset>
          <legend className="sr-only">Your rating</legend>
          <div className="flex gap-1" role="radiogroup" aria-label="Your rating">
            {[1, 2, 3, 4, 5].map((n) => (
              <label key={n} className="grid size-11 cursor-pointer place-items-center rounded-pill">
                <input type="radio" name="rating" value={n} checked={rating === n} onChange={() => setRating(n)} className="sr-only" aria-label={`${n} star${n === 1 ? "" : "s"}`} />
                <Star size={30} className={n <= rating ? "fill-current text-[var(--biz)]" : "text-line-strong"} aria-hidden="true" />
              </label>
            ))}
          </div>
          <p className="text-caption mt-1 min-h-4 text-ink-muted" aria-live="polite">
            {WORDS[rating]}
          </p>
        </fieldset>
        <label className="grid gap-1.5">
          <span className="text-label">Anything to add? (optional)</span>
          <textarea
            name="body"
            maxLength={REVIEW_MAX}
            rows={3}
            value={body}
            onChange={(e) => setBody(e.target.value)}
            placeholder={`What was good about ${businessName}?`}
            className="input min-h-24 resize-y py-2.5 leading-6"
          />
          <span className="text-caption text-right text-ink-muted">
            {body.length} / {REVIEW_MAX}
          </span>
        </label>
        {sent?.error && (
          <p role="alert" className="text-body rounded-md bg-surface-sunken px-3 py-2 text-danger">
            {sent.error}
          </p>
        )}
        <button type="submit" disabled={pending || rating === 0} className="biz-btn min-h-[52px] w-full bg-[var(--biz)] text-[var(--on-biz)] disabled:opacity-50">
          {pending ? "Sending…" : "Send review"}
        </button>
        <p className="text-caption text-center text-ink-muted">Shown as {shownAs} · Came in</p>
      </form>
    </section>
  );
}
