// Redemption and review rules (TECH_PLAN §8, §9). Pure, so the rules are pinned by tests;
// check_code / confirm_redemption / submit_review in Postgres apply the same rules under a row lock.

import { isWellFormed, normalize } from "./codes";
import type { ClaimedCard, Tier } from "./types";
import { moreTimeUntil } from "./more-time";
import { canSetSpent } from "./spent";
import { claimExpiry, validDaysLabel, validOn, watDate, type VisitPart } from "./visit";

export const REVIEW_WINDOW_DAYS = 30;
export const REVIEW_MAX = 140;
/** The WhatsApp check at the counter: wrong tries allowed per Tikka per day (WAT). */
export const COUNTER_TRIES_PER_DAY = 3;

/** Digits staff read off the customer's WhatsApp at the counter. */
export const COUNTER_DIGITS = 6;

/**
 * The WhatsApp check at the counter, for a Tikka claimed by typing a number (page-claim mode).
 * The demo store keeps the number's last 6 digits and an opaque id for the number typed, so the
 * check can run without a phone number; the database compares against the claim's number and
 * keeps neither.
 */
export interface CounterCheckState {
  last6: string;
  /** Which typed number this is (opaque): two Tikkas with the same id are the same number. */
  number: string;
  /** Set when the digits matched. */
  passedAt?: string;
  /** Every check: when, and whether it matched. Never the digits typed. */
  checks: { at: string; matched: boolean; repeat?: boolean }[];
}

/** One claim as the server keeps it. Phone numbers never live here (rule 4). */
export interface ClaimRecord {
  token: string;
  dropId: string;
  ownerId: string;
  /** A drop Tikka, or the next-visit Tikka sent after redeeming one. */
  kind?: "drop" | "bounce_back";
  /** Bounce-backs: the Tikka whose redemption created it (one each). */
  parentToken?: string;
  card: ClaimedCard;
  /** Quiet-day drops: codes only work on these days (copied from the drop). */
  validWeekdays?: number[] | null;
  /** "When will you come in?" */
  plannedVisitDate?: string;
  plannedVisitPart?: VisitPart;
  /** The one expiry reminder. */
  reminderSentAt?: string;
  /** Ticked "Tell me about future drops" on the claim sheet (marketing opt-in, rule 12). */
  futureDrops?: boolean;
  /** From the WhatsApp profile name when there is one: "O" for Okafor. */
  lastInitial?: string;
  claimedAt: string;
  /** Set once the card has been flipped (in the browser or from the WhatsApp link). */
  revealedAt?: string;
  redeemedAt?: string;
  /** "Give more time": the one extra week the owner gave it. */
  extendedAt?: string;
  billKobo?: number;
  /** "New customer" / "Been here before", as marked at the counter. */
  customerStatus?: "new" | "returning";
  redeemedBy?: string;
  review?: ReviewRecord;
  /** Claimed by typing a number with the counter check on (decided when it was claimed). */
  counterCheck?: CounterCheckState;
}

export interface ReviewRecord {
  rating: number;
  body?: string;
  at: string;
  status: "visible" | "reported";
  reportReason?: string;
}

export type CheckResult =
  | {
      kind: "valid";
      code: string;
      name: string;
      reward: string;
      tier: Tier;
      /** One reward drops: the card's name ("Welcome"), shown instead of the tier. */
      cardName?: string;
      expiresAt: string;
      action?: string;
      /** The reward's condition, so staff check it before confirming. */
      terms?: string;
      /** Preselects "New customer" / "Been here before" from their history with this business. */
      suggestedStatus: "new" | "returning";
      /** A typed-in Tikka that still needs the WhatsApp check before it can be confirmed. */
      whatsappCheck?: { triesLeft: number };
      /** "When will you come in?", so staff can see they're expected. */
      plannedVisitDate?: string;
      plannedVisitPart?: VisitPart;
    }
  /** `spentKobo`: what they spent (none when nobody typed it); `canSetSpent`: the owner can still add or change it. */
  | { kind: "already_used"; code: string; at: string; name?: string; spentKobo?: number; canSetSpent?: boolean }
  /** `moreTime`: the date "Give more time" would move it to (owners only), when it can have more time. */
  | { kind: "expired"; code: string; at: string; name?: string; reward?: string; moreTime?: string }
  | { kind: "wrong_day"; code: string; days: string }
  | { kind: "wrong_business"; code: string }
  | { kind: "unknown"; code: string }
  | { kind: "typo"; code: string };

