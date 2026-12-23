"use client";

import { ArrowDown, ArrowUp, Check, ChevronRight, Copy, Film, FolderPlus, ImagePlus, Loader2, Lock, Play, Plus, Sparkles, Star, Trash2, X } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState, useTransition } from "react";
import {
  addPhoto,
  addVideoAction,
  filePhotosAction,
  orderCollectionsAction,
  removeCollectionAction,
  saveCollectionAction,
  savePortfolio,
  type CollectionsResult,
} from "@/app/app/actions";
import { capturePoster, preparePortfolio, uploadPhoto } from "@/lib/media-client";
import { sendVideo, stageLabel, type VideoStage } from "@/lib/video-upload";
import { PAGE_LIMITS, videoProblem } from "@/lib/page";
import { COLLECTION_NAME_MAX, collectionNameProblem, freeUploadsLeft, planMessage, PLUS_ROOM, PORTFOLIO_FREE, PORTFOLIO_OPEN, type PortfolioPlan } from "@/lib/portfolio";
import type { PortfolioCollection, PortfolioPhoto, ServiceItem } from "@/lib/types";
import { VIDEO_UPLOADS } from "@/lib/features";

/** Short-video check in the browser (the server checks again): length from the file's metadata. */
function readClip(file: File): Promise<{ video: HTMLVideoElement; seconds: number }> {
  return new Promise((resolve, reject) => {
    if (!/^video\/(mp4|quicktime)$/.test(file.type)) return reject(new Error("Use an MP4 or MOV video."));
    const video = document.createElement("video");
    video.preload = "metadata";
    video.muted = true;
    video.playsInline = true;
    video.onloadedmetadata = () => resolve({ video, seconds: video.duration });
    video.onerror = () => reject(new Error("We couldn't read that video. Try another file."));
    video.src = URL.createObjectURL(file);
  });
}

const TONE = {
  open: { box: "border-success/30 bg-success-soft", icon: "text-success", Icon: Check },
  free: { box: "border-line bg-brand-soft", icon: "text-brand", Icon: Sparkles },
  locked: { box: "border-line bg-surface-sunken", icon: "text-ink-muted", Icon: Lock },
} as const;

/** A tappable name: 44px tall, filled when picked (aria-pressed or aria-checked). */
const CHIP =
  "text-label inline-flex min-h-11 items-center gap-1.5 rounded-pill border border-line-strong bg-surface-raised px-4 text-ink disabled:opacity-50 aria-pressed:border-brand aria-pressed:bg-brand aria-pressed:text-on-brand aria-checked:border-brand aria-checked:bg-brand aria-checked:text-on-brand";

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const things = (list: PortfolioPhoto[]) => {
  const v = list.filter((p) => p.kind === "video").length;
  const ph = list.length - v;
  return [ph && plural(ph, "photo"), v && plural(v, "video")].filter(Boolean).join(" and ") || "Nothing";
};

/**
 * Portfolio photos and short videos for the business page, sorted into collections ("Bridal",
 * "Gele"), free for everyone; Tikka Plus or a paid drop adds room (PRD A5). Built for owners who
 * aren't tech-savvy: the page shows the collections as a list and the unsorted work as a grid;
 * each collection and each photo opens in its own sheet. Every change saves on its own and goes
 * live straight away. The server decides what's allowed; this only shows it.
 */
