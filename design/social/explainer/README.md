# The explainer video (all year, for partners)

| File | What it is |
| --- | --- |
| `tikka-explainer.mp4` | 1080×1920, 46s, silent (the captions tell it). Three everyday pains, then the fix with the real screens, then how to join. For WhatsApp status, Instagram and TikTok, and for partners to share. |
| `tikka-explainer-<code>.mp4` | The same with a partner's referral code and link (`usetikka.com/join/<code>`) on the end card. |
| `explainer.html` | The video itself. `window.render(t)` draws any moment; open it with `?t=12` to see one, `?code=ada` for a partner's end card. |
| `render-explainer.mjs` | Films it: `node render-explainer.mjs <playwright-core index.mjs> [code=ada] [stills=1,5,12]` (needs ffmpeg). |
| `img/` | The owner (worried, then smiling) and the empty chair, from `public/dev/explainer/`. Phone screens come from `../christmas/demo-src/` (the demo business "Bisi Glam Studio"). |

**The story:** "You post your work every day" (1,204 views, 0 bookings) → they ask the price, then vanish → they book, then don't show up (the empty chair, ₦18,500 you didn't make) → who still owes you? (a messy notebook) → "Tikka fixes all three. Set up free, from your phone." → booking page with prices, a free time, a deposit to hold it (the deposit is yours), the whole day on one screen with the new-booking alert, a loyalty card (marked With Tikka Plus) → "Get booked. Get paid first." with usetikka.com (or the partner's link and code) and the fee line.

## What partners say (send these with the video)

Swap in the partner's code where it says `[code]`.

**First message, in someone's DM:**

> Hi [name]! Quick one: do people ask "how much?" in your DMs and then disappear? Or book and not show up?
>
> There's a free app called Tikka that fixes this. You get your own booking page with your prices on it. Customers pick a time and pay a deposit before they come, straight to your bank account, so they actually show up. It also shows you who's coming today and who still owes you.
>
> It's free to set up and takes about 10 minutes on your phone: usetikka.com/join/[code]
> If it asks for a referral code, type **[code]**.
>
> Can I send you a short video of how it works?

**Even shorter (a status caption or a quick reply):**

> If people ask your price and vanish, or book and don't show up, watch this. Free booking page with deposits: usetikka.com/join/[code] (referral code: [code])

**If they ask:**

- *Is it really free?* Yes. Your booking page, bookings and customer list are free. When a customer pays you online there's a small fee (3%, never more than ₦2,500), and you choose whether you or the customer pays it.
- *What's Tikka Plus?* Optional, ₦10,000 a month. You get a drop every month to bring in new customers, a loyalty card that brings regulars back, your business first when people search, and room for 60 new photos and videos a month.
- *Where does the deposit go?* Straight to your own bank account. Tikka checks your ID once before deposits start, to keep customers safe.
- *I'm not a hair or makeup business.* It works for any business that takes appointments: nails, lashes, barbers, spas, photographers and more.