/** check_whatsapp_digits(): only ever matches or not, never the number. */
export type DigitsResult =
  | { kind: "matched"; code: string }
  | { kind: "no_match"; code: string; triesLeft: number }
  /** The right WhatsApp, but it already used a Tikka from this drop through another typed number. */
  | { kind: "used_by_this_whatsapp"; code: string }
  | { kind: "closed_today"; code: string }
  | { kind: "not_needed"; code: string }
  | { kind: "invalid_digits"; code: string };

/** Wrong tries on this Tikka today, in West Africa Time. */
export function counterFailsToday(state: CounterCheckState, now: Date): number {
  const today = watDate(now);
  return state.checks.filter((c) => !c.matched && watDate(new Date(c.at)) === today).length;
}

/** Whether this Tikka still needs the counter check, and how many tries are left today. */
export function whatsappCheckOf(claim: Pick<ClaimRecord, "counterCheck">, now: Date): { triesLeft: number } | undefined {
  const s = claim.counterCheck;
  if (!s || s.passedAt) return undefined;
  return { triesLeft: Math.max(COUNTER_TRIES_PER_DAY - counterFailsToday(s, now), 0) };
}

/**
 * One used Tikka per WhatsApp per drop: true when another Tikka from this drop, claimed with a
 * different number ending in the same 6 digits, has already been used. The customer's own
 * next-visit Tikka is the same number, so it never counts. Mirrors private.whatsapp_used_in_drop().
 */
export function whatsappUsedInDrop(claim: ClaimRecord, others: ClaimRecord[]): boolean {
  const s = claim.counterCheck;
  if (!s) return false;
  return others.some(
    (o) => o.token !== claim.token && o.dropId === claim.dropId && !!o.redeemedAt && !!o.counterCheck && o.counterCheck.number !== s.number && o.counterCheck.last6 === s.last6,
  );
}

/**
 * check_whatsapp_digits: the last 6 digits staff read off the customer's WhatsApp. Returns the
 * answer and the new state to store (unchanged when nothing was checked). Never uses the Tikka.
 * `others`: the Tikkas from the same drop (for the one-used-per-WhatsApp rule).
 */
export function checkDigits(
  claim: ClaimRecord | undefined,
  ownerId: string,
  code: string,
  digits: string,
  now: Date,
  others: ClaimRecord[] = [],
): { result: CheckResult | DigitsResult; state?: CounterCheckState } {
  if (!new RegExp(`^[0-9]{${COUNTER_DIGITS}}$`).test(digits)) return { result: { kind: "invalid_digits", code } };
  const check = checkClaim(claim, ownerId, code, now);
  if (check.kind !== "valid" || !claim) return { result: check };
  const s = claim.counterCheck;
  if (!s || !check.whatsappCheck) return { result: { kind: "not_needed", code } };
  const fails = counterFailsToday(s, now);
  if (fails >= COUNTER_TRIES_PER_DAY) return { result: { kind: "closed_today", code } };
  const matched = s.last6 === digits;
  if (matched && whatsappUsedInDrop(claim, others)) {
    // The right WhatsApp, but it already used a Tikka from this drop. Counts as a wrong try.
    return { result: { kind: "used_by_this_whatsapp", code }, state: { ...s, checks: [...s.checks, { at: now.toISOString(), matched: false, repeat: true }] } };
  }
  const state: CounterCheckState = {
    ...s,
    passedAt: matched ? now.toISOString() : undefined,
    checks: [...s.checks, { at: now.toISOString(), matched }],
  };
  if (matched) return { result: { kind: "matched", code }, state };
  if (fails + 1 >= COUNTER_TRIES_PER_DAY) return { result: { kind: "closed_today", code }, state };
  return { result: { kind: "no_match", code, triesLeft: COUNTER_TRIES_PER_DAY - fails - 1 }, state };
}