export function PortfolioEditor({
  initial,
  initialCollections,
  plan,
  services,
  slug,
}: {
  initial: PortfolioPhoto[];
  initialCollections: PortfolioCollection[];
  plan: PortfolioPlan;
  services: ServiceItem[];
  slug: string;
}) {
  const [photos, setPhotos] = useState(initial);
  // Tikka Plus counts uploads, not what's on the page: removing one doesn't free an upload this month.
  const [loadedIds] = useState(() => new Set(initial.map((p) => p.id)));
  const [collections, setCollections] = useState(initialCollections);
  const [captions, setCaptions] = useState<Record<string, string>>(() => Object.fromEntries(initial.map((p) => [p.id, p.caption ?? ""])));
  const [problem, setProblem] = useState<string>();
  const [said, setSaid] = useState("");
  const [pending, start] = useTransition();

  // Which sheets are open. They stack: a photo opens on top of its collection.
  const [openCollection, setOpenCollection] = useState<string | null>(null);
  const [openPhoto, setOpenPhoto] = useState<string | null>(null);
  const [picking, setPicking] = useState<string | null>(null);
  /** Naming a new collection; the photos to put in it once it's made. */
  const [naming, setNaming] = useState<{ file: string[] } | null>(null);
  /** Just added and in no collection: offer to sort them straight away. */
  const [fresh, setFresh] = useState<string[]>([]);
  const [selecting, setSelecting] = useState(false);
  const [selected, setSelected] = useState<string[]>([]);

  const input = useRef<HTMLInputElement>(null);
  const videoInput = useRef<HTMLInputElement>(null);
  /** The collection the next upload goes into (none: not sorted). */
  const target = useRef<string | undefined>(undefined);
  const [busy, setBusy] = useState<{ done: number; total: number; into?: string } | null>(null);
  const [videoBusy, setVideoBusy] = useState<{ into?: string } | null>(null);
  const [stage, setStage] = useState<VideoStage>();

  const known = new Set(collections.map((c) => c.id));
  const inNone = (p: PortfolioPhoto) => !p.collectionId || !known.has(p.collectionId);
  const unsorted = photos.filter(inNone);
  const videos = photos.filter((p) => p.kind === "video").length;
  const addedHere = photos.filter((p) => !loadedIds.has(p.id)).length;
  const plusLeft = plan.plus ? plan.plus.perMonth - plan.plus.added - addedHere : Infinity;
  // The free 20 are uploads, once: removing a photo here doesn't give one back.
  const freeLeft = freeUploadsLeft(plan, addedHere);
  const room = Math.max(0, Math.min(plan.items - photos.length, plan.plus ? plan.plus.max - photos.length : Infinity, plusLeft, freeLeft ?? Infinity));
  const canVideo = VIDEO_UPLOADS && room > 0 && videos < plan.videos;
  /** What the add buttons say when nothing more can go in. */
  const full =
    freeLeft === 0
      ? `You've used your ${PORTFOLIO_FREE.items} free uploads. Get Tikka Plus to add ${PLUS_ROOM.perMonth} more every month.`
      : plan.plus && plusLeft <= 0 && photos.length < plan.plus.max
        ? `You've added your ${plan.plus.perMonth} new photos for this month of Plus.`
        : "Your page is full. Remove a photo to add another.";
  const message = planMessage(plan, { items: photos.length, collections: collections.length });
  const tone = TONE[message.tone];
  const nameOf = (id?: string) => collections.find((c) => c.id === id)?.name;
  const freshShown = fresh.filter((id) => unsorted.some((p) => p.id === id));

  // A message from the last change fades after a while.
  useEffect(() => {
    if (!said) return;
    const t = setTimeout(() => setSaid(""), 6000);
    return () => clearTimeout(t);
  }, [said]);

  function apply(r: CollectionsResult): r is CollectionsResult & { ok: true } {
    if (!r.ok) {
      setProblem(r.error);
      return false;
    }
    setPhotos(r.portfolio);
    setCollections(r.collections);
    return true;
  }
  const run = (action: () => Promise<CollectionsResult>, then?: (r: CollectionsResult & { ok: true }) => void) => {
    setProblem(undefined);
    start(async () => {
      const r = await action();
      if (apply(r)) then?.(r);
    });
  };

  function pickPhotos(into?: string) {
    setProblem(undefined);
    target.current = into;
    input.current?.click();
  }
  function pickVideo(into?: string) {
    setProblem(undefined);
    target.current = into;
    videoInput.current?.click();
  }

  async function upload(files: FileList | null) {
    if (!files?.length) return;
    const into = target.current;
    setProblem(undefined);
    setSaid("");
    const picked = [...files].slice(0, room);
    if (!picked.length) {
      setProblem(
        plan.plus && plusLeft <= 0 && photos.length < plan.plus.max
          ? `You've added your ${plan.plus.perMonth} new photos for this month of Plus. Your next month of Plus gives you ${plan.plus.perMonth} more.`
          : freeLeft === 0
            ? `You've used your ${PORTFOLIO_FREE.items} free uploads. Get Tikka Plus to add ${PLUS_ROOM.perMonth} more every month.`
            : `You have room for ${Math.max(plan.items, photos.length)} photos and videos. Remove a few to add more.`,
      );
      return;
    }
    const before = new Set(photos.map((p) => p.id));
    let latest = photos;
    let note: string | undefined = files.length > room ? `You had room for ${room} more, so we added the first ${room}.` : undefined;
    setBusy({ done: 0, total: picked.length, into });
    for (const file of picked) {
      try {
        const prepared = await preparePortfolio(file);
        const [url, thumbUrl] = await Promise.all([uploadPhoto(prepared.url, "portfolio"), uploadPhoto(prepared.thumbUrl, "portfolio")]);
        const res = await addPhoto({ url, thumbUrl, collectionId: into, ...prepared.details });
        if (!res.ok) {
          note = res.error;
          break;
        }
        latest = res.portfolio;
        setPhotos(res.portfolio);
      } catch (e) {
        note = (e as Error).message;
      } finally {
        setBusy((b) => (b ? { ...b, done: b.done + 1 } : b));
      }
    }
    setBusy(null);
    if (input.current) input.current.value = "";
    const added = latest.filter((p) => !before.has(p.id));
    if (note) setProblem(note);
    if (!added.length) return;
    setCaptions((c) => ({ ...Object.fromEntries(added.map((p) => [p.id, p.caption ?? ""])), ...c }));
    const where = nameOf(into);
    setSaid(`${things(added)} added${where ? ` to ${where}` : ""}. ${added.length === 1 ? "It's" : "They're"} live on your page.`);
    if (!where && !openCollection) setFresh(added.map((p) => p.id));
  }

  async function uploadVideo(file?: File) {
    if (!file) return;
    const into = target.current;
    setProblem(undefined);
    setSaid("");
    setVideoBusy({ into });
    try {
      const { video, seconds } = await readClip(file);
      const tooMuch = videoProblem(photos, seconds, file.size, plan);
      if (tooMuch) throw new Error(tooMuch);
      // Too big for a server action: the file goes straight to Bunny Stream (or Storage) and its frame
      // to Storage, then we save the links.
      const [url, thumbUrl] = await Promise.all([
        sendVideo(file, "portfolio", seconds, setStage),
        capturePoster(video, Math.min(1, seconds / 2)).then((t) => uploadPhoto(t, "portfolio")),
      ]);
      const before = new Set(photos.map((p) => p.id));
      const saved = await addVideoAction({ url, thumbUrl, seconds, collectionId: into });
      if (!saved.ok) throw new Error(saved.error);
      setPhotos(saved.portfolio);
      const where = nameOf(into);
      setSaid(`Video added${where ? ` to ${where}` : ""}. It's live on your page.`);
      const added = saved.portfolio.filter((p) => !before.has(p.id)).map((p) => p.id);
      if (!where && !openCollection) setFresh(added);
    } catch (e) {
      setProblem((e as Error).message);
    } finally {
      setVideoBusy(null);
      setStage(undefined);
      if (videoInput.current) videoInput.current.value = "";
    }
  }

  /** Captions and removals are saved by sending the whole list (that's how the portfolio saves). */
  function persist(next: PortfolioPhoto[], nextCaptions = captions, then?: () => void) {
    setProblem(undefined);
    start(async () => {
      const saved = await savePortfolio(next.map((p) => ({ id: p.id, caption: nextCaptions[p.id] })));
      setPhotos(saved);
      then?.();
    });
  }

  function file(ids: string[], into: string | null, then?: () => void) {
    if (!ids.length) return;
    run(
      () => filePhotosAction(ids, into),
      () => {
        const where = into ? nameOf(into) : undefined;
        setSaid(`${plural(ids.length, "photo")} ${where ? `moved to ${where}` : "taken out of the collection"}.`);
        setFresh((f) => f.filter((id) => !ids.includes(id)));
        then?.();
      },
    );
  }

  function create(name: string, thenFile: string[], done: (error?: string) => void) {
    const bad = collectionNameProblem(name, collections.map((c) => c.name));
    if (bad) return done(bad);
    const before = new Set(collections.map((c) => c.id));
    setProblem(undefined);
    start(async () => {
      const r = await saveCollectionAction({ name: name.trim() });
      if (!r.ok) return done(r.error);
      apply(r);
      const made = r.collections.find((c) => !before.has(c.id));
      if (made && thenFile.length) {
        const f = await filePhotosAction(thenFile, made.id);
        apply(f);
        setFresh((x) => x.filter((id) => !thenFile.includes(id)));
      }
      done();
      setSelecting(false);
      setSelected([]);
      if (made) {
        setSaid(`${made.name} made.${thenFile.length ? ` ${plural(thenFile.length, "photo")} in it.` : ""}`);
        setOpenCollection(made.id);
      }
    });
  }

  function move(id: string, by: number) {
    const ids = collections.map((c) => c.id);
    const i = ids.indexOf(id);
    const j = i + by;
    if (i < 0 || j < 0 || j >= ids.length) return;
    [ids[i], ids[j]] = [ids[j], ids[i]];
    run(() => orderCollectionsAction(ids));
  }

  const toggle = (id: string) => setSelected((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]));
  const canMake = collections.length < PORTFOLIO_OPEN.collections;
  const uploadingHere = (into?: string) => (busy && busy.into === into) || (videoBusy && videoBusy.into === into);

  const current = collections.find((c) => c.id === openCollection);
  const photo = photos.find((p) => p.id === openPhoto);
  const pickInto = collections.find((c) => c.id === picking);

  return (
    <div className="grid gap-5">
      <div className={`flex gap-3 rounded-md border p-3 ${tone.box}`}>
        <tone.Icon size={18} className={`mt-0.5 shrink-0 ${tone.icon}`} aria-hidden="true" />
        <div className="min-w-0">
          <p className="text-label">{message.title}</p>
          <p className="text-caption text-ink-muted">{message.body}</p>
          {!plan.open && (
            <Link href="/app/plus" className="text-label mt-2 inline-flex min-h-11 items-center text-brand underline">
              See Tikka Plus
            </Link>
          )}
        </div>
      </div>

      {/* 1. Add: the one thing most owners came to do. */}
      <div className="grid gap-2">
        <AddButtons
          room={room}
          full={full}
          canVideo={canVideo}
          busy={busy && busy.into === undefined ? busy : null}
          videoBusy={!!videoBusy && videoBusy.into === undefined}
          stage={stage}
          label="Add photos"
          onPhotos={() => pickPhotos(undefined)}
          onVideo={() => pickVideo(undefined)}
        />
        <p className="text-caption text-ink-muted">
          {plan.plus
            ? `${photos.length} on your page · ${Math.max(0, plusLeft)} new this month`
            : freeLeft !== null
              ? `${photos.length} on your page · ${freeLeft} free upload${freeLeft === 1 ? "" : "s"} left`
              : `${photos.length} of ${Math.max(plan.items, photos.length)} used`}{VIDEO_UPLOADS ? ` · videos up to ${PAGE_LIMITS.videoSeconds} seconds, ${plan.videos} at most` : ""}. Pick several
          photos at once from your phone.
        </p>
      </div>

      {said && !openCollection && (
        <p role="status" className="text-label flex items-center gap-1.5 rounded-md bg-success-soft px-3 py-2.5 text-success">
          <Check size={16} className="shrink-0" aria-hidden="true" /> {said}
        </p>
      )}
      {problem && !openCollection && !openPhoto && <Problem text={problem} />}

      {/* 2. Just added: sort them now, while they're in mind. */}
      {freshShown.length > 0 && (
        <div className="grid gap-3 rounded-md border border-brand/40 bg-brand-soft p-3">
          <div className="flex items-start gap-2">
            <p className="text-label min-w-0 flex-1">
              Put {freshShown.length === 1 ? "this" : `these ${freshShown.length}`} in a collection?
            </p>
            <button type="button" className="text-label -my-2 -mr-1 inline-flex min-h-11 items-center px-2 text-ink-muted" onClick={() => setFresh([])}>
              Not now
            </button>
          </div>
          <div className="-mx-3 flex gap-1.5 overflow-x-auto px-3">
            {freshShown.map((id) => {
              const p = photos.find((x) => x.id === id)!;
              return <Thumb key={id} p={p} className="size-14 shrink-0" />;
            })}
          </div>
          <div className="flex flex-wrap gap-2">
            {collections.map((c) => (
              <button key={c.id} type="button" disabled={pending} onClick={() => file(freshShown, c.id)} className={CHIP}>
                {c.name}
              </button>
            ))}
            {canMake && (
              <button type="button" onClick={() => setNaming({ file: freshShown })} className={`${CHIP} border-dashed text-brand`}>
                <Plus size={16} aria-hidden="true" /> New collection
              </button>
            )}
          </div>
        </div>
      )}

      {/* 3. Collections: a list; each opens in its own sheet. */}
      <section className="grid gap-2" aria-label="Collections">
        <div>
          <h3 className="text-label">Collections</h3>
          <p className="text-caption text-ink-muted">
            Group your work, like Bridal or Gele. Each one is a section on your page with its own link and Book button.
          </p>
        </div>
        {collections.length > 0 && (
          <ul className="grid gap-2">
            {collections.map((c) => {
              const inIt = photos.filter((p) => p.collectionId === c.id);
              const cover = inIt.find((p) => p.id === c.coverId) ?? inIt[0];
              return (
                <li key={c.id}>
                  <button
                    type="button"
                    onClick={() => (setProblem(undefined), setSaid(""), setOpenCollection(c.id))}
                    className="flex min-h-[72px] w-full items-center gap-3 rounded-md border border-line px-2 py-2 text-left"
                  >
                    {cover ? (
                      <Thumb p={cover} className="size-14 shrink-0" />
                    ) : (
                      <span className="grid size-14 shrink-0 place-items-center rounded-sm border-2 border-dashed border-line-strong text-ink-muted" aria-hidden="true">
                        <ImagePlus size={20} />
                      </span>
                    )}
                    <span className="min-w-0 flex-1 [contain:inline-size]">
                      <span className="text-body block truncate font-semibold">{c.name}</span>
                      <span className="text-caption block truncate text-ink-muted">
                        {inIt.length ? things(inIt) : <b className="text-gold-text">Empty: add photos to show it</b>}
                        {c.serviceName ? ` · Book: ${c.serviceName}` : ""}
                      </span>
                    </span>
                    <ChevronRight size={20} className="shrink-0 text-ink-muted" aria-hidden="true" />
                  </button>
                </li>
              );
            })}
          </ul>
        )}
        {canMake ? (
          <button type="button" onClick={() => (setProblem(undefined), setNaming({ file: [] }))} className="btn btn-secondary min-h-12 w-full rounded-pill sm:w-auto sm:justify-self-start sm:px-5">
            <FolderPlus aria-hidden="true" /> {collections.length ? "New collection" : "Make your first collection"}
          </button>
        ) : (
          <p className="text-caption text-ink-muted">You have {PORTFOLIO_OPEN.collections} collections, the most there can be.</p>
        )}
      </section>

      {/* 4. Everything not in a collection, as a grid of photos. */}
      {unsorted.length > 0 && (
        <section className="grid gap-2" aria-label={collections.length ? "Not in a collection" : "Your work"}>
          <div className="flex items-end justify-between gap-2">
            <div className="min-w-0">
              <h3 className="text-label">{collections.length ? "Not in a collection" : "Your work"}</h3>
              <p className="text-caption text-ink-muted">
                {selecting ? "Tap the photos you want, then pick a collection." : collections.length ? "Shown on your page as More work. Tap one to change it." : "Tap a photo to add a caption or remove it."}
              </p>
            </div>
            {unsorted.length > 1 && (collections.length > 0 || canMake) && (
              <button
                type="button"
                className="text-label inline-flex min-h-11 shrink-0 items-center px-2 text-brand"
                onClick={() => (setSelecting((s) => !s), setSelected([]))}
              >
                {selecting ? "Cancel" : "Select"}
              </button>
            )}
          </div>
          <ul className="grid grid-cols-3 gap-1.5 sm:grid-cols-4">
            {unsorted.map((p) => (
              <li key={p.id}>
                <Tile
                  p={p}
                  caption={captions[p.id]}
                  checked={selecting ? selected.includes(p.id) : undefined}
                  onClick={() => (selecting ? toggle(p.id) : (setProblem(undefined), setOpenPhoto(p.id)))}
                />
              </li>
            ))}
          </ul>
        </section>
      )}

      {/* Moving the picked photos: stays at the bottom of the screen, in thumb reach. */}
      {selecting && (
        <div className="sticky bottom-[calc(72px+env(safe-area-inset-bottom))] z-10 grid gap-2 rounded-card border border-line bg-surface-raised p-3 shadow-raised lg:bottom-4">
          <p className="text-label">{selected.length ? `Move ${plural(selected.length, "photo")} to:` : "Tap photos to pick them"}</p>
          <div className="flex flex-wrap gap-2">
            {collections.map((c) => (
              <button
                key={c.id}
                type="button"
                className={CHIP}
                disabled={!selected.length || pending}
                onClick={() => file(selected, c.id, () => (setSelecting(false), setSelected([])))}
              >
                {c.name}
              </button>
            ))}
            {canMake && (
              <button type="button" className={`${CHIP} border-dashed text-brand`} disabled={!selected.length} onClick={() => setNaming({ file: selected })}>
                <Plus size={16} aria-hidden="true" /> New collection
              </button>
            )}
          </div>
        </div>
      )}

      {current && (
        <CollectionSheet
          key={current.id}
          collection={current}
          photos={photos.filter((p) => p.collectionId === current.id)}
          captions={captions}
          others={collections.filter((c) => c.id !== current.id).map((c) => c.name)}
          services={services}
          slug={slug}
          first={collections[0]?.id === current.id}
          last={collections[collections.length - 1]?.id === current.id}
          canPick={photos.some((p) => p.collectionId !== current.id)}
          room={room}
          full={full}
          canVideo={canVideo}
          busy={busy && busy.into === current.id ? busy : null}
          videoBusy={!!videoBusy && videoBusy.into === current.id}
          stage={stage}
          locked={!!uploadingHere(current.id)}
          pending={pending}
          said={said}
          problem={problem}
          onClose={() => (setOpenCollection(null), setProblem(undefined))}
          onPhotos={() => pickPhotos(current.id)}
          onVideo={() => pickVideo(current.id)}
          onPick={() => (setProblem(undefined), setPicking(current.id))}
          onOpenPhoto={(id) => (setProblem(undefined), setOpenPhoto(id))}
          onSave={(patch, msg) =>
            run(
              () => saveCollectionAction({ id: current.id, name: current.name, serviceName: current.serviceName, coverId: current.coverId, ...patch }),
              () => setSaid(msg),
            )
          }
          onMove={(by) => move(current.id, by)}
          onRemove={() =>
            run(
              () => removeCollectionAction(current.id),
              () => (setOpenCollection(null), setSaid(`${current.name} removed. Its photos are still on your page, under Not in a collection.`)),
            )
          }
          onProblem={setProblem}
        />
      )}

      {pickInto && (
        <PickSheet
          collection={pickInto}
          photos={photos.filter((p) => p.collectionId !== pickInto.id)}
          nameOf={(p) => (inNone(p) ? undefined : nameOf(p.collectionId))}
          pending={pending}
          onClose={() => setPicking(null)}
          onAdd={(ids) => file(ids, pickInto.id, () => setPicking(null))}
        />
      )}

      {photo && (
        <PhotoSheet
          plusUploads={!!plan.plus}
          key={photo.id}
          photo={photo}
          caption={captions[photo.id] ?? ""}
          collections={collections}
          known={known}
          isCover={(() => {
            const c = collections.find((x) => x.id === photo.collectionId);
            if (!c) return false;
            const first = photos.find((p) => p.collectionId === c.id);
            return c.coverId ? c.coverId === photo.id : first?.id === photo.id;
          })()}
          pending={pending}
          problem={problem}
          onClose={() => (setOpenPhoto(null), setProblem(undefined))}
          onFile={(into) => file([photo.id], into)}
          onCover={() => {
            const c = collections.find((x) => x.id === photo.collectionId);
            if (c) run(() => saveCollectionAction({ id: c.id, name: c.name, serviceName: c.serviceName, coverId: photo.id }), () => setSaid(`Cover of ${c.name} changed.`));
          }}
          onDone={(caption) => {
            if ((captions[photo.id] ?? "") === caption) return setOpenPhoto(null);
            const next = { ...captions, [photo.id]: caption };
            setCaptions(next);
            persist(photos, next, () => (setOpenPhoto(null), setSaid("Caption saved.")));
          }}
          onRemove={() =>
            persist(
              photos.filter((x) => x.id !== photo.id),
              captions,
              () => (setOpenPhoto(null), setSaid(`${photo.kind === "video" ? "Video" : "Photo"} removed from your page.`)),
            )
          }
        />
      )}

      {naming && (
        <NameSheet
          taken={collections.map((c) => c.name)}
          ideas={ideas(services, collections)}
          count={naming.file.length}
          pending={pending}
          onClose={() => setNaming(null)}
          onCreate={(name, done) => create(name, naming.file, (e) => (done(e), !e && setNaming(null)))}
        />
      )}

      <input ref={input} type="file" accept="image/png,image/jpeg,image/webp" multiple hidden onChange={(e) => upload(e.target.files)} />
      <input ref={videoInput} type="file" accept="video/mp4,video/quicktime" hidden onChange={(e) => uploadVideo(e.target.files?.[0])} />
    </div>
  );
}

