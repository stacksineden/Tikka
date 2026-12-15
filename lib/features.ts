// Switches set per deployment.

/**
 * Card and portfolio videos. Set NEXT_PUBLIC_TIKKA_VIDEOS=off on the free Supabase plan (1 GB of
 * files, ~5 GB served a month): owners can't add new videos, and videos already added still play
 * and can be removed. Photos are unaffected.
 */
export const VIDEO_UPLOADS = process.env.NEXT_PUBLIC_TIKKA_VIDEOS !== "off";

/**
 * The marketplace's "just claimed" ticker and row (components/market/HomeBits.tsx). Off 5–15 Dec
 * 2026 while it made up claims (docs/PLAN_DEC_2026.md, Step 14); back with real claims from
 * market_recent_claims() (the last 24 hours, never the person). Both hide when there are none.
 */
export const CLAIM_TICKER = true;

/**
 * Spark's "coming soon" teasers on the drop builder and drop page (PRD B12). Off while Spark isn't
 * being built (docs/PLAN_DEC_2026.md, Step 14); the early-access list stays readable in /admin.
 */
export const SPARK_TEASERS = false;
