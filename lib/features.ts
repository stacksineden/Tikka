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

/**
 * Frozen features (docs/PLAN_2027.md, Phase 1, 21 Dec 2026): they keep working for anyone using
 * them, but Tikka stops pitching them. True brings the menu items, cards and options back.
 * - SEARCH_PITCH: Tikka's search and marketplace in the site header, the "Get listed on Tikka" card
 *   on Today and "Tikka listing" in the More sheet (the listing stays in Settings).
 * - FRIEND_PITCH: Bring a friend in the menus. Back on since 24 Dec 2026: most beauty customers find
 *   a business through someone they know.
 * - READY_POSTS: Ready posts and the status calendar (27 Dec 2026: a business didn't see the use, most
 *   post their own videos, and owners need fewer things to look at). Off, nothing points to them: not
 *   the menus, Things to do, the 7am brief or the Tikka Plus list, and /app/posts opens Today. True
 *   brings all of it back (add its row to PLUS_COMPARE in lib/plus.ts too).
 * - MIXED_DROPS: "Mixed rewards" (Legendary, Rare, Thank-you) for new drops, copies included: they
 *   start as One reward. Drops already saved keep their tiers.
 */
export const SEARCH_PITCH = false;
export const FRIEND_PITCH = true;
export const MIXED_DROPS = false;
export const READY_POSTS = false;

/**
 * Hidden 28 Dec 2026 (the founder: fewer features, one clear pain; hardly anyone used them). The code,
 * the database and the tests all stay. TO BRING ONE BACK: change its false to true and deploy. That one
 * word brings back its menu item, its cards and buttons, its page, its lines on the pricing lists and its
 * help guides. Nothing else to change.
 *
 * While false, nothing points to it and its page opens Today. What someone already has keeps working:
 * a claimed Tikka can still be used at the counter, an offer that's running still shows on Today with
 * its results, prepaid visits already sold can still be used, and people already asked on a job, or
 * paid through Team pay, still show to that owner.
 * - LIMITED_OFFERS: limited offers (drops), their posters and Card look.
 * - PREPAID_VISITS: prepaid visits (packages), on the dashboard and on business pages.
 * - YOUR_CIRCLE: Your circle, bringing it on a quote, and Pass this job.
 * - TEAM_PAY: Team pay. Staff calendars (who's doing each booking) stay on.
 * - BEST_DAYS: the Best days screen. The assistant still answers "Which are my best days?".
 */
export const LIMITED_OFFERS = false;
export const PREPAID_VISITS = false;
export const YOUR_CIRCLE = false;
export const TEAM_PAY = false;
export const BEST_DAYS = false;

/**
 * Spark, the PREVIEW (20 Dec 2026; lib/spark.ts, components/spark/): the owner's assistant as it will
 * look, with answers worked out from the business's own data and no AI behind them yet. On only in
 * development, never in production, until the AI provider, the database work and the lawyer's
 * wording are in (docs/SPARK.md). NEXT_PUBLIC_SPARK_PREVIEW=off hides it locally too.
 */
export const SPARK_PREVIEW = process.env.NODE_ENV !== "production" && process.env.NEXT_PUBLIC_SPARK_PREVIEW !== "off";

/**
 * Spark without AI (22 Dec 2026, Tikka Plus phase 2, docs/PLUS_PHASES.md): the assistant for owners of
 * new-setup businesses, everywhere. With Tikka Plus it answers and its Approve really saves; without,
 * it shows what it would do. The preview's examples (made-up people, "This month with Spark") stay
 * development only. NEXT_PUBLIC_SPARK=off hides it.
 */
export const SPARK_ON = process.env.NEXT_PUBLIC_SPARK !== "off";
