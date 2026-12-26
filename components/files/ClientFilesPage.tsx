"use client";

// The customer's download page: the business's name and colours, their photos and videos, one button
// to save them all, and the last day in plain sight. Phones scroll one column; from lg the cover and
// the download button stay on the left while the gallery scrolls on the right. Tikka shows only as "Made with Tikka".

import { Check, ChevronLeft, ChevronRight, Clock, Download, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { bizSerif } from "@/components/business/fonts";
import { daysLeft, deliveryState, fileSize, filesCalled, filesWord, lastDay, leftWords, totalBytes } from "@/lib/client-files";
import type { ClientPage } from "@/lib/client-files-data";
import { batches, download, fetchFile, savedPing, savesToPhotos } from "@/lib/save-files";
import { FileThumb } from "./FileThumb";

export interface FilesFrom {
  name: string;
  slug: string;
  color: string;
  onColor: string;
  /** Shows "Made with Tikka". */
  made: boolean;
}
type PageFile = ClientPage["files"][number] & { thumb?: string };
type Job = { kind: "idle" } | { kind: "getting"; done: number; of: number; share: number } | { kind: "ready"; files: File[]; ids: string[]; later: PageFile[] } | { kind: "sending"; done: number; of: number };

export function ClientFilesPage({ token, page: d, from, now: at }: { token: string; page: ClientPage; from: FilesFrom; now: string }) {
  const now = new Date(at);
  const router = useRouter();
  const [saved, setSaved] = useState<string[]>([]);
  const [job, setJob] = useState<Job>({ kind: "idle" });
  const [note, setNote] = useState("");
  const [open, setOpen] = useState<number | null>(null);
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
    setJob({ kind: "getting", done: 0, of: lot.length, share: 0 });
    try {
      for (const f of lot) {
        out.push(await fetchFile(token, f, (b) => setJob({ kind: "getting", done: out.length, of: lot.length, share: (before + b) / size }), c.signal));
        before += f.bytes;
      }
      setJob({ kind: "ready", files: out, ids: lot.map((f) => f.id), later });
    } catch (e) {
      if (c.signal.aborted) return;
      setJob({ kind: "idle" });
      const changed = (e as Error).name === "NotFoundError";
      if (changed) router.refresh();
      setNote(changed ? `${from.name} just changed these files. Tap Download again.` : "That didn't finish. Check your network and tap Download again.");
    }
  }
  async function toPhotos(j: Extract<Job, { kind: "ready" }>) {
    try {
      await navigator.share({ files: j.files });
    } catch (e) {
      if ((e as Error).name === "AbortError") return; // Closed it: the button stays.
      // Won't share these: the ordinary download instead.
      j.ids.forEach((id, i) => setTimeout(() => download(token, id), i * 800));
      setNote("They're in your Files app, under Downloads.");
    }
    savedPing(token, j.ids);
    mark(j.ids);
    if (j.later.length) void getReady(j.later);
    else setJob({ kind: "idle" });
  }

  function save(list: PageFile[]) {
    if (job.kind === "getting" || job.kind === "sending") return;
    setNote("");
    if (savesToPhotos()) return void getReady(list);
    void (async () => {
      // One after another, so the phone keeps up.
      for (const [i, f] of list.entries()) {
        if (list.length > 1) setJob({ kind: "sending", done: i, of: list.length });
        download(token, f.id);
        mark([f.id]);
        if (i < list.length - 1) await new Promise((r) => setTimeout(r, 1200));
      }
      setJob({ kind: "idle" });
      if (list.length > 1) setNote("Your browser is saving them now. If it asks to download more than one file, tap Allow.");
    })();
  }
  const main = {
    idle: all ? "Download again" : files.length === 1 ? "Download" : left.length < files.length ? `Download the other ${left.length}` : `Download all ${files.length}`,
    getting: job.kind === "getting" ? `Getting ${Math.min(job.done + 1, job.of)} of ${job.of}… ${Math.floor(job.share * 100)}%` : "",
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
        <button type="button" className="biz-btn min-h-14 w-full tabular-nums disabled:opacity-60" style={{ background: "var(--biz)", color: "var(--on-biz)" }} disabled={job.kind === "getting" || job.kind === "sending"} onClick={() => (job.kind === "ready" ? void toPhotos(job) : save(all ? files : left))}>
          {all && job.kind === "idle" ? <Check aria-hidden="true" /> : <Download aria-hidden="true" />}
          {main}
        </button>
        <p role="status" className="text-body empty:hidden">
          {job.kind === "getting" ? "Keep this page open. If your network drops, it carries on by itself." : job.kind === "ready" ? `They're ready. Tap the button, then choose Save ${job.files.length === 1 ? (job.files[0].type.startsWith("video/") ? "Video" : "Image") : `${job.files.length} Items`}.` : note}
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
            <button type="button" disabled={job.kind === "getting" || job.kind === "sending"} onClick={() => save([f])} aria-label={saved.includes(f.id) ? `${f.name} downloaded. Download again` : `Download ${f.name}`} className="absolute right-1 bottom-1 grid size-12 place-items-center">
              <span className="grid size-9 place-items-center rounded-pill bg-surface-raised text-ink shadow-raised">{saved.includes(f.id) ? <Check size={18} aria-hidden="true" /> : <Download size={18} aria-hidden="true" />}</span>
            </button>
          </li>
        ))}
      </ul>

      <After from={from} pass={d.pass} />
      </div>
      {open !== null && files[open] && <Viewer token={token} business={from.name} busy={job.kind === "getting" || job.kind === "sending"} files={files} at={open} onMove={setOpen} onSave={(f) => (setOpen(null), save([f]))} onClose={() => setOpen(null)} />}
    </Shell>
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
  const link = "biz-btn min-h-12 w-full border border-line-strong";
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

function Viewer({ token, business, busy, files, at, onMove, onSave, onClose }: { token: string; business: string; busy: boolean; files: PageFile[]; at: number; onMove: (n: number) => void; onSave: (f: PageFile) => void; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (el && !el.open) el.showModal();
    return () => el?.close();
  }, []);
  const f = files[at];
  const [cant, setCant] = useState<string[]>([]);
  const touch = useRef<number | null>(null);
  const heic = /hei[cf]/.test(f.mime);
  const round = "grid size-12 place-items-center rounded-pill bg-white/15 disabled:opacity-30";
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
      className="m-0 h-dvh max-h-none w-screen max-w-none bg-black p-0 text-white"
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
        <p className="text-caption px-5 text-center opacity-80">
          {heic ? `This photo is in Apple's own format. If it won't open on your phone after you save it, ask ${business} for a JPEG.` : f.kind === "photo" && f.thumb ? `A quick look. Download gives you the full ${fileSize(f.bytes)} original.` : ""}
        </p>
        <div className="flex items-center justify-between gap-3 p-3 pb-[calc(12px+env(safe-area-inset-bottom))]">
          <button type="button" className={round} disabled={at === 0} onClick={() => onMove(at - 1)} aria-label="Previous">
            <ChevronLeft aria-hidden="true" />
          </button>
          <button type="button" disabled={busy} className="inline-flex min-h-12 items-center gap-2 rounded-pill bg-white px-6 font-semibold text-black disabled:opacity-50" onClick={() => onSave(f)}>
            <Download size={18} aria-hidden="true" /> Download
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
