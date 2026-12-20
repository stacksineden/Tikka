# The reward card redesign ("The Print")

> **Built 20 Dec 2026 (card only, not released yet; it waits for Maril kay's drop to end on 22 Dec).** `components/tikka/TikkaCard.tsx` and `tikka.css` draw The Print's front and back; the hold, tremble, glow and flip classes are unchanged. One reward drops name their card (`drops.card_name`, `supabase/migrations/20261231650000_card_name.sql`, test 162; rules in `lib/drop.ts`, `cardNameOf()`; "What do you call this card?" in the builder, `components/drops/CardNameField.tsx`): "Welcome" by default, 2 to 20 characters, never a tier word or a chance word. Older tiered drops keep their tier as foil with its pips. The QR on the back holds the counter link (`counterLink()` in `lib/codes.ts`, `usetikka.com/app/redeem?c=<code>`): the counter scanner reads the code out of it and a staff phone camera opens the counter screen with the code checked (never used). The share image, WhatsApp caption and counter screen show the card's name. `/dev/cards` shows every background (development only). The business's tear-open wrapper is a paper envelope sealed with its stamp, the tear strip in its colour (`TikkaPack`, same tear animation; the Tikka-branded wrapper without a business is unchanged). New frame photos are cropped square, 1080px (`prepareCover()`); older 1200×600 ones are centre-cropped on screen. The share image (`cardImage()` in `lib/og-art.tsx`) is The Print's back on the night stage: the name or tier as foil, the reward in Fraunces, the stamp where the QR would be, the code masked, never the QR; `/dev/card-image` draws a sample (development only). The wavy edge is shared (`printWave()`, `lib/print-wave.ts`).

> **Changed 17 Dec 2026:** drops become one reward for everyone (docs/PLATFORM_VIEW.md §6), so the card is built only in its one-reward version: the card's name in gold (default "Welcome"), "No. 12 of 30", no Legendary, Rare or Thank-you finishes and no Legendary confetti. Opening is today's tear-open restyled; the sleeve isn't built. It's built with the new drop in Phase 4 of the build plan, not on 19 Dec. Where this doc says otherwise, PLATFORM_VIEW.md wins.

Status: design agreed with the founder on 16 Dec 2026, not built. **Work starts Saturday 19 Dec 2026**; it waits because a drop is running now. Prototype: `design/prototypes/reward-card.html` (serve with the `design` launch config, port 4311).

## What the founder decided

- **The Print** direction: the card looks like a numbered art print from the business. A textured paper card, the business's card background in a frame, its round stamp over the frame's corner, its name in Fraunces (the business page's serif), "No. 0412 · Edition of 600" at the foot.
- **Same shape as today**: portrait 5:7 (300 × 420 on the phone). Printed at 54 × 75.6 mm so it fits a wallet slot.
- **The front keeps each business's card background** exactly as they chose it in card setup: their photo, a pattern (dots, stripes, grid, sparks) or their colour with soft shapes. Pattern and colour frames carry the business's initials. Nothing new to set up.
- **The hold to open stays exactly as it is**: the 76px round button with the gold ring filling over 1.3s, hold on the card or the button, release early to cancel, tremble, white then tier glow, the 0.6s flip, the spark burst, confetti for Legendary, the same vibrations. Only the card faces change.
- **Tiers stay** (Legendary, Rare, Thank-you) and show as foil on the back: pearl for Thank-you, gold for Rare, rainbow foil for Legendary, gold for a named card. The word and the pips stay (rarity never by colour alone).
- **A QR code on the back** next to the written code, for the counter.
- **One reward drops can name their card** ("Bridal VIP", "Founding client"), shown in gold with a spark where "Thank-you" would be.
- Light brand colours use a deeper shade for the stamp and lines (`deepen()` in `lib/color.ts`, min 4.5:1 on paper).
- Tikka shows only as "Made with Tikka" on the back (and at the foot of the sleeve).

## Where we are (16 Dec 2026)

Settled: everything above, and a **QR code** on the back (not a shop barcode).

One thing left, for Saturday: **how the card opens before the hold.** The founder likes today's tear-open wrapper and couldn't picture the difference from the prototype's sleeve (the band slides off and the card slides out of a paper sleeve). On Saturday, first show the two side by side on a phone, then the founder picks. Until then, assume today's tear-open stays.

## Build order

1. **Migration and test** (`supabase/migrations/…_tier_name.sql`, a new database test): `drops.tier_name text null`, at most 20 characters, only when every reward is thank-you, never "Legendary" or "Rare" (any case). `card_json()`, `code_check()`, `card_image()` and the marketplace and drop reads return it. `publish_drop()` checks it again. The demo store mirrors it.
2. **Rules in `lib/drop.ts`**: `tierName` on the draft, `validateTierName()` (length, reserved words, the no-gambling words list), cleared by switching back to Mixed rewards. Unit tests next to `lib/phase4.test.ts`.
3. **The card** (`components/tikka/TikkaCard.tsx`, `tikka.css`): new front and back in The Print's look; keep the motion classes (`tk-rising`, `is-charging`, `is-flipped`, `is-revealed`) and the hold, glow, burst and confetti CSS untouched. `RarityBadge` gets the foil look and takes a `name` for named cards. Fraunces loads on the claim page and card page only (latin-ext, one weight plus italic) — this is a second font request on the claim page; check the budget (first paint, under 100 KB JS) at 375px on a throttled connection.
4. **The background photo crop**: card setup crops photos 2:1 (1200 × 600) for today's cover. The new frame is about 1:1, so new uploads crop for it (1080 × 1080 WebP, about 120 KB). Existing photos are centre-cropped until the owner uploads again.
5. **The QR**: it holds `usetikka.com/r/<code>`. `normalize()` in `lib/codes.ts` accepts that link as well as a bare code, so the counter screen's scanner reads it; `/r/[code]` opens the counter screen with the code checked (sign-in first; checking never uses a code, rule 5). Drawn on the server with the `qrcode` package already used for posters.
6. **The card image** (`cardImage` in `lib/og-art.tsx`): the same look, **never the QR or the code** (the code stays masked "BB-•••••"), with the named tier. The WhatsApp card message caption says the card's name instead of "Thank-you" (`lib/wa-text.ts`).
7. **The drop builder**: "What do you call this card?" on the card step for One reward drops, with suggestions; the live card shows it.
8. **Counter screen and card page**: show the named tier where the tier shows today.
9. **Opening** (decided on Saturday): keep today's tear-open (`TikkaPack.tsx`) restyled in The Print's paper and stamp, or swap it for the sleeve; either way transform and opacity only, about 1.25s.
10. **Docs**: CLAUDE.md ("port the card reference, don't redesign it" → this doc), `design/BRAND.md` (the card section: The Print, foil tiers, Fraunces on the card, the ticket notches no longer on the card).

Printed cards (codes made before anyone claims) are a separate step, planned later.

## Checks

- `pnpm test`, `pnpm test:db` (the concurrency test still passes), `pnpm lint`, `pnpm typecheck`.
- At 375px: every tier, a named card, all six backgrounds, a light and a dark brand colour, `prefers-reduced-motion` (flip becomes a 200ms crossfade; no tremble, rays or confetti).
- The share image shows no code and no QR.
- No gambling words in any new copy.
