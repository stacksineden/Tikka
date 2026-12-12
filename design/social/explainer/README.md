# The brand video (all year, for Tikka's status and for partners)

| File | What it is |
| --- | --- |
| `tikka-brand.mp4` | 1080×1920, 59s (one WhatsApp status), with sound effects. The pain, then drops, bookings and the loyalty card, then how to join. For WhatsApp status, Instagram and TikTok. |
| `tikka-brand-<code>.mp4` | The same with a partner's link (`usetikka.com/join/<code>`) and referral code on the end card. |

The video is the dev page `app/dev/brand-video` (styles next to it). Make it with the dev server running:

```bash
node scripts/render-explainer.cjs silent.mp4 --url "http://localhost:3000/dev/brand-video?code=ada"
```

```bash
python3 scripts/brand-video-sfx.py sfx.wav
```

```bash
ffmpeg -i silent.mp4 -i sfx.wav -c:v copy -c:a aac -b:a 160k -shortest tikka-brand-ada.mp4
```

Leave out `?code=` for Tikka's own copy. The sound cues in `scripts/brand-video-sfx.py` follow the scene times on the page: change both together. Photos are AI-made stand-ins in `public/dev/explainer/`; phone screens are the demo business "Bisi Glam Studio" (`public/dev/explainer/screens/`, from `../christmas/demo-src/`).

## The story (why it's in this order)

1. **0–6s: "Your rent doesn't care if your chair is empty."** The empty chair. Shop rent, fuel for the gen (₦1,400 a litre) and staff payday are stamped DUE while the clock runs. "Every empty hour costs you money." This is the pain every owner already feels in 2026: rent and fuel keep going up while fewer people come in.
2. **6–10s: "You post every day. Nobody comes in."** 1.2k status views, 8.4k TikTok views, 640 likes, 0 bookings.
3. **10–16s: the money that leaks.** "How much?" then seen and gone. "See you 2pm", then 2:45 and nobody came (₦18,500 gone). "I've sent it, check", and no alert came in (fake alert). "Sound familiar?"
4. **16–18s: the turn.** "Tikka fills your chair and gets you paid first."
5. **18–36s: 1 · DROPS, "Bring new customers in" (the longest part).** Limited rewards on one link for Instagram, TikTok, WhatsApp and a QR. Followers claim them free on WhatsApp, the Tikka opens (Rare · 20% off), it lands in WhatsApp, they walk in, and every name and number is the owner's. Proof from one real makeup artist's drop: 21 claimed, 10 new customers came in, over ₦230,000 spent, the rewards cost about ₦45,000.
6. **36–48s: 2 · BOOKINGS, "Make them show up and pay".** The real booking page, a free time, the deposit and the pass, then Today with "₦6,000 deposit paid": paid to their bank, no fake alerts, who's coming and who owes.
7. **48–55s: 3 · LOYALTY CARD, "Bring them back again".** Every visit gets a stamp, and rewards bring them back. Then "More people in. No empty chairs."
8. **55–59s: the end card.** Free: your booking page and deposits to your bank. Tikka Plus at ₦10,000 a month: a drop every month for new customers, a loyalty card that brings them back, and your business first in search. Then usetikka.com, or the partner's link and code.

## What partners say (send these with the video)

Swap in the partner's code where it says `[code]`.

**First message, in someone's DM:**

> Hi [name]! Quick one: your rent, fuel and staff don't care if your chair is empty, right? 😅
>
> There's an app called Tikka that fills it. You put a few limited rewards on one link (like 20% off, or a free wash) and share it on your status. People claim them free on WhatsApp and come in to use them, and you get every person's name and number to follow up.
>
> It also gives you a free booking page with your prices. Customers pay a deposit to book, straight to your bank, so no more "how much?" then gone, no-shows or fake alerts.
>
> Free to set up on your phone in about 10 minutes: usetikka.com/join/[code]
> If it asks for a referral code, type **[code]**.
>
> Can I send you the 1-minute video?

**The one-liner (send it with the video):**

> Your rent doesn't care if your chair is empty 😩 Tikka brings you new customers and makes them pay a deposit so they show up. Start free: usetikka.com/join/[code] (referral code: [code])

**If they ask:**

- *What's a drop?* A small batch of rewards from your business behind one link: everyone gets a thank-you reward, some get something better, a few get something big. People claim them free on WhatsApp and come in to use them before they run out. You see everyone who claimed, with their number. Drops come with Tikka Plus.
- *Is it really free?* Your booking page, bookings, deposits and customer list are free. When a customer pays you online there's a small fee (3%, never more than ₦2,500), and you choose whether you or the customer pays it.
- *What's Tikka Plus?* ₦10,000 a month (or ₦25,000 for 3 months). You get a drop every month to bring in new customers, a loyalty card that brings regulars back, your business first when people search, and room for 60 new photos and videos a month.
- *Where does the deposit go?* Straight to your own bank account. Tikka checks your ID once before deposits start, to keep customers safe.
- *I'm not a hair or makeup business.* It works for any business that takes appointments: nails, lashes, barbers, spas, photographers and more.
