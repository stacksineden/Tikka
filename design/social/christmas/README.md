# Christmas flyers (11 Dec 2026)

Source: `flyers.html` (`?k=plus|loyalty|studio&f=post|status`), rendered by `node render.mjs <path to playwright-core>`. Posts 2160×2700 and statuses 2160×3840 (2×, sharp on phones). Statuses keep the top and bottom 250px clear. The script warns if anything runs past the bottom.

| File | What it says |
| --- | --- |
| `tikka-plus-post.png` / `tikka-plus-status.png` | "Tikka Plus, half price." ₦5,000 (was ₦10,000), with what's included: the loyalty card, a drop every month, Bring them back, first in search, 60 new photos and videos a month (the status adds no "Made with Tikka" and help from the founder). Once per business, back to ₦10,000 after 3 January. usetikka.com/business |
| `tikka-loyalty-post.png` / `tikka-loyalty-status.png` | "They stayed with you all year. Reward them." A sample loyalty card (Glow Studio, Ada, 4 visits out of 6). It lives on their WhatsApp so they can't lose it; every paid visit stamps itself, with no forgotten or fake stamps; the past 12 months are already on it. "Comes with Tikka Plus. ₦5,000 this Christmas." |
| `tikka-studio-post.png` / `tikka-studio-status.png` | Tikka Studio: 50% off every project booked by 3 January: websites, WhatsApp automations, ads and content. "Book now, we can start in the new year." usetikka.com/studio |

The Santa hat sits on the Tikka mark, as on the site (`components/site/SantaHat.tsx`). The Studio lockup has no hat, because it would cover the gold spark.
