"use client";

// The customer's download page: the business's name and colours, their photos and videos, one button
// to save them all, and the last day in plain sight. Phones scroll one column; from lg the cover and
// the download button stay on the left while the gallery scrolls on the right. Tikka shows only as "Made with Tikka".

import { Check, ChevronLeft, ChevronRight, Clock, Download, Loader2, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { bizSerif } from "@/components/business/fonts";
import { daysLeft, deliveryState, fileSize, filesCalled, filesWord, lastDay, leftWords, totalBytes } from "@/lib/client-files";
import type { ClientPage } from "@/lib/client-files-data";
import { batches, download, fetchFile, savedPing, savesToPhotos } from "@/lib/save-files";
import { FileThumb } from "./FileThumb";
import { ProgressRing, SaveBar } from "./SaveBar";

export interface FilesFrom {
  name: string;
  slug: string;
  color: string;
  onColor: string;
  /** Shows "Made with Tikka". */
  made: boolean;
}
type PageFile = ClientPage["files"][number] & { thumb?: string };
/** `now` and `part`: the file coming in, and how much of it is here (the photo they tapped shows it). */
type Job = { kind: "idle" } | { kind: "getting"; done: number; of: number; share: number; now: PageFile; part: number } | { kind: "ready"; files: File[]; ids: string[]; later: PageFile[] } | { kind: "sending"; done: number; of: number; now: PageFile };

export function ClientFilesPage({ token, page: d, from, now: at }: { token: string; page: ClientPage; from: FilesFrom; now: string }) {
  const now = new Date(at);
  const router = useRouter();
  const [saved, setSaved] = useState<string[]>([]);
  const [job, setJob] = useState<Job>({ kind: "idle" });
  const [note, setNote] = useState("");
  const [failed, setFailed] = useState(false);
  const [open, setOpen] = useState<number | null>(null);
  // Android and computers download by themselves and don't say how far: the photo shows it started.
  const [started, setStarted] = useState<string[]>([]);
  // Saving one photo from the gallery happens far from the big button, so a bar at the bottom of the
  // screen says what's going on whenever the button is out of sight or wasn't what they tapped.
  const [fromPhoto, setFromPhoto] = useState(false);
  const [bigSeen, setBigSeen] = useState(true);
  const big = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!big.current) return;
    const o = new IntersectionObserver(([e]) => setBigSeen(e.isIntersecting));
    o.observe(big.current);
    return () => o.disconnect();
  }, []);
  useEffect(() => {
    if (!note || failed) return;
    const t = setTimeout(() => setNote(""), 9000);
    return () => clearTimeout(t);
  }, [note, failed]);
  const stop = useRef<AbortController | null>(null);
  useEffect(() => () => stop.current?.abort(), []);
  // The business can change the files on this link: coming back to the page shows the latest.
  const idle = job.kind === "idle";
  useEffect(() => {
    const back = () => {
      if (document.visibilityState === "visible" && idle) router.refresh();
    };
    document.addEventListener("visibilitychange", back);
    return () => document.removeEventListener("visibilitychange", back);
  }, [idle, router]);
  const files: PageFile[] = d.files.map((f) => ({ ...f, thumb: f.preview ? `/api/f/${token}/${f.id}` : undefined }));
  const state = d.live ? deliveryState({ sentAt: d.sentAt }, now) : "gone";
  const style = { "--biz": from.color, "--on-biz": from.onColor } as React.CSSProperties;
  const cover = files.find((f) => f.kind === "photo" && f.thumb);
  // Phones keep the owner's order. On a computer the cover sits right beside the gallery, so its own
  // photo goes last there.
  const wide = cover && files.length > 1 ? [...files.filter((f) => f !== cover), cover] : files;
  const tile = (f: PageFile, i: number) => {
    const n = wide.indexOf(f);
    return `${i % 5 === 0 ? "col-span-2" : ""} ${n === 0 ? "lg:col-span-2 xl:row-span-2" : n % 5 === 0 ? "lg:col-span-2 xl:col-span-1" : "lg:col-span-1"} ${f === cover ? "lg:order-last" : ""}`;
  };
  const left = files.filter((f) => !saved.includes(f.id));
  const all = files.length > 0 && !left.length;
  const mark = (ids: string[]) => setSaved((s) => [...new Set([...s, ...ids])]);

  /** iPhones: fetch the next lot, then one more tap opens "Save to Photos" (it has to be a tap). */
  async function getReady(list: PageFile[]) {
    const { now: lot, later, big } = batches(list);
    for (const f of big) {
      download(token, f.id);
      mark([f.id]);
    }
    if (big.length) setNote(`${big.length === 1 ? "The big video goes" : "The big videos go"} to your Files app, under Downloads.`);
    if (!lot.length) return setJob({ kind: "idle" });
    const c = new AbortController();
    stop.current = c;
    const size = totalBytes(lot);
    let before = 0;
    const out: File[] = [];
    setJob({ kind: "getting", done: 0, of: lot.length, share: 0, now: lot[0], part: 0 });
    try {
      for (const f of lot) {
        out.push(await fetchFile(token, f, (b) => setJob({ kind: "getting", done: out.length, of: lot.length, share: (before + b) / size, now: f, part: b / f.bytes }), c.signal));
        before += f.bytes;
      }
      const ready = { kind: "ready" as const, files: out, ids: lot.map((f) => f.id), later };
      setJob(ready);
      // Quick enough that the phone still counts their tap: open "Save to Photos" without asking for another.
      if (navigator.userActivation?.isActive) void toPhotos(ready);
    } catch (e) {
      if (c.signal.aborted) return;
      setJob({ kind: "idle" });
      const changed = (e as Error).name === "NotFoundError";
      if (changed) router.refresh();
      setFailed(true);
      setNote(changed ? `${from.name} just changed these files. Tap Download again.` : "That didn't finish. Check your network and tap Download again.");
    }
  }
  async function toPhotos(j: Extract<Job, { kind: "ready" }>) {
    try {
      await navigator.share({ files: j.files });
    } catch (e) {
      // Closed it, or the phone wants a fresh tap: the button stays.
      if (["AbortError", "NotAllowedError", "InvalidStateError"].includes((e as Error).name)) return;
      // Won't share these: the ordinary download instead.
      j.ids.forEach((id, i) => setTimeout(() => download(token, id), i * 800));
      setNote("They're in your Files app, under Downloads.");
    }
    savedPing(token, j.ids);
    mark(j.ids);
    setNote((n) => n || `${j.ids.length === 1 ? "Done. It's" : `Done. All ${j.ids.length} are`} on your phone.`);
    if (j.later.length) void getReady(j.later);
    else setJob({ kind: "idle" });
  }

  function save(list: PageFile[], photo = false) {
    if (job.kind === "getting" || job.kind === "sending") return;
    setNote("");
    setFailed(false);
    setFromPhoto(photo);
    if (savesToPhotos()) return void getReady(list);
    void (async () => {
      // One after another, so the phone keeps up.
      for (const [i, f] of list.entries()) {
        if (list.length > 1) setJob({ kind: "sending", done: i, of: list.length, now: f });
        download(token, f.id);
        setStarted((s) => [...s, f.id]);
        setTimeout(() => {
          setStarted((s) => s.filter((x) => x !== f.id));
          mark([f.id]);
        }, 1600);
        if (i < list.length - 1) await new Promise((r) => setTimeout(r, 1200));
      }
      setJob({ kind: "idle" });
      setNote(list.length > 1 ? "Your browser is saving them now. If it asks to download more than one file, tap Allow." : `Your ${list[0].kind} is downloading. Find it in your Downloads.`);
    })();
  }
  const cancel = () => {
    stop.current?.abort();
    setJob({ kind: "idle" });
  };
  const busy = job.kind === "getting" || job.kind === "sending";
  /** Where one file is, for its own button: how much is in, ready to put in Photos, just started, saved. */
  const at1 = (f: PageFile): FileState =>
    job.kind === "getting" && job.now.id === f.id
      ? { kind: "getting", part: job.part }
      : job.kind === "ready" && job.ids.length === 1 && job.ids[0] === f.id
        ? { kind: "ready" }
        : started.includes(f.id)
          ? { kind: "started" }
          : { kind: saved.includes(f.id) ? "saved" : "none" };
  const press = (f: PageFile) => (job.kind === "ready" && job.ids.length === 1 && job.ids[0] === f.id ? void toPhotos(job) : save([f], true));
  const bar = fromPhoto || !bigSeen;
  const main = {
    idle: all ? "Download again" : files.length === 1 ? "Download" : left.length < files.length ? `Download the other ${left.length}` : `Download all ${files.length}`,
    getting: job.kind === "getting" ? `Downloading${job.of > 1 ? ` ${Math.min(job.done + 1, job.of)} of ${job.of}` : ""}… ${Math.floor(job.share * 100)}%` : "",
    ready: job.kind === "ready" ? `Save ${job.files.length === 1 ? "it" : `${job.files.length}`} to your phone` : "",
    sending: job.kind === "sending" ? `Downloading ${job.done + 1} of ${job.of}…` : "",
  }[job.kind];

  if (state === "gone")
    return (
      <Shell style={style}>
        <div className={`${SIDE} hidden lg:grid lg:place-content-center lg:p-12`} style={{ background: "var(--biz)", color: "var(--on-biz)" }}>
          <p className="biz-serif text-center text-[56px] leading-none">{from.name}</p>
        </div>
        <div className="lg:mx-auto lg:grid lg:w-full lg:max-w-2xl lg:content-center lg:px-10">
        <section className="grid gap-4 px-5 pt-16 text-center lg:pt-0 lg:text-left">
          <h1 className="biz-serif text-[36px] leading-[1.05] lg:text-[60px]">This link has ended</h1>
          <p className="text-body-lg text-ink-muted">
            {from.name} sent you files here, and they have now been deleted. If you didn&apos;t save them, message {from.name} and ask them to send them again.
          </p>
        </section>
        <After from={from} pass={d.pass} />
        </div>
      </Shell>
    );

  return (
    <Shell style={style}>
      <div className={`${SIDE} lg:flex lg:flex-col`}>
      <header className="relative grid min-h-[58svh] content-end overflow-hidden lg:min-h-0 lg:flex-1" style={{ background: "var(--biz)" }}>
        {cover && (
          // eslint-disable-next-line @next/next/no-img-element -- preview files
          <img src={cover.thumb} alt="" className="absolute inset-0 size-full object-cover" onError={(e) => (e.currentTarget.style.display = "none")} />
        )}
        <span className="absolute inset-0" style={{ background: "linear-gradient(to top, rgb(0 0 0 / 0.82), rgb(0 0 0 / 0.25) 55%, rgb(0 0 0 / 0.3))" }} aria-hidden="true" />
        <p className="biz-serif absolute top-5 left-5 text-[20px] lg:top-8 lg:left-8 lg:text-[26px]" style={{ color: "white" }}>
          {from.name}
        </p>
        <div className="relative grid gap-2 px-5 pb-6 lg:gap-3 lg:px-8 lg:pb-8" style={{ color: "white" }}>
          <h1 className="biz-serif text-[42px] leading-none lg:text-[clamp(44px,4.4vw,72px)]">
            {d.name}, your {filesCalled(d.files)} {d.files.length === 1 ? "is" : "are"} ready
          </h1>
          <p className="text-body">
            {d.what} · {filesWord(d.files)} · {fileSize(totalBytes(d.files))}
          </p>
        </div>
      </header>

      <section className="grid gap-3 px-5 pt-5 lg:px-8 lg:py-6">
        <button ref={big} type="button" className="biz-btn rounded-pill! min-h-14 w-full tabular-nums disabled:opacity-60" style={{ background: "var(--biz)", color: "var(--on-biz)" }} disabled={busy} onClick={() => (job.kind === "ready" ? void toPhotos(job) : save(all ? files : left))}>
          {all && job.kind === "idle" ? <Check aria-hidden="true" /> : <Download aria-hidden="true" />}
          {main}
        </button>
        <p role="status" className="text-body empty:hidden">
          {bar ? "" : job.kind === "getting" ? "Keep this page open. If your network drops, it carries on by itself." : job.kind === "ready" ? `They're ready. Tap the button, then choose Save ${job.files.length === 1 ? (job.files[0].type.startsWith("video/") ? "Video" : "Image") : `${job.files.length} Items`}.` : note}
        </p>
        <p className={`text-body flex items-start gap-2 rounded-md px-4 py-3 ${state === "ending" ? "bg-gold-soft" : "bg-surface-sunken"}`}>
          <Clock size={18} className="mt-0.5 shrink-0" aria-hidden="true" />
          <span>
            <b>{leftWords(daysLeft(d.sentAt, now))}.</b> Save {files.length === 1 ? "it" : "them"} now. This link only works until {lastDay(d.sentAt)}, then the files are deleted.
          </span>
        </p>
      </section>
      </div>

      <div>
      <ul className="grid grid-cols-2 gap-1.5 px-1.5 pt-6 lg:gap-2 lg:p-2 xl:grid-cols-3">
        {files.map((f, i) => (
          <li key={f.id} className={`relative ${tile(f, i)}`}>
            <button type="button" className="block w-full" onClick={() => setOpen(i)} aria-label={`Open ${f.name}`}>
              <FileThumb file={f} />
            </button>
            <TileSave f={f} at={at1(f)} busy={busy} onPress={() => press(f)} />
          </li>
        ))}
      </ul>

      <After from={from} pass={d.pass} />
      </div>
      {open !== null && files[open] && <Viewer token={token} business={from.name} busy={busy} note={note} state={at1} files={files} at={open} onMove={setOpen} onSave={press} onClose={() => setOpen(null)} />}
      {bar && open === null && (
        <SaveBar
          view={
            job.kind === "getting"
              ? { kind: "getting", thumb: job.now.thumb, title: job.of === 1 ? `Downloading this ${job.now.kind}` : `Downloading ${Math.min(job.done + 1, job.of)} of ${job.of}`, share: job.share }
              : job.kind === "sending"
                ? { kind: "getting", thumb: job.now.thumb, title: `Downloading ${job.done + 1} of ${job.of}`, share: null }
                : job.kind === "ready"
                  ? { kind: "ready", thumb: files.find((f) => f.id === job.ids[0])?.thumb, title: job.files.length === 1 ? `${job.files[0].type.startsWith("video/") ? "Video" : "Photo"} ready` : `${job.files.length} are ready`, how: `Choose Save ${job.files.length === 1 ? (job.files[0].type.startsWith("video/") ? "Video" : "Image") : `${job.files.length} Items`}` }
                  : note
                    ? { kind: "note", text: note, failed }
                    : null
          }
          onSave={() => job.kind === "ready" && void toPhotos(job)}
          onStop={job.kind === "getting" ? cancel : job.kind === "ready" ? () => setJob({ kind: "idle" }) : note ? () => setNote("") : undefined}
        />
      )}
    </Shell>
  );
}

