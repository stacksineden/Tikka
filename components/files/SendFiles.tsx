"use client";

// Send their files, from a booking or the gallery (docs/FILE_DELIVERY.md): pick from what's in the gallery
// or add from this phone, tick what goes on the link, tap the ones for the business's own page, then send
// it from the owner's WhatsApp. One decision per step. The upload lives in lib/file-upload.ts, so closing
// this and using the rest of Tikka doesn't stop it. Everything uploaded stays in the gallery; the link has
// only the ticked ones, and opened again while it works, this changes what's on it.

import { Check, ImagePlus, Images, Loader2, RotateCw, Smartphone, WifiOff, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useEffectEvent, useRef, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { PlusGate } from "@/components/plus/PlusGate";
import { ActionIcon } from "@/components/tikka/ActionIcon";
import { Chip, Sheet } from "@/components/today/Sheet";
import { whatsappLink } from "@/lib/booking";
import { changedMessage, deliveryMessage, fileSize, filesWord, fitting, lastDay, totalBytes } from "@/lib/client-files";
import type { OpenResult, StoredDelivery } from "@/lib/client-files-data";
import { VIDEO_UPLOADS } from "@/lib/features";
import { addPicked, busy, filesApi, forget, isIphone, removePicked, startFrom, timeLeft, tryAgain, type UpFile, useUpload } from "@/lib/file-upload";
import { PAGE_LIMITS } from "@/lib/page";
import { putOnPage } from "@/lib/to-page";
import { toast } from "@/lib/toast";
import { FileThumb } from "./FileThumb";

export interface FilesBooking {
  id: string;
  name: string;
  what: string;
  phone?: string;
  /** Booked it themselves (page or Tikka), not added by the owner. */
  online: boolean;
}
export interface FilesBusiness {
  name: string;
  slug: string;
  collections: { id: string; name: string; serviceName?: string }[];
}
export const fileLink = (token: string) => `usetikka.com/f/${token}`;

const NO_START: Record<string, string> = {
  not_found: "We can't find this booking.",
  cancelled: "This booking was cancelled, so files can't be sent from it.",
  signed_out: "You've been signed out. Sign in again to send files.",
};
const NOTHING = () => () => {};

/** Photos, and videos short enough for the page that are still on this phone. */
const canShow = (f: UpFile) => !!f.thumb && (f.kind === "photo" || (!!f.file && VIDEO_UPLOADS && !!f.seconds && f.seconds <= PAGE_LIMITS.videoSeconds + 0.5 && f.bytes <= PAGE_LIMITS.videoMb * 1024 * 1024));

export function SendFiles({ booking, business, onClose, pick, keep = false }: { booking: FilesBooking; business: FilesBusiness; onClose: () => void; /** From the gallery: these files (by id), straight to the link. */ pick?: string[]; /** From the gallery's Add button: they can stay there without being sent. */ keep?: boolean }) {
  const router = useRouter();
  const [step, setStep] = useState<"where" | "add" | "page" | "send">("add");
  const [opened, setOpened] = useState<OpenResult | { kind: "loading" | "signed_out" }>({ kind: "loading" });
  const [tries, setTries] = useState(0);
  const draft = opened.kind === "open" || opened.kind === "sent" ? opened : null;
  /** Changing a link they already have. */
  const changing = opened.kind === "sent";
  /** Chose "From this phone": what went on the last link isn't on this one unless they tick it. */
  const [fresh, setFresh] = useState(false);
  /** Ticks the owner changed; the rest are as they start (ticked()). */
  const [ticks, setTicks] = useState<Record<string, boolean>>({});
  const id = draft?.delivery.id ?? "";
  const up = useUpload(id);
  const files = up.files;
  const iphone = useSyncExternalStore(NOTHING, isIphone, () => false);
  const [picked, setPicked] = useState<string[]>([]);
  const [added, setAdded] = useState<string[]>([]);
  const [collection, setCollection] = useState(() => (business.collections.find((c) => c.serviceName === booking.what) ?? business.collections.find((c) => c.name.toLowerCase() === booking.what.toLowerCase()))?.id ?? "");
  const [problem, setProblem] = useState("");
  const [working, setWorking] = useState("");
  const [sent, setSent] = useState<StoredDelivery | null>(null);
  const [copied, setCopied] = useState("");

  useEffect(() => {
    let on = true;
    filesApi<OpenResult>({ do: "open", id: booking.id })
      .then((r) => {
        if (!on) return;
        if (r.kind === "open" || r.kind === "sent") startFrom(r.delivery.id, r.delivery.files);
        setOpened(r);
        // Something in the gallery and no link working: from there, or from this phone?
        if (r.kind === "open" && !keep && !pick && r.delivery.files.some((f) => f.done)) setStep("where");
      })
      .catch(() => on && setOpened({ kind: "error" }));
    return () => {
      on = false;
    };
  }, [booking.id, tries, keep, pick]);

  const uploading = busy(up);
  const stuck = files.filter((f) => f.state === "failed" || f.state === "again");
  const failed = files.filter((f) => f.state === "failed");
  const before = new Map(draft?.delivery.files.map((f) => [f.id, f.onLink]));
  /** On the link: what they picked in the gallery or just added, what's on it already, and everything the first time. */
  const ticked = (f: UpFile) => f.state === "done" && (ticks[f.key] ?? (!!f.file || !!pick?.includes(f.id!) || (!!before.get(f.id!) && (changing || (!pick && !fresh))) || (!pick && !draft?.delivery.sentAt)));
  const chosen = files.filter(ticked);
  /** Only what's going up now: the bar isn't about what was here before. */
  const adding = files.filter((f) => f.file || f.state !== "done");
  const total = totalBytes(adding);
  const gone = adding.reduce((n, f) => n + (f.state === "done" ? f.bytes : f.sent), 0);
  // What was already counted when this opened, and what's been picked since.
  const counted = new Set(draft?.delivery.files.map((f) => f.id));
  const used = (draft?.used ?? 0) + totalBytes(files.filter((f) => !f.id || !counted.has(f.id)));
  /** Their plan's space (none on Free, Tikka Plus 50 GB, Tikka Pro 200 GB). */
  const limit = draft?.limit ?? 0;
  const room = Math.max(0, limit - used);
  const [full, setFull] = useState(false);
  const forPage = chosen.filter((f) => f.file && canShow(f));

  async function choose(list: FileList | null) {
    if (!list?.length) return;
    const all = [...list].map((file) => ({ file, bytes: file.size }));
    // Files already here (picked again to carry on) don't need new room.
    const known = all.filter((x) => files.some((f) => f.bytes === x.bytes && f.name === x.file.name));
    const { fit, left } = fitting(all.filter((x) => !known.includes(x)), used, limit);
    setProblem("");
    setFull(!!left);
    const { skipped } = await addPicked(id, [...known, ...fit].map((x) => x.file));
    setProblem(
      [
        skipped && `${skipped === 1 ? "1 file wasn't" : `${skipped} files weren't`} a photo or video, so we left ${skipped === 1 ? "it" : "them"} out.`,
        left && `${left === 1 ? "1 file doesn't" : `${left} files don't`} fit in the ${fileSize(room)} you have left.`,
      ].filter(Boolean).join(" "),
    );
  }
  const toggle = (k: string) => setPicked((p) => (p.includes(k) ? p.filter((x) => x !== k) : [...p, k]));

  async function addToPage() {
    setProblem("");
    const list = forPage.filter((f) => picked.includes(f.key) && !added.includes(f.key));
    const collectionId = collection || undefined;
    let n = 0;
    for (const f of list) {
      setWorking(`Adding ${++n} of ${list.length} to your page…`);
      try {
        await putOnPage(f, collectionId);
        setAdded((a) => [...a, f.key]);
      } catch (e) {
        setWorking("");
        setProblem(`${e instanceof Error ? e.message : "That didn't work."} ${n > 1 ? `${n - 1} went on your page. ` : ""}You can still send the files.`);
        setPicked((p) => p.filter((x) => x !== f.key));
        return;
      }
    }
    setWorking("");
    await makeLink();
  }

  async function makeLink() {
    setProblem("");
    setWorking(changing ? "One moment…" : "Making the link…");
    try {
      const r = await filesApi<{ kind: string; delivery?: StoredDelivery }>({ do: "send", id, files: chosen.map((f) => f.id) });
      if (r.kind === "sent" && r.delivery) {
        setSent(r.delivery);
        setStep("send");
        toast.done(changing ? "Their link is up to date." : "The link is ready to send.");
        router.refresh();
      } else setProblem(r.kind === "uploading" ? "Some files are still uploading." : r.kind === "empty" ? "Tick at least one photo or video." : r.kind === "needs_plus" ? "Your plan has ended. Renew it to send files." : "That didn't work. Try again.");
    } catch {
      setProblem("Your network dropped. Try again.");
    }
    setWorking("");
  }
  // Picked in the gallery: there's nothing left to decide, so the link is made as this opens.
  const auto = useRef(false);
  const go = useEffectEvent(() => void makeLink());
  const picking = !!pick && !!draft && chosen.length > 0;
  useEffect(() => {
    if (!picking || auto.current) return;
    auto.current = true;
    go();
  }, [picking]);

  const copy = (what: string, text: string) => void navigator.clipboard?.writeText(text).then(() => (setCopied(what), toast.done("Copied."))).catch(() => toast.fail("Couldn't copy. Press and hold the words to copy them."));
  const close = () => {
    // Nothing left to upload: next time starts from what's on the link.
    if (files.every((f) => f.state === "done")) forget(id);
    const n = files.filter((f) => f.file && f.state === "done").length;
    if (keep && n && !uploading) toast.done(`${n === 1 ? "1 file is" : `${n} files are`} in your gallery, under ${booking.name}.`);
    router.refresh();
    onClose();
  };

  const message = sent?.sentAt ? (changing ? changedMessage : deliveryMessage)({ id: sent.id, name: booking.name, what: booking.what, files: sent.files.filter((f) => f.onLink).map((f) => ({ ...f, url: "" })), sentAt: sent.sentAt }, business.name, fileLink(sent.token)) : "";
  const title = step === "where" || step === "add" ? keep ? `Add photos for ${booking.name}` : changing && !pick ? `Change ${booking.name}'s files` : `Send files to ${booking.name}` : step === "page" ? "Any of these for your page?" : changing ? `Tell ${booking.name}` : `Send it to ${booking.name}`;

  const picker = (
    <input
      type="file"
      multiple
      accept="image/*,video/*"
      className="sr-only"
      onChange={(e) => {
        const input = e.currentTarget;
        if (step === "where" && input.files?.length) setFresh(true);
        if (input.files?.length) setStep("add");
        void choose(input.files).finally(() => (input.value = ""));
      }}
    />
  );

  if (!draft)
    return (
      <Sheet title={title} onClose={onClose}>
        {opened.kind === "loading" ? (
          <p className="text-body flex items-center justify-center gap-2 py-8 text-ink-muted" role="status">
            <Loader2 size={20} className="animate-spin" aria-hidden="true" /> Getting ready…
          </p>
        ) : opened.kind === "needs_plus" ? (
          <PlusGate title="Send finished photos and videos with one link" lines={["Full quality, without filling up WhatsApp", "Kept in your own gallery, not on your phone", "Your client saves them from a page in your colours", "Put your best ones on your page as you go"]} />
        ) : (
          <>
            <p className="text-body">{NO_START[opened.kind] ?? "We couldn't get this ready. Check your network."}</p>
            {opened.kind === "error" && (
              <button type="button" className="btn btn-lg w-full rounded-pill" onClick={() => (setOpened({ kind: "loading" }), setTries((n) => n + 1))}>
                Try again
              </button>
            )}
          </>
        )}
      </Sheet>
    );

  return (
    <Sheet wide title={title} onClose={close}>
      {step === "where" ? (
        <>
          <p className="text-body text-ink-muted">{booking.name} gets one link to save them in full quality.</p>
          <button type="button" onClick={() => setStep("add")} className="flex min-h-16 items-center gap-3 rounded-card border border-line-strong bg-surface-raised p-4 text-left">
            <Images size={24} className="shrink-0 text-brand" aria-hidden="true" />
            <span>
              <b className="block">From my gallery</b>
              <span className="text-caption text-ink-muted">
                {files.length} {files.length === 1 ? "file" : "files"} for {booking.name} {files.length === 1 ? "is" : "are"} already there
              </span>
            </span>
          </button>
          <label className="flex min-h-16 cursor-pointer items-center gap-3 rounded-card border border-line-strong bg-surface-raised p-4 focus-within:outline-2">
            <Smartphone size={24} className="shrink-0 text-brand" aria-hidden="true" />
            <span>
              <b className="block">From this phone</b>
              <span className="text-caption text-ink-muted">They&apos;re kept in your gallery too</span>
            </span>
            {picker}
          </label>
          {iphone && <IphoneQuality />}
          <p className="text-caption text-ink-muted">The link works for 14 days. Your copies stay in your gallery until you delete them.</p>
        </>
      ) : pick && step === "add" ? (
        <>
          {!problem && (
            <p className="text-body flex items-center justify-center gap-2 py-6 text-ink-muted" role="status">
              <Loader2 size={20} className="animate-spin" aria-hidden="true" /> Making the link…
            </p>
          )}
          <p role="alert" className="text-body text-danger empty:hidden">
            {problem}
          </p>
        </>
      ) : step === "add" ? (
        <>
          {changing && !keep && <p className="text-body text-ink-muted">{booking.name} keeps the same link. Tick what should be on it, or add more.</p>}
          {files.length === 0 ? (
            <>
              <p className="text-body text-ink-muted">Add the finished photos and videos. They stay in full quality{keep ? ", and you can send them whenever you like" : `, and ${booking.name} gets one link to save them`}.</p>
              {iphone && <IphoneQuality />}
            </>
          ) : (
            <>
              {adding.length > 0 && (
              <div className="grid gap-2" role="status">
                <div className="flex items-baseline justify-between gap-3">
                  <b>{filesWord(adding)}</b>
                  <span className="text-ink-muted tabular-nums">{uploading ? `${fileSize(gone)} of ${fileSize(total)}` : stuck.length ? `${adding.length - stuck.length} of ${adding.length} uploaded` : `${fileSize(total)}, all uploaded`}</span>
                </div>
                <div className="h-2 overflow-hidden rounded-pill bg-surface-sunken" aria-hidden="true">
                  <div className="h-full origin-left bg-brand transition-transform duration-200" style={{ transform: `scaleX(${total ? Math.min(1, gone / total) : 0})` }} />
                </div>
                {uploading &&
                  (up.offline ? (
                    <p className="text-caption flex items-center gap-1.5 font-semibold">
                      <WifiOff size={16} aria-hidden="true" /> Waiting for your network. It carries on from here by itself.
                    </p>
                  ) : (
                    <p className="text-caption text-ink-muted">{[timeLeft(up), "Keep Tikka open until this is done."].filter(Boolean).join(". ")}</p>
                  ))}
              </div>
              )}
              {!keep && !uploading && files.length > 1 && <p className="text-body text-ink-muted">Tap the ones to send. {chosen.length} of {files.length} ticked.</p>}
              {files.some((f) => f.state === "again") && (
                <p className="text-body rounded-md bg-gold-soft px-4 py-3">
                  <b>Tikka was closed before these finished.</b> Tap Add more and pick the same {files.filter((f) => f.state === "again").length === 1 ? "file again. It carries on from where it stopped." : "files again. They carry on from where they stopped."}
                </p>
              )}
              <ul className="grid grid-cols-3 gap-2 lg:grid-cols-6 lg:gap-3">
                {files.map((f) => (
                  <li key={f.key} className="relative">
                    {f.state === "done" && !keep ? (
                      <button type="button" aria-pressed={ticked(f)} aria-label={f.name} disabled={!!working} onClick={() => setTicks((t) => ({ ...t, [f.key]: !ticked(f) }))} className={`relative block w-full rounded-md ${ticked(f) ? "outline-3 outline-offset-2 outline-brand" : ""}`}>
                        <FileThumb file={f} className="rounded-md" />
                        <Tick on={ticked(f)} />
                      </button>
                    ) : (
                      <FileThumb file={f} className={`rounded-md transition-opacity ${f.state === "done" ? "" : "opacity-40"}`} />
                    )}
                    {f.state === "sending" && f.bytes > 20e6 && <span className="text-caption absolute right-1.5 bottom-1.5 rounded-pill bg-night px-2 font-semibold text-on-night tabular-nums">{Math.floor((f.sent / f.bytes) * 100)}%</span>}
                    {f.state === "failed" && (
                      <button type="button" onClick={() => tryAgain(id, f.key)} disabled={!f.file} className="text-caption absolute inset-x-1 bottom-1 grid min-h-11 place-content-center justify-items-center rounded-md bg-danger-soft px-1 font-semibold text-danger">
                        <span className="flex items-center gap-1">
                          <RotateCw size={14} aria-hidden="true" /> Try again
                        </span>
                      </button>
                    )}
                    {f.state !== "done" && (
                    <button type="button" disabled={!!working} onClick={() => removePicked(id, f.key)} aria-label={`Remove ${f.name}`} className="absolute top-0 right-0 grid size-11 place-items-start justify-items-end p-1.5">
                      <span className="grid size-6 place-items-center rounded-pill bg-night text-on-night">
                        <X size={14} aria-hidden="true" />
                      </span>
                    </button>
                    )}
                  </li>
                ))}
              </ul>
              {[...new Set(files.map((f) => f.problem).filter(Boolean))].map((p) => (
                <p key={p} role="alert" className="text-body text-danger">
                  {p}.
                </p>
              ))}
              {files.some((f) => f.copy) && (
                <details className="text-body rounded-md bg-gold-soft px-4 py-1">
                  <summary className="flex min-h-11 cursor-pointer items-center font-semibold">Is this the full video? Your iPhone may have picked a smaller copy</summary>
                  <p className="pb-3">If you want the original, tap Add more, and before you pick it: tap the three dots, then Options. Under Format, pick Current, then tap the tick.</p>
                </details>
              )}
            </>
          )}
          <p role="alert" className="text-body text-danger empty:hidden">
            {problem}
            {full && (
              <Link href="/app/plus" className="ml-1 inline-flex min-h-11 items-center font-semibold text-brand underline underline-offset-4">
                See bigger plans
              </Link>
            )}
          </p>
          <label className={`btn btn-lg w-full cursor-pointer rounded-pill focus-within:outline-2 ${files.length ? "btn-secondary" : ""}`}>
            <ImagePlus size={20} aria-hidden="true" />
            {files.length ? "Add more" : "Choose photos and videos"}
            {picker}
          </label>
          {files.length > 0 ? (
            keep ? (
              <button type="button" className="btn btn-lg w-full rounded-pill" disabled={uploading} onClick={close}>
                {uploading && <Loader2 size={20} className="animate-spin" aria-hidden="true" />} {uploading ? "Uploading…" : "Done, keep them in my gallery"}
              </button>
            ) : (
              <>
                <p className="text-body rounded-md bg-surface-sunken px-4 py-3">
                  {changing ? `Their link works until ${lastDay(draft.delivery.sentAt!)}.` : "Their link works for 14 days."} Your copies stay in your gallery until you delete them.
                </p>
                <button type="button" className="btn btn-lg w-full rounded-pill" disabled={uploading || !!failed.length || !chosen.length || !!working} onClick={() => (forPage.length ? setStep("page") : void makeLink())}>
                  {(uploading || !!working) && <Loader2 size={20} className="animate-spin" aria-hidden="true" />} {uploading ? "Uploading…" : working || (changing ? "Save the change" : `Send ${chosen.length} to ${booking.name}`)}
                </button>
              </>
            )
          ) : (
            <p className="text-caption text-ink-muted">
              {fileSize(room)} of your {fileSize(limit)} left.
            </p>
          )}
        </>
      ) : step === "page" ? (
        <>
          <p className="text-body text-ink-muted">Tap your best ones. They go on your page for new clients to see.</p>
          <ul className="grid grid-cols-3 gap-2 lg:grid-cols-6 lg:gap-3">
            {forPage.map((f) => {
              const done = added.includes(f.key);
              const on = done || picked.includes(f.key);
              return (
                <li key={f.key}>
                  <button type="button" aria-pressed={on} aria-label={done ? `${f.name}, on your page` : f.name} disabled={done || !!working} onClick={() => toggle(f.key)} className={`relative block w-full rounded-md ${on ? "outline-3 outline-offset-2 outline-brand" : ""}`}>
                    <FileThumb file={f} className="rounded-md" />
                    <Tick on={on} />
                  </button>
                </li>
              );
            })}
          </ul>
          {picked.length > 0 && (
            <>
              {business.collections.length > 0 && (
                <fieldset disabled={!!working}>
                  <legend className="text-label mb-2">Which group?</legend>
                  <div className="flex flex-wrap gap-2">
                    {business.collections.map((c) => (
                      <Chip key={c.id} on={collection === c.id} onClick={() => setCollection(c.id)}>
                        {c.name}
                      </Chip>
                    ))}
                    <Chip on={collection === ""} onClick={() => setCollection("")}>
                      No group
                    </Chip>
                  </div>
                </fieldset>
              )}
              <p className="text-caption text-ink-muted">Only add ones {booking.name} is happy for you to show.</p>
            </>
          )}
          <p role="alert" className="text-body text-danger empty:hidden">
            {problem}
          </p>
          {(() => {
            const n = picked.filter((k) => !added.includes(k)).length;
            return (
              <button type="button" disabled={!!working} className={`btn btn-lg w-full rounded-pill ${n || working ? "" : "btn-secondary"}`} onClick={() => void (n ? addToPage() : makeLink())}>
                {!!working && <Loader2 size={20} className="animate-spin" aria-hidden="true" />} {working || (n ? `Add ${n} to my page` : added.length ? "Carry on" : "Skip for now")}
              </button>
            );
          })()}
          <button type="button" className="btn btn-ghost min-h-11 w-full" disabled={!!working} onClick={() => setStep("add")}>
            Back
          </button>
        </>
      ) : (
        <>
          {added.length > 0 && (
            <p role="status" className="text-body rounded-md bg-success-soft px-4 py-3">
              {added.length} added to your page.
            </p>
          )}
          {changing && (
            <p role="status" className="text-body rounded-md bg-success-soft px-4 py-3">
              The link is up to date: {filesWord(sent?.files.filter((f) => f.onLink) ?? [])}. It&apos;s the same link, so telling {booking.name} is up to you.
            </p>
          )}
          <p className="text-body rounded-md bg-surface-sunken px-4 py-3 [overflow-wrap:anywhere]">{message}</p>
          {booking.phone ? (
            <a className="btn btn-lg w-full rounded-pill" href={whatsappLink(booking.phone, message)} target="_blank" rel="noopener noreferrer" onClick={() => (toast.done("WhatsApp is opening. Tap send there."), setTimeout(close, 0))}>
              <ActionIcon kind="whatsapp" /> Send on WhatsApp
            </a>
          ) : (
            <button type="button" className="btn btn-lg w-full rounded-pill" onClick={() => copy("message", message)}>
              {copied === "message" ? "Copied" : "Copy the message"}
            </button>
          )}
          {!booking.online && !changing && (
            <div className="flex items-center justify-between gap-3 rounded-md border border-line px-4 py-3">
              <p className="text-body">
                <b>Next time, send your booking link.</b> They pick the time and pay the deposit themselves.
              </p>
              <button type="button" className="btn btn-secondary min-h-11 shrink-0 rounded-pill px-4 text-sm" onClick={() => copy("page", `https://usetikka.com/${business.slug}`)}>
                {copied === "page" ? "Copied" : "Copy link"}
              </button>
            </div>
          )}
        </>
      )}
    </Sheet>
  );
}

/** The tick on a photo that can be picked. */
export function Tick({ on }: { on: boolean }) {
  return <span className={`absolute top-1.5 right-1.5 grid size-7 place-items-center rounded-pill border-2 ${on ? "border-brand bg-brand text-on-brand" : "border-on-night bg-night/40"}`}>{on && <Check size={16} strokeWidth={3} aria-hidden="true" />}</span>;
}

/** iPhones hand websites a smaller copy of videos unless the owner says otherwise in the photo window. */
function IphoneQuality() {
  return (
    <section className="grid gap-3 rounded-card bg-gold-soft p-4" aria-label="Keep the full quality on an iPhone">
      <p className="text-body">
        <b>On an iPhone, do this first</b> so your videos stay in full quality. When your photos open:
      </p>
      <ol className="grid grid-cols-2 gap-x-2 gap-y-3 text-center lg:grid-cols-4">
        {[
          ["1", <span key="d" className="grid size-10 place-items-center rounded-pill bg-surface-sunken text-[15px] leading-none font-bold tracking-widest">•••</span>, "Tap the three dots, bottom left"],
          ["2", <b key="o">Options</b>, "Tap Options, last on the list"],
          ["3", <b key="c" className="inline-flex items-center gap-2">Current <Check size={18} aria-hidden="true" /></b>, "Under Format, pick Current"],
          ["4", <span key="t" className="grid size-10 place-items-center rounded-pill bg-brand text-on-brand"><Check size={20} strokeWidth={3} aria-hidden="true" /></span>, "Tap the tick, top right"],
        ].map(([n, pic, words]) => (
          <li key={String(n)} className="grid content-start gap-1.5">
            <span className="grid h-14 place-items-center rounded-md border border-line bg-surface-raised text-ink" aria-hidden="true">
              {pic}
            </span>
            <span className="text-caption">
              <b>{n}.</b> {words}
            </span>
          </li>
        ))}
      </ol>
    </section>
  );
}
