"use client";

import { Check, Copy, Download, ImagePlus, Share2 } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { markJobAction } from "@/app/app/jobs-actions";
import { EVENTS, track } from "@/lib/analytics";
import type { StatusDay } from "@/lib/status-calendar";

// Ready posts (Tikka Plus phase 2 step 3): four pictures in the business's own brand and page style,
// for WhatsApp status or Instagram. Each card: the picture, one Share button, and behind a tap the
// choices (which service, which review, another photo). Everything is drawn by /api/posts/image.

type Kind = "service" | "free" | "review" | "before_after";
const FULL_DAY: Record<string, string> = { Mon: "Monday", Tue: "Tuesday", Wed: "Wednesday", Thu: "Thursday", Fri: "Friday", Sat: "Saturday", Sun: "Sunday" };
type Photo = { id: string; thumb: string };
/** One side of a before and after: a work photo (by id) or a photo from their phone (kept only in this tab). */
type Side = { id: string; thumb: string } | { file: Blob; thumb: string };

/**
 * A photo from the phone's gallery, made small enough to send (at most 1600px, JPEG). It's sent only
 * to draw the picture and never stored: before photos aren't something owners put on their page.
 */
async function shrink(file: File): Promise<Blob> {
  const bmp = await createImageBitmap(file);
  const scale = Math.min(1, 1600 / Math.max(bmp.width, bmp.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bmp.width * scale);
  canvas.height = Math.round(bmp.height * scale);
  canvas.getContext("2d")!.drawImage(bmp, 0, 0, canvas.width, canvas.height);
  bmp.close();
  return new Promise((res, rej) => canvas.toBlob((b) => (b ? res(b) : rej(new Error("photo"))), "image/jpeg", 0.85));
}

export function ReadyPosts({
  slug,
  link,
  services,
  reviews,
  photos,
  week,
  today,
}: {
  slug: string;
  link: string;
  services: { id: string; name: string }[];
  reviews: { id: string; line: string }[];
  photos: Photo[];
  /** The status calendar's week, Monday first (lib/status-calendar.ts). */
  week: StatusDay[];
  /** Today's day key. */
  today: string;
}) {
  const [f, setF] = useState<"status" | "square">("status");
  const [day, setDay] = useState(today);
  const idea = week.find((d) => d.day === day) ?? week[0];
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
      {idea && (
        <section id="today" className="grid scroll-mt-20 gap-4 rounded-card border border-line bg-surface-raised p-4" aria-labelledby="today-h">
          <div>
            <h2 id="today-h" className="text-heading">
              {idea.day === today ? "Today's status" : `${FULL_DAY[idea.label] ?? idea.label}'s status`}
            </h2>
            <p className="text-caption text-ink-muted">A new one every day, with the words to post with it. Tap Share and pick WhatsApp.</p>
          </div>
          <ul className="grid gap-5">
            <Post
              key={`${idea.day}-${idea.kind}`}
              kind={idea.kind}
              title={idea.title}
              f={f}
              slug={slug}
              link={link}
              services={idea.serviceId ? [{ id: idea.serviceId, name: idea.title }] : []}
              reviews={idea.reviewId ? [{ id: idea.reviewId, line: idea.title }] : []}
              photos={photos}
              words={idea.words}
              onShared={idea.day === today ? () => markJobAction({ via: "job", kind: "status", ref: today }).catch(() => null) : undefined}
            />
          </ul>
          <div className="grid gap-2">
            <h3 className="text-label">This week</h3>
            <ol className="grid gap-1.5">
              {week.map((d) => (
                <li key={d.day}>
                  <button
                    type="button"
                    onClick={() => setDay(d.day)}
                    aria-pressed={d.day === idea.day}
                    className={`flex min-h-12 w-full items-center gap-3 rounded-md px-3 text-left ${d.day === idea.day ? "bg-brand-soft" : "bg-surface-sunken"}`}
                  >
                    <span className={`w-10 shrink-0 text-label ${d.day === today ? "text-brand" : ""}`}>{d.label}</span>
                    <span className="min-w-0 flex-1 truncate text-body">{d.title}</span>
                    {d.day === today && <span className="text-caption font-semibold text-brand">Today</span>}
                  </button>
                </li>
              ))}
            </ol>
          </div>
        </section>
      )}
      <h2 className="text-heading">All your posts</h2>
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
        {services.length > 0 && <Post kind="before_after" title="Before and after" f={f} slug={slug} link={link} services={services} photos={photos} />}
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
  words,
  onShared,
}: {
  kind: Kind;
  title: string;
  f: "status" | "square";
  slug: string;
  link: string;
  services?: { id: string; name: string }[];
  reviews?: { id: string; line: string }[];
  photos: Photo[];
  /** The words to post with it (the status calendar's); without them, just the link. */
  words?: string;
  onShared?: () => void;
}) {
  const [service, setService] = useState(services[0]?.id ?? "");
  const [review, setReview] = useState(reviews[0]?.id ?? "");
  const [photo, setPhoto] = useState<string | null>(null);
  const [pair, setPair] = useState<(Side | null)[]>([null, null]);
  const [phoneUrl, setPhoneUrl] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");
  const ready = kind !== "before_after" || (!!pair[0] && !!pair[1]);
  // A side from the phone can't go in a link: the picture is drawn from a POST and shown from memory.
  const fromPhone = kind === "before_after" && pair.some((x) => x && "file" in x);
  const q = new URLSearchParams({ k: kind, f });
  if (service && (kind === "service" || kind === "before_after")) q.set("s", service);
  if (review && kind === "review") q.set("r", review);
  if (photo && kind !== "before_after") q.set("p", photo);
  if (kind === "before_after") {
    pair.forEach((x, i) => {
      if (x && "id" in x) q.set(i === 0 ? "b1" : "b2", x.id);
    });
  }
  const src = `/api/posts/image?${q}`;
  const text = words ?? `Book here: ${link}`;
  const [copied, setCopied] = useState(false);

  /** The picture: a GET for their own photos, a POST carrying the phone's photos. */
  async function picture(preview = false): Promise<Blob> {
    if (!fromPhone) return (await fetch(preview ? `${src}&w=preview` : src)).blob();
    const body = new FormData();
    q.forEach((v, k) => body.set(k, v));
    if (preview) body.set("w", "preview");
    pair.forEach((x, i) => {
      if (x && "file" in x) body.set(i === 0 ? "before" : "after", x.file, "photo.jpg");
    });
    const r = await fetch("/api/posts/image", { method: "POST", body });
    if (!r.ok) throw new Error(String(r.status));
    return r.blob();
  }

  const key = fromPhone ? `${src}|${pair.map((x) => x?.thumb).join("|")}` : "";
  useEffect(() => {
    if (!key || !ready) return;
    let url = "";
    let live = true;
    picture(true)
      .then((b) => {
        url = URL.createObjectURL(b);
        if (live) setPhoneUrl(url);
      })
      .catch(() => live && setNote("That photo didn't work. Try another one."));
    return () => {
      live = false;
      setPhoneUrl(null);
      if (url) URL.revokeObjectURL(url);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- key stands for everything picture() reads
  }, [key, ready]);

  async function save() {
    setBusy(true);
    try {
      const a = document.createElement("a");
      a.href = URL.createObjectURL(await picture());
      a.download = `${slug}-${kind.replace("_", "-")}-${f}.jpg`;
      a.click();
      URL.revokeObjectURL(a.href);
      track(EVENTS.statusImageSaved, { how: "download", post: kind });
      onShared?.();
    } catch {
      setNote("That didn't work. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  }

  async function share() {
    setBusy(true);
    setNote("");
    try {
      const blob = await picture();
      const file = new File([blob], `${slug}-${kind.replace("_", "-")}.jpg`, { type: "image/jpeg" });
      if (navigator.canShare?.({ files: [file] })) {
        await navigator.share({ files: [file], text });
        track(EVENTS.statusImageSaved, { how: "share", post: kind });
        onShared?.();
        return;
      }
      // No share sheet (most computers): save it instead.
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = file.name;
      a.click();
      URL.revokeObjectURL(a.href);
      track(EVENTS.statusImageSaved, { how: "download", post: kind });
      onShared?.();
      setNote("Saved to your downloads.");
    } catch (e) {
      if ((e as Error).name !== "AbortError") setNote("That didn't work. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  }

  const pick = (p: Photo) => {
    if (kind !== "before_after") {
      setPhoto(p.id);
      return;
    }
    // Fills the before first, then the after; once both are in, it changes the after.
    setPair(([b, a]) => (!b ? [{ id: p.id, thumb: p.thumb }, a] : [b, { id: p.id, thumb: p.thumb }]));
  };

  async function fromGallery(i: 0 | 1, file: File | undefined) {
    if (!file) return;
    setNote("");
    try {
      const small = await shrink(file);
      const side: Side = { file: small, thumb: URL.createObjectURL(small) };
      setPair((p) => (i === 0 ? [side, p[1]] : [p[0], side]));
    } catch {
      setNote("That photo didn't work. Try another one.");
    }
  }

  return (
    <li className="grid content-start gap-3">
      <h2 className="text-[17px] font-bold">{title}</h2>
      {ready && (!fromPhone || phoneUrl) ? (
        // eslint-disable-next-line @next/next/no-img-element -- drawn on the server for this business
        <img key={fromPhone ? phoneUrl! : src} src={fromPhone ? phoneUrl! : `${src}&w=preview`} alt={title} className="block w-full rounded-card border border-line bg-surface-sunken" style={{ aspectRatio: f === "square" ? "1" : "9 / 16" }} />
      ) : kind === "before_after" && !ready ? (
        <BeforeAfterPick pair={pair} f={f} onFile={fromGallery} />
      ) : (
        <div className="grid place-items-center rounded-card border border-line bg-surface-sunken p-6" style={{ aspectRatio: f === "square" ? "1" : "9 / 16" }}>
          <p className="text-body text-ink-muted">Getting it ready…</p>
        </div>
      )}
      {ready && (
        <button type="button" className="btn btn-primary btn-lg w-full" disabled={busy} onClick={share}>
          <Share2 aria-hidden="true" /> {busy ? "Getting it ready…" : "Share"}
        </button>
      )}
      {words && (
        <div className="grid gap-2 rounded-md bg-surface-sunken p-3">
          <p className="text-caption font-semibold text-ink-muted">Words to post with it</p>
          <p className="whitespace-pre-line text-body">{words}</p>
          <button
            type="button"
            className="text-label inline-flex min-h-11 items-center gap-1.5 justify-self-start text-brand"
            onClick={() =>
              navigator.clipboard
                ?.writeText(words)
                .then(() => setCopied(true))
                .catch(() => null)
            }
          >
            {copied ? <Check size={16} aria-hidden="true" /> : <Copy size={16} aria-hidden="true" />} {copied ? "Copied" : "Copy the words"}
          </button>
        </div>
      )}
      {note && (
        <p role="status" className="text-caption text-ink-muted">
          {note}
        </p>
      )}
      <div className="flex flex-wrap items-center gap-x-4">
        {(ready || photos.length > 0 || services.length > 1) && (
          <button type="button" className="text-label min-h-11 text-brand" aria-expanded={open} onClick={() => setOpen((v) => !v)}>
            {open ? "Done" : kind === "before_after" && !ready ? "Or use photos of your work" : "Change"}
          </button>
        )}
        {ready &&
          (fromPhone ? (
            <button type="button" disabled={busy} onClick={save} className="text-label inline-flex min-h-11 items-center gap-1.5 text-ink-muted">
              <Download size={16} aria-hidden="true" /> Save picture
            </button>
          ) : (
            <a href={`${src}&download=1`} className="text-label inline-flex min-h-11 items-center gap-1.5 text-ink-muted">
              <Download size={16} aria-hidden="true" /> Save picture
            </a>
          ))}
      </div>
      {open && (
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
          {kind === "before_after" && ready && <BeforeAfterPick pair={pair} f={f} onFile={fromGallery} small />}
          {photos.length > 0 && (
            <div className="grid gap-2">
              <span className="text-caption text-ink-muted">{kind === "before_after" ? "Or tap a photo of your work" : "Tap another photo of your work"}</span>
              <ul className="grid grid-cols-4 gap-2">
                {photos.map((p) => {
                  const at = pair.findIndex((x) => x && "id" in x && x.id === p.id);
                  const on = kind === "before_after" ? at >= 0 : photo === p.id;
                  return (
                    <li key={p.id}>
                      <button
                        type="button"
                        onClick={() => pick(p)}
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

/**
 * The two sides of a before and after, each tapped to pick a photo from the phone's gallery. Owners
 * rarely keep before photos on their page, so the gallery comes first; their work photos are below.
 */
function BeforeAfterPick({ pair, f, onFile, small = false }: { pair: (Side | null)[]; f: "status" | "square"; onFile: (i: 0 | 1, file: File | undefined) => void; small?: boolean }) {
  return (
    <div className={`grid gap-3 rounded-card ${small ? "" : "border border-dashed border-line bg-surface-sunken p-4"}`}>
      {!small && <p className="text-body">Pick a before photo and an after photo from your phone.</p>}
      <div className="grid grid-cols-2 gap-3">
        {(["Before", "After"] as const).map((label, i) => {
          const side = pair[i];
          return (
            <label key={label} className="grid cursor-pointer gap-1.5">
              <span className="text-label">{label}</span>
              <span className="relative grid w-full place-items-center overflow-hidden rounded-md border border-line bg-surface-raised" style={{ aspectRatio: small || f === "square" ? "1" : "3 / 4" }}>
                {side ? (
                  // eslint-disable-next-line @next/next/no-img-element -- their own photo, shown from this tab
                  <img src={side.thumb} alt="" className="size-full object-cover" />
                ) : (
                  <span className="grid justify-items-center gap-1 p-2 text-center text-caption text-ink-muted">
                    <ImagePlus size={24} aria-hidden="true" /> Tap to pick from your phone
                  </span>
                )}
              </span>
              {side && <span className="text-caption text-brand">Change</span>}
              <input
                type="file"
                accept="image/*"
                className="sr-only"
                aria-label={`${label} photo from your phone`}
                onChange={(e) => {
                  onFile(i as 0 | 1, e.target.files?.[0]);
                  e.target.value = "";
                }}
              />
            </label>
          );
        })}
      </div>
      <p className="text-caption text-ink-muted">Photos from your phone are only used to make this picture. They aren&apos;t added to your page.</p>
    </div>
  );
}