/** Names to tap instead of typing: the business's service groups, then its services. */
function ideas(services: ServiceItem[], collections: PortfolioCollection[]): string[] {
  const taken = new Set(collections.map((c) => c.name.trim().toLowerCase()));
  const groups = services.map((s) => s.group?.trim()).filter(Boolean) as string[];
  const names = services.map((s) => s.name.trim());
  const seen = new Set<string>();
  return [...groups, ...names].filter((n) => {
    const k = n.toLowerCase();
    if (!n || n.length > COLLECTION_NAME_MAX || taken.has(k) || seen.has(k)) return false;
    seen.add(k);
    return true;
  }).slice(0, 6);
}

/* ------------------------------------------------------------ small parts */

function Problem({ text }: { text: string }) {
  return (
    <p role="alert" className="text-caption font-semibold text-danger">
      {text}
    </p>
  );
}

function Thumb({ p, className = "" }: { p: PortfolioPhoto; className?: string }) {
  return (
    <span className={`relative block overflow-hidden rounded-sm bg-surface-sunken ${className}`}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={p.thumbUrl} alt="" className="size-full object-cover" loading="lazy" />
      {p.kind === "video" && (
        <span className="absolute left-1 top-1 grid size-5 place-items-center rounded-pill bg-night/70 text-on-night" aria-hidden="true">
          <Play size={10} className="fill-current" />
        </span>
      )}
    </span>
  );
}