type FileState = { kind: "none" | "saved" | "started" | "ready" } | { kind: "getting"; part: number };

/** The button on each photo: it shows the download on the photo itself, where they tapped. */
function TileSave({ f, at, busy, onPress }: { f: PageFile; at: FileState; busy: boolean; onPress: () => void }) {
  const on = at.kind === "getting" || at.kind === "started";
  if (on)
    return (
      <span className="absolute inset-0 grid place-items-center" style={{ background: "rgb(0 0 0 / 0.5)", color: "white" }}>
        <span className="grid justify-items-center gap-2">
          {at.kind === "getting" ? <ProgressRing share={at.part} /> : <Loader2 size={40} className="animate-spin motion-reduce:animate-none" aria-hidden="true" />}
          <span className="text-label">Downloading</span>
        </span>
      </span>
    );
  if (at.kind === "ready")
    return (
      <button type="button" onClick={onPress} className="absolute inset-0 grid place-items-center" style={{ background: "rgb(0 0 0 / 0.4)" }}>
        <span className="inline-flex min-h-12 items-center gap-2 rounded-pill bg-surface-raised px-4 font-semibold text-ink shadow-raised">
          <Download size={18} aria-hidden="true" /> Save to phone
        </span>
      </button>
    );
  const saved = at.kind === "saved";
  return (
    <button type="button" disabled={busy} onClick={onPress} aria-label={saved ? `${f.name} downloaded. Download again` : `Download ${f.name}`} className="absolute right-1 bottom-1 grid size-12 place-items-center transition-opacity disabled:opacity-40">
      <span className={`grid size-9 place-items-center rounded-pill shadow-raised ${saved ? "bg-success text-on-success" : "bg-surface-raised text-ink"}`}>{saved ? <Check size={18} aria-hidden="true" /> : <Download size={18} aria-hidden="true" />}</span>
    </button>
  );
}

