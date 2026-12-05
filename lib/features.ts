// Switches set per deployment.

/**
 * Card and portfolio videos. Set NEXT_PUBLIC_TIKKA_VIDEOS=off on the free Supabase plan (1 GB of
 * files, ~5 GB served a month): owners can't add new videos, and videos already added still play
 * and can be removed. Photos are unaffected.
 */
export const VIDEO_UPLOADS = process.env.NEXT_PUBLIC_TIKKA_VIDEOS !== "off";

/**
 * The marketplace's "just claimed" ticker and row (components/market/HomeBits.tsx). They show demo
 * claims, so they're off until real claims are enough to show (docs/PLAN_DEC_2026.md, Step 14).
 */
export const CLAIM_TICKER = false;

/**
 * Spark's "coming soon" teasers on the drop builder and drop page (PRD B12). Off while Spark isn't
 * being built (docs/PLAN_DEC_2026.md, Step 14); the early-access list stays readable in /admin.
 */
export const SPARK_TEASERS = false;