/** A square photo in a grid: tap to open it, or (while picking) to tick it. */
function Tile({ p, caption, checked, badge, onClick }: { p: PortfolioPhoto; caption?: string; checked?: boolean; badge?: string; onClick: () => void }) {
  const what = p.kind === "video" ? "Video" : "Photo";
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={checked}
      aria-label={`${what}${caption ? `: ${caption}` : ""}${checked === undefined ? "" : checked ? ", picked" : ""}`}
      className={`relative block aspect-square w-full overflow-hidden rounded-sm bg-surface-sunken ${checked ? "ring-[3px] ring-brand ring-offset-1" : ""}`}
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={p.thumbUrl} alt="" className={`size-full object-cover transition-opacity ${checked === false ? "opacity-80" : ""}`} loading="lazy" />
      {p.kind === "video" && (
        <span className="absolute left-1.5 top-1.5 grid size-6 place-items-center rounded-pill bg-night/70 text-on-night" aria-hidden="true">
          <Play size={12} className="fill-current" />
        </span>
      )}
      {checked !== undefined && (
        <span
          className={`absolute right-1.5 top-1.5 grid size-7 place-items-center rounded-pill border-2 ${checked ? "border-brand bg-brand text-on-brand" : "border-on-night bg-night/30"}`}
          aria-hidden="true"
        >
          {checked && <Check size={16} strokeWidth={3} />}
        </span>
      )}
      {badge && <span className="text-caption absolute inset-x-0 bottom-0 bg-night/75 py-0.5 text-center text-on-night">{badge}</span>}
    </button>
  );
}