/** The left side on a computer: it fills the height and stays put while the rest scrolls. */
const SIDE = "lg:sticky lg:top-0 lg:h-dvh lg:self-start";

function Shell({ style, children }: { style: React.CSSProperties; children: React.ReactNode }) {
  return (
    <main data-theme="light" className={`${bizSerif.variable} min-h-dvh bg-surface-raised text-ink`} style={style}>
      <div className="mx-auto max-w-lg pb-12 lg:grid lg:min-h-dvh lg:max-w-none lg:grid-cols-[minmax(400px,5fr)_7fr] lg:pb-0">{children}</div>
    </main>
  );
}

/** What to do next with the business, while they're happiest with the work. */
function After({ from, pass }: { from: FilesFrom; pass?: string }) {
  const link = "biz-btn rounded-pill! min-h-12 w-full border border-line-strong";
  return (
    <section className="grid gap-3 px-5 pt-10 lg:grid-cols-2 lg:pb-10">
      <h2 className="biz-serif text-[28px] leading-tight lg:col-span-2 lg:text-[36px]">Loved working with {from.name}?</h2>
      {pass && (
        <a href={`/bk/${pass}`} className={link}>
          Leave a review
        </a>
      )}
      <a href={`/${from.slug}`} className={`${link} ${pass ? "" : "lg:col-span-2"}`}>
        Book again
      </a>
      {from.made && <p className="text-caption pt-6 text-center text-ink-muted lg:col-span-2">Made with Tikka</p>}
    </section>
  );
}