/** "Adaeze O." — first name and last initial, never more. */
export function displayName(first: string, lastInitial?: string): string {
  return lastInitial ? `${first} ${lastInitial.toUpperCase()}.` : first;
}

/** Shape and check character, before anything reaches the server. */
export function offlineCheck(input: string): { ok: true; code: string } | { ok: false; result: CheckResult } {
  const code = normalize(input);
  if (!code) return { ok: false, result: { kind: "unknown", code: input.trim().toUpperCase() } };
  if (!isWellFormed(code)) return { ok: false, result: { kind: "typo", code } };
  return { ok: true, code };
}

/** check_code: read-only. Never changes the claim (rule 5). `returning` comes from their history with the business. */
export function checkClaim(claim: ClaimRecord | undefined, ownerId: string, code: string, now: Date, returning = false): CheckResult {
  if (!claim) return { kind: "unknown", code };
  if (claim.ownerId !== ownerId) return { kind: "wrong_business", code };
  if (claim.redeemedAt)
    return { kind: "already_used", code, at: claim.redeemedAt, name: displayName(claim.card.claimer, claim.lastInitial), spentKobo: claim.billKobo, canSetSpent: canSetSpent(claim.redeemedAt, now) };
  if (new Date(claim.card.expiresAt) <= now) {
    const moreTime = moreTimeUntil({ claimedAt: claim.claimedAt, expiresAt: claim.card.expiresAt, extendedAt: claim.extendedAt }, now);
    return { kind: "expired", code, at: claim.card.expiresAt, name: displayName(claim.card.claimer, claim.lastInitial), reward: claim.card.reward, moreTime: moreTime ?? undefined };
  }
  if (!validOn(claim.validWeekdays, now)) return { kind: "wrong_day", code, days: validDaysLabel(claim.validWeekdays!) };
  return {
    kind: "valid",
    code,
    name: displayName(claim.card.claimer, claim.lastInitial),
    reward: claim.card.reward,
    tier: claim.card.tier,
    cardName: claim.card.cardName,
    expiresAt: claim.card.expiresAt,
    action: claim.card.action,
    terms: claim.card.terms,
    suggestedStatus: returning || claim.kind === "bounce_back" ? "returning" : "new",
    whatsappCheck: whatsappCheckOf(claim, now),
    plannedVisitDate: claim.plannedVisitDate,
    plannedVisitPart: claim.plannedVisitPart,
  };
}

export type ConfirmResult =
  | { ok: true; claim: ClaimRecord; name: string }
  | { ok: false; result: CheckResult | { kind: "needs_action" | "needs_whatsapp_check" | "used_by_this_whatsapp"; code: string } };

/**
 * confirm_redemption: re-checks, needs the staff tick for action cards, then marks the claim
 * used. Returns the new record; the caller writes it while holding the claim's lock.
 */
export function confirmClaim(
  claim: ClaimRecord | undefined,
  ownerId: string,
  code: string,
  input: { billKobo?: number; actionConfirmed: boolean; by: string; customerStatus?: "new" | "returning" },
  now: Date,
  others: ClaimRecord[] = [],
): ConfirmResult {
  const check = checkClaim(claim, ownerId, code, now);
  const status = input.customerStatus ?? (check.kind === "valid" ? check.suggestedStatus : undefined);
  if (check.kind !== "valid" || !claim) return { ok: false, result: check };
  if (check.whatsappCheck) return { ok: false, result: { kind: "needs_whatsapp_check", code } };
  // Passed, but the same WhatsApp used another Tikka from this drop since (two tills, or a pass left waiting).
  if (claim.counterCheck?.passedAt && whatsappUsedInDrop(claim, others)) return { ok: false, result: { kind: "used_by_this_whatsapp", code } };
  if (check.action && !input.actionConfirmed) return { ok: false, result: { kind: "needs_action", code } };
  const bill = input.billKobo && input.billKobo > 0 ? Math.round(input.billKobo) : undefined;
  return {
    ok: true,
    name: claim.card.claimer,
    claim: { ...claim, redeemedAt: now.toISOString(), billKobo: bill, customerStatus: status, redeemedBy: input.by },
  };
}

