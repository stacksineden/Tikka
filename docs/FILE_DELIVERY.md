# Sending files to clients: the plan

## The gallery (live 28 Dec 2026)

Changes what's below: files are now **kept in the owner's gallery** (`/app/gallery`, `components/gallery/`, rules in `lib/gallery.ts`, `supabase/migrations/20261231996000_gallery.sql`, test 201) until the owner deletes them, up to the plan's space (Tikka Plus 50 GB, Tikka Pro 200 GB, Free none). A client's link still works 14 days after each sending, with only the files picked for it (`client_files.on_link`). Links sent before the gallery (`client_deliveries.kept = false`) keep the old rule: their files go when the link ends.

- **After the plan ends:** no adding or sending; opening, saving and deleting for 30 days; then deleted for good. Four warnings (days 0, 15, 23, 29) by web push and email (`lib/files-warnings-data.ts`, the daily job) and a notice on Today. Nothing is deleted unless the last warning was recorded at least 20 hours before.
- **Finding things:** one row per client, search, **Not sent** and **Free up space** (clients who have saved from their link, biggest first). No folders or tags: they'd be work for the owner.

**Before it goes live:**

1. Cloudflare R2's rule that deletes anything older than 16 days must be removed, or limited to the `demo/` folder. Left on, it deletes the galleries.
2. Tikka's lawyer on keeping clients' photos past 14 days and the new line in the terms.
3. `RESEND_API_KEY` (and `EMAIL_FROM` if not hello@usetikka.com) in Vercel for the emails. Without it warnings go by phone alert and on Today only.
4. Push the migration, then the code.

Not tested: a real iPhone or Android phone, the emails, a real business on the live database.

---

The rest of this page is the plan from 26 December.

Tikka Plus. Written 26 Dec 2026. **Built; put live on 26 Dec 2026.** Steps 2 to 5 below are done: the database (`supabase/migrations/20261231940000_client_files.sql`, test 190), uploading from a booking (`components/files/SendFiles.tsx`, `lib/file-upload.ts`), the client's page (`/f/<code>`, `components/files/ClientFilesPage.tsx`, `lib/save-files.ts`), reminders and deleting (the daily job).

Checked on 26 Dec 2026 in a computer's browser at phone and desktop sizes, with a demo business: 3 photos and a 26 MB video; closing the page and cutting the network halfway, then carrying on; the portfolio and its group; the client's page; deleting. What the client downloads has the same size and the same picture, sound and video as the original; only the location bytes are blanked.

**For everyone on Tikka Plus from the first day** (founder, 26 Dec 2026: only two active businesses, so no switch per business).

**Not checked:** Safari, saving to Photos on a real iPhone, any Android phone, a real business on the live database.

### Made simpler (28 Dec 2026, after Samuel tried it)