function AddButtons({
  room,
  full,
  canVideo,
  busy,
  videoBusy,
  stage,
  label,
  onPhotos,
  onVideo,
}: {
  room: number;
  full: string;
  canVideo: boolean;
  busy: { done: number; total: number } | null;
  videoBusy: boolean;
  stage?: VideoStage;
  label: string;
  onPhotos: () => void;
  onVideo: () => void;
}) {
  if (room <= 0) return <p className="text-caption rounded-md bg-surface-sunken px-3 py-2.5">{full}</p>;
  return (
    <div className={`grid gap-2 ${canVideo || videoBusy ? "grid-cols-[minmax(0,1fr)_auto]" : ""}`}>
      <button type="button" className="btn btn-lg w-full min-w-0 rounded-pill px-4" onClick={onPhotos} disabled={!!busy || videoBusy}>
        {busy ? <Loader2 className="shrink-0 animate-spin" aria-hidden="true" /> : <ImagePlus className="shrink-0" aria-hidden="true" />}
        <span className="min-w-0 truncate">{busy ? `Adding ${Math.min(busy.done + 1, busy.total)} of ${busy.total}…` : label}</span>
      </button>
      {(canVideo || videoBusy) && (
        <button type="button" className="btn btn-secondary btn-lg rounded-pill px-4" onClick={onVideo} disabled={!!busy || videoBusy} aria-label={videoBusy ? undefined : "Add a video"}>
          {videoBusy ? <Loader2 className="animate-spin" aria-hidden="true" /> : <Film aria-hidden="true" />}
          {videoBusy ? (stageLabel(stage) ?? "Adding video…") : "Video"}
        </button>
      )}
    </div>
  );
}

