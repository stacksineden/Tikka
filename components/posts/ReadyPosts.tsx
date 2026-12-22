"use client";

import { Check, Download, Share2 } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { EVENTS, track } from "@/lib/analytics";

// Ready posts (Tikka Plus phase 2 step 3): four pictures in the business's own brand and page style,
// for WhatsApp status or Instagram. Each card: the picture, one Share button, and behind a tap the
// choices (which service, which review, another photo). Everything is drawn by /api/posts/image.

type Kind = "service" | "free" | "review" | "before_after";
type Photo = { id: string; thumb: string };

export function ReadyPosts({
  slug,
  link,
  services,
  reviews,
  photos,
}: {
  slug: string;
  link: string;
  services: { id: string; name: string }[];
  reviews: { id: string; line: string }[];
  photos: Photo[];
}) {
  const [f, setF] = useState<"status" | "square">("status");
  const tab = (on: boolean) => `min-h-11 flex-1 rounded-pill px-4 text-label ${on ? "bg-ink text-surface" : "bg-surface-sunken text-ink"}`;
  return (
    <>
      <div className="grid gap-1">
        <h1 className="text-title">Ready posts</h1>
        <p className="text-body text-ink-muted">
          Pictures for your WhatsApp status and Instagram, in your colours and your page style, made from your own work. Tap Share and pick WhatsApp or Instagram.
        </p>
      </div>
      <div className="flex gap-2" role="group" aria-label="Where it goes">
        <button type="button" className={tab(f === "status")} aria-pressed={f === "status"} onClick={() => setF("status")}>
          WhatsApp status
        </button>
        <button type="button" className={tab(f === "square")} aria-pressed={f === "square"} onClick={() => setF("square")}>
          Instagram post
        </button>
      </div>
      {photos.length < 3 && (
        <p className="rounded-card bg-surface-sunken p-3 text-caption">
          Add photos of your work to make these stronger.{" "}
          <Link href="/app/page#page-work" className="font-semibold text-brand underline underline-offset-4">
            Add photos
          </Link>
        </p>
      )}
      <ul className="grid gap-5 sm:grid-cols-2">
        {services.length > 0 && <Post kind="service" title="A service and its price" f={f} slug={slug} link={link} services={services} photos={photos} />}
        <Post kind="free" title="Free this week" f={f} slug={slug} link={link} photos={photos} />
        {reviews.length > 0 ? (
          <Post kind="review" title="A review" f={f} slug={slug} link={link} reviews={reviews} photos={photos} />
        ) : (
          <li className="grid content-start gap-1 rounded-card border border-line bg-surface-raised p-4">
            <h2 className="text-[17px] font-bold">A review</h2>
            <p className="text-caption text-ink-muted">Your first good review becomes a post here. Ask a happy customer from Customers or Calendar.</p>
          </li>
        )}
        {services.length > 0 && photos.length >= 2 && <Post kind="before_after" title="Before and after" f={f} slug={slug} link={link} services={services} photos={photos} />}
      </ul>
    </>
  );
}