/** A drop's next-visit offer, as the bounce-back Tikka needs it. */
export interface BounceBackOffer {
  reward: string;
  validityDays: number;
}

/**
 * confirm_redemption's second half: a redeemed drop Tikka with a next-visit offer gets one
 * bounce-back Tikka (unique per parent; bounce-backs never make another).
 */
export function bounceBackFor(
  parent: ClaimRecord,
  offer: BounceBackOffer | null | undefined,
  existing: ClaimRecord[],
  make: { token: string; code: string },
  now: Date,
): ClaimRecord | null {
  if (!offer || !parent.redeemedAt || (parent.kind ?? "drop") !== "drop") return null;
  if (existing.some((c) => c.parentToken === parent.token)) return null;
  return {
    token: make.token,
    dropId: parent.dropId,
    ownerId: parent.ownerId,
    kind: "bounce_back",
    parentToken: parent.token,
    lastInitial: parent.lastInitial,
    // Checked at the counter a moment ago, so the next-visit Tikka isn't checked again.
    counterCheck: parent.counterCheck ? { ...parent.counterCheck, checks: [] } : undefined,
    claimedAt: now.toISOString(),
    revealedAt: now.toISOString(),
    card: {
      ...parent.card,
      token: make.token,
      kind: "bounce_back",
      tier: "thank_you",
      reward: offer.reward,
      instruction: undefined,
      action: undefined,
      code: make.code,
      expiresAt: claimExpiry(now, offer.validityDays),
    },
  };
}

export type ReviewState = "open" | "not_redeemed" | "reviewed" | "closed";

/** Only people who redeemed can review: once per claim, within 30 days (rule 6). */
export function reviewState(claim: Pick<ClaimRecord, "redeemedAt" | "review">, now: Date): ReviewState {
  if (claim.review) return "reviewed";
  if (!claim.redeemedAt) return "not_redeemed";
  const days = (now.getTime() - new Date(claim.redeemedAt).getTime()) / 86_400_000;
  return days > REVIEW_WINDOW_DAYS ? "closed" : "open";
}

export type PassReviewState = "open" | "not_visited" | "reviewed" | "closed";

/**
 * Reviews from a booking pass (20261227100000_booking_reviews.sql): only once the business marked
 * the booking Arrived, once per visit, within 30 days of the visit (rule 6).
 */
export function passReviewState(booking: { status: string; visitAt: string }, reviewed: boolean, now: Date): PassReviewState {
  if (reviewed) return "reviewed";
  if (booking.status !== "arrived") return "not_visited";
  const days = (now.getTime() - new Date(booking.visitAt).getTime()) / 86_400_000;
  return days > REVIEW_WINDOW_DAYS ? "closed" : "open";
}

export function validateReview(rating: unknown, body: unknown): { ok: true; rating: number; body?: string } | { ok: false; error: string } {
  const r = Number(rating);
  if (!Number.isInteger(r) || r < 1 || r > 5) return { ok: false, error: "Tap a star to rate your visit." };
  const text = typeof body === "string" ? body.trim().replace(/\s+/g, " ") : "";
  if (text.length > REVIEW_MAX) return { ok: false, error: `Keep it to ${REVIEW_MAX} characters.` };
  return { ok: true, rating: r, body: text || undefined };
}

/** The rating trigger: a new average after one more review. */
export function addRating(avg: number | undefined, count: number, rating: number): { rating: number; reviewCount: number } {
  const total = (avg ?? 0) * count + rating;
  return { rating: Math.round((total / (count + 1)) * 10) / 10, reviewCount: count + 1 };
}