/** A bottom sheet: title and Close fixed at the top, actions fixed at the bottom, the middle scrolls. */
function Sheet({ title, onClose, footer, children }: { title: string; onClose: () => void; footer?: React.ReactNode; children: React.ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (d && !d.open) d.showModal();
  }, []);
  return (
    <dialog
      ref={ref}
      onClose={onClose}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      aria-label={title}
      className="sheet m-0 mt-auto w-full max-w-none bg-transparent p-0 sm:mx-auto sm:max-w-[560px]"
    >
      <div className="flex max-h-[92dvh] flex-col overflow-hidden rounded-t-[24px] bg-surface text-ink">
        <div className="flex shrink-0 items-center justify-between gap-3 border-b border-line px-4 py-3">
          <h2 className="text-title min-w-0 flex-1 truncate [contain:inline-size]">{title}</h2>
          <button type="button" onClick={onClose} className="grid size-11 shrink-0 place-items-center rounded-pill bg-surface-sunken text-ink" aria-label="Close">
            <X size={20} aria-hidden="true" />
          </button>
        </div>
        <div className="grid min-h-0 flex-1 auto-rows-max content-start gap-5 overflow-y-auto overscroll-contain px-4 py-4">{children}</div>
        {footer && <div className="grid shrink-0 gap-2 border-t border-line px-4 pt-3 pb-[calc(12px+env(safe-area-inset-bottom))]">{footer}</div>}
      </div>
    </dialog>
  );
}

/* ------------------------------------------------------------ sheets */

/** A new collection: one box, names to tap, Make it. */
function NameSheet({
  taken,
  ideas,
  count,
  pending,
  onClose,
  onCreate,
}: {
  taken: string[];
  ideas: string[];
  count: number;
  pending: boolean;
  onClose: () => void;
  onCreate: (name: string, done: (error?: string) => void) => void;
}) {
  const [name, setName] = useState("");
  const [error, setError] = useState("");
  const box = useRef<HTMLInputElement>(null);
  useEffect(() => {
    const t = setTimeout(() => box.current?.focus(), 60);
    return () => clearTimeout(t);
  }, []);
  const make = (n = name) => {
    const bad = collectionNameProblem(n, taken);
    if (bad) return setError(bad);
    onCreate(n, (e) => e && setError(e));
  };
  return (
    <Sheet
      title="New collection"
      onClose={onClose}
      footer={
        <>
          {error && <Problem text={error} />}
          <button type="button" className="btn btn-lg w-full rounded-pill" disabled={pending} onClick={() => make()}>
            {pending ? <Loader2 className="animate-spin" aria-hidden="true" /> : <Check aria-hidden="true" />}
            {count ? `Make it and add ${plural(count, "photo")}` : "Make collection"}
          </button>
        </>
      }
    >
      <label className="grid gap-1.5">
        <span className="text-label">What will you call it?</span>
        <input
          ref={box}
          className="input"
          value={name}
          maxLength={COLLECTION_NAME_MAX}
          placeholder="Bridal, Gele, Before and after"
          enterKeyHint="done"
          onChange={(e) => (setName(e.target.value), setError(""))}
          onKeyDown={(e) => e.key === "Enter" && (e.preventDefault(), make())}
        />
        <span className="text-caption text-ink-muted">Customers see this name on your page.</span>
      </label>
      {ideas.length > 0 && (
        <div className="grid gap-2">
          <span className="text-caption text-ink-muted">Or tap one:</span>
          <div className="flex flex-wrap gap-2">
            {ideas.map((n) => (
              <button key={n} type="button" className={CHIP} onClick={() => (setName(n), setError(""))} aria-pressed={name === n}>
                {n}
              </button>
            ))}
          </div>
        </div>
      )}
    </Sheet>
  );
}