function Post({
  kind,
  title,
  f,
  slug,
  link,
  services = [],
  reviews = [],
  photos,
}: {
  kind: Kind;
  title: string;
  f: "status" | "square";
  slug: string;
  link: string;
  services?: { id: string; name: string }[];
  reviews?: { id: string; line: string }[];
  photos: Photo[];
}) {
  const [service, setService] = useState(services[0]?.id ?? "");
  const [review, setReview] = useState(reviews[0]?.id ?? "");
  const [photo, setPhoto] = useState<string | null>(null);
  const [pair, setPair] = useState<string[]>([]);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");
  const ready = kind !== "before_after" || pair.length === 2;
  const q = new URLSearchParams({ k: kind, f });
  if (service && (kind === "service" || kind === "before_after")) q.set("s", service);
  if (review && kind === "review") q.set("r", review);
  if (photo && kind !== "before_after") q.set("p", photo);
  if (kind === "before_after" && pair.length === 2) {
    q.set("b1", pair[0]);
    q.set("b2", pair[1]);
  }
  const src = `/api/posts/image?${q}`;
  const words = `Book here: ${link}`;

  async function share() {
    setBusy(true);
    setNote("");
    try {
      const blob = await (await fetch(src)).blob();
      const file = new File([blob], `${slug}-${kind.replace("_", "-")}.jpg`, { type: "image/jpeg" });
      if (navigator.canShare?.({ files: [file] })) {
        await navigator.share({ files: [file], text: words });
        track(EVENTS.statusImageSaved, { how: "share", post: kind });
        return;
      }
      // No share sheet (most computers): save it instead.
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = file.name;
      a.click();
      URL.revokeObjectURL(a.href);
      track(EVENTS.statusImageSaved, { how: "download", post: kind });
      setNote("Saved to your downloads.");
    } catch (e) {
      if ((e as Error).name !== "AbortError") setNote("That didn't work. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  }

  const pick = (id: string) => {
    if (kind !== "before_after") {
      setPhoto(id);
      return;
    }
    setPair((p) => (p.includes(id) ? p.filter((x) => x !== id) : p.length >= 2 ? [p[0], id] : [...p, id]));
  };

  return (
    <li className="grid content-start gap-3">
      <h2 className="text-[17px] font-bold">{title}</h2>
      {ready ? (
        // eslint-disable-next-line @next/next/no-img-element -- drawn on the server for this business
        <img key={src} src={`${src}&w=preview`} alt={title} className="block w-full rounded-card border border-line bg-surface-sunken" style={{ aspectRatio: f === "square" ? "1" : "9 / 16" }} />
      ) : (
        <div className="grid place-items-center rounded-card border border-dashed border-line bg-surface-sunken p-6 text-center" style={{ aspectRatio: f === "square" ? "1" : "9 / 16" }}>
          <p className="text-body text-ink-muted">Pick two photos of your work: first the before, then the after.</p>
        </div>
      )}
      {ready && (
        <button type="button" className="btn btn-primary btn-lg w-full" disabled={busy} onClick={share}>
          <Share2 aria-hidden="true" /> {busy ? "Getting it ready…" : "Share"}
        </button>
      )}
      {note && (
        <p role="status" className="text-caption text-ink-muted">
          {note}
        </p>
      )}
      <div className="flex flex-wrap items-center gap-x-4">
        <button type="button" className="text-label min-h-11 text-brand" aria-expanded={open} onClick={() => setOpen((v) => !v)}>
          {open ? "Done" : kind === "before_after" && !ready ? "Pick the photos" : "Change"}
        </button>
        {ready && (
          <a href={`${src}&download=1`} className="text-label inline-flex min-h-11 items-center gap-1.5 text-ink-muted">
            <Download size={16} aria-hidden="true" /> Save picture
          </a>
        )}
      </div>
      {(open || (kind === "before_after" && !ready)) && (
        <div className="grid gap-3 rounded-card border border-line bg-surface-raised p-3">
          {services.length > 1 && (
            <label className="grid gap-1">
              <span className="text-caption text-ink-muted">Which service</span>
              <select className="input" value={service} onChange={(e) => setService(e.target.value)}>
                {services.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </label>
          )}
          {reviews.length > 1 && (
            <label className="grid gap-1">
              <span className="text-caption text-ink-muted">Which review</span>
              <select className="input" value={review} onChange={(e) => setReview(e.target.value)}>
                {reviews.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.line}
                  </option>
                ))}
              </select>
            </label>
          )}
          {photos.length > 0 && (
            <div className="grid gap-2">
              <span className="text-caption text-ink-muted">
                {kind === "before_after" ? (pair.length === 0 ? "Tap the before photo" : pair.length === 1 ? "Now tap the after photo" : "Tap a photo to change it") : "Tap another photo of your work"}
              </span>
              <ul className="grid grid-cols-4 gap-2">
                {photos.map((p) => {
                  const at = pair.indexOf(p.id);
                  const on = kind === "before_after" ? at >= 0 : photo === p.id;
                  return (
                    <li key={p.id}>
                      <button
                        type="button"
                        onClick={() => pick(p.id)}
                        aria-pressed={on}
                        aria-label={kind === "before_after" ? (at === 0 ? "Before photo" : at === 1 ? "After photo" : "A photo of your work") : "A photo of your work"}
                        className={`relative block aspect-square w-full overflow-hidden rounded-md ${on ? "ring-3 ring-brand" : ""}`}
                      >
                        {/* eslint-disable-next-line @next/next/no-img-element -- their own small thumbnails */}
                        <img src={p.thumb} alt="" className="size-full object-cover" loading="lazy" />
                        {on && (
                          <span className="absolute inset-x-1 bottom-1 grid place-items-center rounded-pill bg-brand py-0.5 text-[11px] font-bold text-on-brand">
                            {kind === "before_after" ? (at === 0 ? "Before" : "After") : <Check size={14} aria-hidden="true" />}
                          </span>
                        )}
                      </button>
                    </li>
                  );
                })}
              </ul>
              {photo && kind !== "before_after" && (
                <button type="button" className="text-label min-h-11 justify-self-start text-ink-muted underline underline-offset-4" onClick={() => setPhoto(null)}>
                  Use the photo we picked
                </button>
              )}
            </div>
          )}
        </div>
      )}
    </li>
  );
}
