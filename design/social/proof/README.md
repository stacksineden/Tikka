# Proof flyers (7 Dec 2026)

Source: `flyers.html` (`?k=numbers|story&f=post|status`), rendered by `node render.mjs <path to playwright-core>`.

| File | Size | What it says |
| --- | --- | --- |
| `tikka-numbers-post.png` / `tikka-numbers-status.png` | 2160×2700 / 2160×3840 (2×, sharp on phones) | "₦540K+ taken in by businesses on Tikka. In three weeks." = ₦257K brought in by drops + ₦285K from bookings and payment links; 20 bookings, 28 Tikkas claimed; "Want a part of this?". The same numbers as the homepage. |
| `tikka-story-post.png` / `tikka-story-status.png` | 2160×2700 / 2160×3840 (2×, sharp on phones) | One makeup artist, one drop: 21 claimed, 10 new customers, ₦230K+ spent, gifts about ₦45,000. No business name. |

Numbers from production on 7 Dec 2026, the same as the homepage after `supabase/migrations/20261231220000_homepage_totals_add_up.sql`: every payment counted once, drop money ₦257,000 + other money ₦285,100 = ₦542,100, Tikka studio left out. ₦187,100 of it went through Paystack; the rest was typed in by owners. 15 of the 20 bookings were added by owners. First booking 19 Nov 2026.