/** One collection: its photos first (add more, tap one to change it), then its settings. */
function CollectionSheet({
  collection: c,
  photos,
  captions,
  others,
  services,
  slug,
  first,
  last,
  canPick,
  room,
  full,
  canVideo,
  busy,
  videoBusy,
  stage,
  locked,
  pending,
  said,
  problem,
  onClose,
  onPhotos,
  onVideo,
  onPick,
  onOpenPhoto,
  onSave,
  onMove,
  onRemove,
  onProblem,
}: {
  collection: PortfolioCollection;
  photos: PortfolioPhoto[];
  captions: Record<string, string>;
  others: string[];
  services: ServiceItem[];
  slug: string;
  first: boolean;
  last: boolean;
  canPick: boolean;
  room: number;
  full: string;
  canVideo: boolean;
  busy: { done: number; total: number } | null;
  videoBusy: boolean;
  stage?: VideoStage;
  locked: boolean;
  pending: boolean;
  said: string;
  problem?: string;
  onClose: () => void;
  onPhotos: () => void;
  onVideo: () => void;
  onPick: () => void;
  onOpenPhoto: (id: string) => void;
  onSave: (patch: { name?: string; serviceName?: string }, said: string) => void;
  onMove: (by: number) => void;
  onRemove: () => void;
  onProblem: (p?: string) => void;
}) {
  const [name, setName] = useState(c.name);
  const [confirming, setConfirming] = useState(false);
  const [copied, setCopied] = useState(false);
  const serviceNames = services.map((s) => s.name);
  const service = c.serviceName && serviceNames.includes(c.serviceName) ? c.serviceName : "";
  const cover = photos.find((p) => p.id === c.coverId) ?? photos[0];
  const link = `usetikka.com/${slug}/work/${c.slug}`;

  function rename() {
    const n = name.trim();
    if (n === c.name) return;
    const bad = collectionNameProblem(n, others);
    if (bad) return onProblem(bad);
    onSave({ name: n }, `Renamed to ${n}.`);
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(`https://${link}`);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      onProblem("Couldn't copy. Press and hold the link to copy it.");
    }
  }

  return (
    <Sheet
      title={c.name}
      onClose={onClose}
      footer={
        <>
          {/* Down here, so the photos above don't jump when it goes. */}
          {problem ? (
            <Problem text={problem} />
          ) : (
            said && (
              <p role="status" className="text-label flex items-center gap-1.5 text-success">
                <Check size={16} className="shrink-0" aria-hidden="true" /> {said}
              </p>
            )
          )}
          <AddButtons
            room={room}
            full={full}
            canVideo={canVideo}
            busy={busy}
            videoBusy={videoBusy}
            stage={stage}
            label={photos.length ? "Add more photos" : "Add photos"}
            onPhotos={onPhotos}
            onVideo={onVideo}
          />
        </>
      }
    >
      <section className="grid gap-2" aria-label="Photos in this collection">
        {photos.length ? (
          <>
            <p className="text-caption text-ink-muted">
              {things(photos)}. Tap one to add a caption, make it the cover, move it or remove it.
            </p>
            <ul className="grid grid-cols-3 gap-1.5">
              {photos.map((p) => (
                <li key={p.id}>
                  <Tile p={p} caption={captions[p.id]} badge={p.id === cover?.id ? "Cover" : undefined} onClick={() => onOpenPhoto(p.id)} />
                </li>
              ))}
            </ul>
          </>
        ) : (
          <div className="grid justify-items-center gap-1 rounded-md border-2 border-dashed border-line-strong px-4 py-6 text-center">
            <ImagePlus className="text-brand" aria-hidden="true" />
            <p className="text-label">Nothing in {c.name} yet</p>
            <p className="text-caption text-ink-muted">Add photos from your phone below{canPick ? ", or pick ones already on your page" : ""}. It shows on your page once it has one.</p>
          </div>
        )}
        {canPick && !locked && (
          <button type="button" className="btn btn-secondary min-h-12 w-full rounded-pill" onClick={onPick}>
            <Plus aria-hidden="true" /> Pick from photos on your page
          </button>
        )}
      </section>

      <section className="grid gap-4 rounded-md border border-line p-3" aria-label="Collection settings">
        <label className="grid gap-1.5">
          <span className="text-label">Name</span>
          <span className="flex gap-2">
            <input className="input min-w-0 flex-1" value={name} maxLength={COLLECTION_NAME_MAX} onChange={(e) => (setName(e.target.value), onProblem(undefined))} onKeyDown={(e) => e.key === "Enter" && (e.preventDefault(), rename())} />
            {name.trim() !== c.name && (
              <button type="button" className="btn min-h-12 shrink-0 px-4" disabled={pending} onClick={rename}>
                Save
              </button>
            )}
          </span>
        </label>
        <label className="grid gap-1.5">
          <span className="text-label">Its Book button books</span>
          <select
            className="input"
            value={service}
            disabled={pending}
            onChange={(e) => onSave({ serviceName: e.target.value || undefined }, e.target.value ? `Its Book button now books ${e.target.value}.` : "Its Book button now asks for an appointment.")}
          >
            <option value="">An appointment (no service)</option>
            {serviceNames.map((n) => (
              <option key={n} value={n}>
                {n}
              </option>
            ))}
          </select>
          {!serviceNames.length && <span className="text-caption text-ink-muted">Add your services on this page to pick one here.</span>}
        </label>
        <div className="grid gap-1.5">
          <span className="text-label">Its own link</span>
          <div className="flex items-start gap-2">
            {/* The whole link, wrapping on a phone: unbroken, it would push the page wider than the screen. */}
            <span className="text-caption min-w-0 flex-1 break-all rounded-sm border border-line bg-surface-raised px-3 py-2.5 font-mono">{link}</span>
            <button type="button" className="btn btn-secondary min-h-11 shrink-0" onClick={copy}>
              {copied ? <Check /> : <Copy />}
              {copied ? "Copied" : "Copy"}
            </button>
          </div>
          <span className="text-caption text-ink-muted">Share it on WhatsApp or Instagram to show only this work.</span>
        </div>
        {(!first || !last) && (
          <div className="grid gap-1.5">
            <span className="text-label">Place on your page</span>
            <div className="grid grid-cols-2 gap-2">
              <button type="button" className="btn btn-secondary min-h-11 rounded-pill" disabled={first || pending} onClick={() => onMove(-1)}>
                <ArrowUp size={16} aria-hidden="true" /> Show earlier
              </button>
              <button type="button" className="btn btn-secondary min-h-11 rounded-pill" disabled={last || pending} onClick={() => onMove(1)}>
                <ArrowDown size={16} aria-hidden="true" /> Show later
              </button>
            </div>
          </div>
        )}
      </section>

      {confirming ? (
        <div className="grid gap-2 rounded-md bg-danger-soft p-3">
          <p className="text-body">Remove the {c.name} collection? Its photos stay on your page, under Not in a collection.</p>
          <div className="grid grid-cols-2 gap-2">
            <button type="button" className="btn btn-secondary min-h-12 rounded-pill" disabled={pending} onClick={() => setConfirming(false)}>
              Keep it
            </button>
            <button type="button" className="btn min-h-12 rounded-pill bg-danger text-on-brand" disabled={pending} onClick={onRemove}>
              {pending ? <Loader2 className="animate-spin" aria-hidden="true" /> : <Trash2 aria-hidden="true" />} Remove
            </button>
          </div>
        </div>
      ) : (
        <button type="button" className="btn btn-ghost min-h-11 justify-self-center text-label text-danger" onClick={() => setConfirming(true)}>
          <Trash2 aria-hidden="true" /> Remove collection
        </button>
      )}
    </Sheet>
  );
}