Works like the albums on a phone. The list is a photo card per client (2, 3 or 4 across), whoever is still
waiting first with a "Not sent" tag. The All / Not sent / Free up space buttons and the space bar are gone:
one line says how much is used, and making room comes up only from 80% (`nearlyFull()`, `safeToDelete()`).
On a client's page, tapping a photo opens it big (`PhotoViewer`: swipe, save, put on my page, use as their
picture, delete), **Select** is for several, **Add more** is in the grid, and one button at the bottom sends
everything (`sendPlan()`; if something isn't on the last link, it asks which ones to send).

Nothing happens silently (Samuel, 28 Dec 2026): each action shows a message at the top (`lib/toast.ts`), working, done or failed.

## A client's picture, and birthdays (live 28 Dec 2026)

`supabase/migrations/20261231997000_client_photos.sql`, test 202.

- **Use as their picture**: the owner picks one photo per client (`client_files.face`, `set_client_photo()`).
  It shows on Clients, their page, Today, Calendar and Birthdays (`ClientPhoto`), else their initials (Today
  and Calendar show nothing). Tikka never picks one. `/api/client-photo` draws it small (about 5 KB). It sits on
  the file, so deleting the file or the booking takes it along.
- **Birthday memory** (`lib/birthday-memory.ts`, `MemorySheet`): the usual birthday reminder can go with a photo
  at least 30 days old. It says "Remember this look?"; "your last birthday look" only when the owner ticks that
  it was, offered for photos from around their last birthday. Tikka can't tell what a photo was for.
- WhatsApp links can't carry a photo, so it opens the phone's share screen and the owner picks the client. The
  words are copied too, because some phones share only the photo. **Send without the photo** is the old way.
- Still to test on a real iPhone and a real Android: do the words arrive with the photo?

## The idea

"Deliver your work like a professional, and free up your phone." The owner uploads a client's finished photos and videos from the booking, adds the best ones to their own page, and sends one link in the business's colours. Tikka holds the files for a short time, then deletes them.

## Decided by the founder

- Only from a booking (booked online or added by the owner), under More. Never its own menu item. Not on cancelled or no-show bookings; it stays after the visit, because files are ready days later.
- Tikka never reduces the files. The client downloads exactly what was uploaded.
- No archive. Owners keep their own originals.
- While uploading, the owner can add favourites to the portfolio and pick the collection, or skip.
- Phone layout as first shown on 26 Dec 2026; computers have their own full-screen layout.
- Kept for 14 days. 100 GB a month per business. The hidden location is removed from every file (confirmed 26 Dec 2026).

## Suggested, not confirmed

- An owner-added booking shows "Next time, send your booking link".

## How it works underneath

1. **Upload.** The phone sends the file straight to storage in small pieces, never through Tikka's own server. If the network drops, it carries on from the last piece. A file can be bigger than any video a phone makes (the limit is almost 5 TB).
2. **Small copies.** The owner's phone also makes a small picture of each photo, so the client's page opens fast on mobile data. The originals are never touched. Favourites go to the portfolio as the usual small copies.
3. **The page.** `usetikka.com/f/<code>`, private, not on Google. Each Download asks Tikka for a fresh address that works for a short time, so a copied file address stops working and nothing opens after the last day.
4. **Deleting.** On the last day the link stops at once and the daily job deletes the files. A rule on the storage itself deletes anything older than 16 days, in case the job ever fails.
5. **Limits.** The server checks Tikka Plus, that the booking belongs to the business, that it's a photo or video, and what's left of the month's 100 GB, before any upload starts. When Tikka Plus ends, links already sent keep working until their last day; no new ones.

## Speed and bad networks

Asked for by the founder on 26 Dec 2026: fast, smooth, and it carries on from where it stopped.

- **Uploading:** 5 MB pieces, two at a time. A lost network is waited out however long it takes, then only the unfinished pieces go again. Measured on a phone hotspot with 25 MB: one piece at a time took 22 seconds, three together 23 and 33, so the network sets the speed and more pieces at once only means more to repeat after a drop.
- **After the page closes:** remember the upload and the pieces that arrived; picking the same file again carries on, for up to 7 days.
- **Don't make them wait:** uploads start the moment files are picked, while the owner chooses portfolio photos and writes the message. Small files first. Show time left, not only a percentage. Keep the screen on; phones pause a website's upload when it locks.
- **No checking step for owners.** The phone test downloads the file again to compare it; the real one asks storage for the size it received.
- **Clients:** small preview copies load first, the original only on Save. Each file saves on its own, never one big zip. Links to a file must last long enough for a slow download to be continued. Whether each browser continues a stopped download still needs testing on real phones.

## Getting the original from an iPhone

Tested on an iPhone 17 in Chrome, 26 Dec 2026. Storage never changed a file: everything came back byte for byte. The iPhone did, before the website got it:

- Camera on **High Efficiency** (what most iPhones use): a 53 MB HEVC Dolby Vision video arrived as an 18 MB H.264 copy, and a HEIF photo as a JPEG of the same 24 megapixels. How the page asks for files (`accept`, `multiple`) made no difference.
- In the photo window, **three dots (bottom left), Options (last on the list), Current under Format, then the tick (top right)** gives the original (53 MB, HEVC), and the phone kept that choice when the page was closed and opened again.
- Camera on **Most Compatible**: the originals arrive as they are.

So the upload screen shows iPhone owners this step, with a picture, before their first upload, and again when an iPhone sends H.264 or JPEG that may be a copy (it can't be told apart from a Most Compatible original, so ask, never accuse). Still to check: Safari itself, how long the choice lasts, and Android.

HEVC and HEIF don't open on every Android phone or Windows computer, so the client's page needs previews that always open. Decide what a client who can't open the original gets.

**Location:** originals carry the exact place they were shot. Decided 26 Dec 2026: only the location is blanked before sending (`lib/strip-location.ts`), without touching the picture or video.

## Costs

R2 charges $0.015 per GB a month (**$0.0185 from 15 March 2027**, which makes the amounts below about a quarter higher) and nothing for downloads. The first 10 GB, 1 million uploads of pieces and 10 million reads each month are free. A file kept 14 to 15 days costs about half a month.

| Businesses each sending 100 GB a month | Held on average | Cost a month |
|---|---|---|
| 1 | 50 GB | about $0.60 |
| 10 | 500 GB | about $7.40 |
| 50 | 2,500 GB | about $37 |

Most will send far less. About 20 GB a month in total is free.

## What the founder needs to open

1. A Cloudflare account (or the one already used for Tikka, if there is one), with the email confirmed.
2. A payment method on it: a card that can pay in dollars, or PayPal if it's accepted. R2 needs one even for the free amount.
3. Turn on R2 and make one private bucket for client files, with a key that only reaches that bucket. The key goes into `.env.local` and Vercel by the founder's own hand, never in chat.

## Steps

1. **Try it on real phones first.** One hidden test page: upload a photo and a long video from an iPhone and an Android, download them, compare the two files exactly. This answers the two real risks below before anything else is built.
2. **Database and rules**, with tests: what was sent, for which booking, the month's use, the last day, downloaded or not.
3. **Upload for real** from the booking, with carrying on after a drop, and favourites to the portfolio.
4. **The client's page for real**, downloading, Leave a review and Book again.
5. **Reminders and deleting**: 2 days before, to the owner and (from the owner's WhatsApp) the client. Files are deleted on time; checked by a test.
6. **Tikka admin**: how much each business uses, and switch a link off if someone reports it.
7. **Privacy and terms wording** for the lawyer: client photos held for 14 days, Cloudflare as the company that stores them, the owner must have the client's permission before showing any, and Tikka isn't a backup.
8. **Everyone on Tikka Plus** from the first day; no switch per business.

## Risks

- **iPhones may change files before Tikka gets them.** Safari is reported to turn iPhone HEIC photos into JPEG when they're picked on a website, and it may lose the camera details. Whether videos are compressed too isn't confirmed. Step 1 finds out. If it happens, owners choose from the Files app, or upload from a computer.
- **Download all on a phone** may ask permission or put files in Files, not the gallery. Step 1 tests it; saving one by one is the fallback.
- **The owner's data and screen.** A 1 GB video uses 1 GB of their data, and Tikka must stay open while it uploads.
- **Private photos.** Anyone with the link can open it, like any shared link. The owner can delete it at any time.

## Sources

[R2 pricing](https://developers.cloudflare.com/r2/pricing) · [limits](https://developers.cloudflare.com/r2/platform/limits/) · [private links](https://developers.cloudflare.com/r2/api/s3/presigned-urls/) · [turning R2 on](https://developers.cloudflare.com/changelog/post/2026-11-25-activate-pay-as-you-go-cli-mcp/) · [iPhone photos](https://bugs.webkit.org/show_bug.cgi?id=292350)

## Changing a sent link (live 26 Dec 2026)

Calendar → More → **Change their files** opens the same sheet for a link that's already sent
(`supabase/migrations/20261231950000_change_files.sql`, test 191). Same link, same last day.

- Take a file out: it asks first, then it's off the link at once and deleted from storage. A sent link keeps
  at least one file ("Add the right one first"). Doesn't need Tikka Plus.
- Add more (needs Tikka Plus): the customer sees each one only once it's all uploaded. The card says "Adding 2 more…".
- Adding clears "has downloaded", so the reminder before the last day can go again. What was sent still
  counts in the month's 100 GB, even after it's taken out.
- Done shows a message for WhatsApp ("I've updated your link…"); sending it is up to the owner.
- The customer's page gets the latest files each time it's opened or come back to. A file they already
  saved stays on their phone.