function Viewer({ token, business, busy, note, state, files, at, onMove, onSave, onClose }: { token: string; business: string; busy: boolean; note: string; state: (f: PageFile) => FileState; files: PageFile[]; at: number; onMove: (n: number) => void; onSave: (f: PageFile) => void; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (el && !el.open) el.showModal();
    return () => el?.close();
  }, []);
  const f = files[at];
  const st = state(f);
  const [cant, setCant] = useState<string[]>([]);
  const touch = useRef<number | null>(null);
  const heic = /hei[cf]/.test(f.mime);
  const round = "grid size-12 place-items-center rounded-pill bg-surface-sunken disabled:opacity-30";
  return (
    <dialog
      ref={ref}
      aria-label={f.name}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onKeyDown={(e) => {
        if (e.key === "ArrowRight" && at < files.length - 1) onMove(at + 1);
        if (e.key === "ArrowLeft" && at > 0) onMove(at - 1);
      }}
      className="m-0 h-dvh max-h-none w-screen max-w-none bg-surface-raised p-0 text-ink"
    >
      <div className="grid h-full grid-rows-[auto_minmax(0,1fr)_auto]">
        <div className="flex items-center justify-between p-3">
          <span className="px-2">
            {at + 1} of {files.length}
          </span>
          <button type="button" className={round} onClick={onClose} aria-label="Close">
            <X aria-hidden="true" />
          </button>
        </div>
        <div
          className="relative grid min-h-0 place-items-center"
          onTouchStart={(e) => (touch.current = e.touches.length === 1 ? e.touches[0].clientX : null)}
          onTouchEnd={(e) => {
            const by = touch.current === null || f.kind === "video" ? 0 : e.changedTouches[0].clientX - touch.current;
            touch.current = null;
            if (by < -60 && at < files.length - 1) onMove(at + 1);
            if (by > 60 && at > 0) onMove(at - 1);
          }}
        >
          {cant.includes(f.id) ? (
            <p className="text-body max-w-xs p-6 text-center">{f.kind === "video" ? "This video can't play on this page. Download it to watch it." : "This photo can't show on this page. Download it to see it."}</p>
          ) : f.kind === "video" ? (
            <video key={f.id} src={`/api/f/${token}/${f.id}?how=open`} poster={f.thumb} controls playsInline preload="metadata" className="absolute inset-0 size-full object-contain" onError={() => setCant((c) => [...c, f.id])} />
          ) : (
            // eslint-disable-next-line @next/next/no-img-element -- private files, straight from storage
            <img key={f.id} src={f.thumb ?? `/api/f/${token}/${f.id}?how=open`} alt="" className="absolute inset-0 size-full object-contain" onError={() => setCant((c) => [...c, f.id])} />
          )}
        </div>
        <div>
        <p role="status" className="text-caption px-5 text-center text-ink-muted">
          {note ? note : heic ? `This photo is in Apple's own format. If it won't open on your phone after you save it, ask ${business} for a JPEG.` : f.kind === "photo" && f.thumb ? `A quick look. Download gives you the full ${fileSize(f.bytes)} original.` : ""}
        </p>
        <div className="flex items-center justify-between gap-3 p-3 pb-[calc(12px+env(safe-area-inset-bottom))]">
          <button type="button" className={round} disabled={at === 0} onClick={() => onMove(at - 1)} aria-label="Previous">
            <ChevronLeft aria-hidden="true" />
          </button>
          <button type="button" disabled={busy || st.kind === "started"} className={`inline-flex min-h-12 items-center gap-2 rounded-pill px-6 font-semibold tabular-nums ${busy && st.kind !== "getting" ? "opacity-50" : ""}`} style={{ background: "var(--biz)", color: "var(--on-biz)" }} onClick={() => onSave(f)}>
            {st.kind === "getting" || st.kind === "started" ? <Loader2 size={18} className="animate-spin motion-reduce:animate-none" aria-hidden="true" /> : st.kind === "saved" ? <Check size={18} aria-hidden="true" /> : <Download size={18} aria-hidden="true" />}
            {st.kind === "getting" ? `Downloading ${Math.floor(st.part * 100)}%` : st.kind === "started" ? "Downloading…" : st.kind === "ready" ? "Save to phone" : st.kind === "saved" ? "Download again" : "Download"}
          </button>
          <button type="button" className={round} disabled={at === files.length - 1} onClick={() => onMove(at + 1)} aria-label="Next">
            <ChevronRight aria-hidden="true" />
          </button>
        </div>
        </div>
      </div>
    </dialog>
  );
}