/** Put photos already on the page into a collection: tick them, then Add. */
function PickSheet({
  collection: c,
  photos,
  nameOf,
  pending,
  onClose,
  onAdd,
}: {
  collection: PortfolioCollection;
  photos: PortfolioPhoto[];
  nameOf: (p: PortfolioPhoto) => string | undefined;
  pending: boolean;
  onClose: () => void;
  onAdd: (ids: string[]) => void;
}) {
  const [picked, setPicked] = useState<string[]>([]);
  // Photos in no collection first: they're the ones most likely to be wanted.
  const sorted = [...photos.filter((p) => !nameOf(p)), ...photos.filter((p) => nameOf(p))];
  const moving = picked.filter((id) => nameOf(sorted.find((p) => p.id === id)!)).length;
  return (
    <Sheet
      title={`Add to ${c.name}`}
      onClose={onClose}
      footer={
        <>
          {moving > 0 && <p className="text-caption text-ink-muted">{plural(moving, "photo")} will move out of {moving === 1 ? "its" : "their"} other collection.</p>}
          <button type="button" className="btn btn-lg w-full rounded-pill" disabled={!picked.length || pending} onClick={() => onAdd(picked)}>
            {pending ? <Loader2 className="animate-spin" aria-hidden="true" /> : <Check aria-hidden="true" />}
            {picked.length ? `Add ${plural(picked.length, "photo")}` : "Tap photos to pick them"}
          </button>
        </>
      }
    >
      <p className="text-caption text-ink-muted">Tap the photos you want in {c.name}. A photo sits in one collection at a time.</p>
      <ul className="grid grid-cols-3 gap-1.5">
        {sorted.map((p) => (
          <li key={p.id}>
            <Tile
              p={p}
              checked={picked.includes(p.id)}
              badge={nameOf(p)}
              onClick={() => setPicked((s) => (s.includes(p.id) ? s.filter((x) => x !== p.id) : [...s, p.id]))}
            />
          </li>
        ))}
      </ul>
    </Sheet>
  );
}

/** One photo or video: see it big, caption, which collection, cover, remove. */
function PhotoSheet({
  photo: p,
  caption: initialCaption,
  collections,
  known,
  isCover,
  pending,
  problem,
  onClose,
  onFile,
  onCover,
  onDone,
  onRemove,
  plusUploads = false,
}: {
  photo: PortfolioPhoto;
  caption: string;
  collections: PortfolioCollection[];
  known: Set<string>;
  isCover: boolean;
  pending: boolean;
  problem?: string;
  onClose: () => void;
  onFile: (into: string | null) => void;
  onCover: () => void;
  onDone: (caption: string) => void;
  onRemove: () => void;
  /** Tikka Plus counts uploads, so removing one doesn't give it back this month. */
  plusUploads?: boolean;
}) {
  const [caption, setCaption] = useState(initialCaption);
  const [removing, setRemoving] = useState(false);
  const what = p.kind === "video" ? "video" : "photo";
  const inside = p.collectionId && known.has(p.collectionId) ? p.collectionId : null;
  return (
    <Sheet
      title={`Your ${what}`}
      onClose={onClose}
      footer={
        <>
          {problem && <Problem text={problem} />}
          {removing ? (
            <>
              <p className="text-body">Remove this {what} from your page?</p>
              {plusUploads && <p className="text-caption text-ink-muted">Removing it won&apos;t give you an upload back this month.</p>}
              <div className="grid grid-cols-2 gap-2">
                <button type="button" className="btn btn-secondary min-h-12 rounded-pill" disabled={pending} onClick={() => setRemoving(false)}>
                  Keep it
                </button>
                <button type="button" className="btn min-h-12 rounded-pill bg-danger text-on-brand" disabled={pending} onClick={onRemove}>
                  {pending ? <Loader2 className="animate-spin" aria-hidden="true" /> : <Trash2 aria-hidden="true" />} Remove
                </button>
              </div>
            </>
          ) : (
            <div className="grid grid-cols-[auto_1fr] gap-2">
              <button type="button" className="btn btn-secondary min-h-12 rounded-pill px-4 text-danger" disabled={pending} onClick={() => setRemoving(true)} aria-label={`Remove ${what}`}>
                <Trash2 aria-hidden="true" />
              </button>
              <button type="button" className="btn btn-lg w-full rounded-pill" disabled={pending} onClick={() => onDone(caption.trim())}>
                {pending ? <Loader2 className="animate-spin" aria-hidden="true" /> : <Check aria-hidden="true" />} Done
              </button>
            </div>
          )}
        </>
      }
    >
      <div className="relative overflow-hidden rounded-md bg-night">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={p.kind === "video" ? p.thumbUrl : p.url} alt="" className="mx-auto max-h-[42dvh] w-auto object-contain" />
        {p.kind === "video" && (
          <span className="text-caption absolute left-2 top-2 flex items-center gap-1 rounded-pill bg-night/70 px-2 py-1 text-on-night">
            <Play size={12} className="fill-current" aria-hidden="true" /> Video{p.seconds ? ` · ${Math.round(p.seconds)}s` : ""}
          </span>
        )}
      </div>

      <label className="grid gap-1.5">
        <span className="text-label">Caption (optional)</span>
        <input className="input" value={caption} maxLength={80} placeholder="e.g. Bride's look for a Lekki wedding" onChange={(e) => setCaption(e.target.value)} />
        <span className="text-caption text-ink-muted">Shown when people open it full screen.</span>
      </label>

      {collections.length > 0 && (
        <div className="grid gap-2" role="radiogroup" aria-label="Collection">
          <span className="text-label">Collection</span>
          <div className="flex flex-wrap gap-2">
            {collections.map((c) => (
              <button key={c.id} type="button" role="radio" aria-checked={inside === c.id} disabled={pending} className={CHIP} onClick={() => inside !== c.id && onFile(c.id)}>
                {inside === c.id && <Check size={16} aria-hidden="true" />} {c.name}
              </button>
            ))}
            <button type="button" role="radio" aria-checked={!inside} disabled={pending} className={CHIP} onClick={() => inside && onFile(null)}>
              {!inside && <Check size={16} aria-hidden="true" />} None
            </button>
          </div>
        </div>
      )}

      {inside && p.kind !== "video" && (
        <button type="button" className="btn btn-secondary min-h-12 rounded-pill" disabled={pending || isCover} onClick={onCover}>
          <Star aria-hidden="true" className={isCover ? "fill-current text-gold-text" : ""} />
          {isCover ? "This is the cover" : "Make it the cover"}
        </button>
      )}
    </Sheet>
  );
}
