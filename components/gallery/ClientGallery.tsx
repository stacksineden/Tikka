"use client";

// One client's photos and videos, used like the photos on a phone: tap one to see it big and do something
// with it, or Select to do it to several. One button at the bottom sends them. A client with more than one
// visit switches between them at the top: one link belongs to one visit.

import { CircleUserRound, Download, Globe, ImagePlus, Loader2, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { FileThumb } from "@/components/files/FileThumb";
import { type FilesBusiness, SendFiles, Tick } from "@/components/files/SendFiles";
import { ActionIcon } from "@/components/tikka/ActionIcon";
import { Chip, Sheet } from "@/components/today/Sheet";
import { filesWord } from "@/lib/client-files";
import type { GalleryFolder, StoredFile } from "@/lib/client-files-data";
import { dropFiles, filesApi } from "@/lib/file-upload";
import { folderState, sendPlan } from "@/lib/gallery";
import { batches, download, fetchFile, MINE, savesToPhotos } from "@/lib/save-files";
import { putOnPage } from "@/lib/to-page";
import { toast } from "@/lib/toast";
import { PhotoViewer } from "./PhotoViewer";

export function ClientGallery({ name, folders, when, now, business, ended, photo, thumb = (id) => `/api/files?id=${id}` }: { name: string; folders: GalleryFolder[]; /** Each visit's day in words, by folder. */ when: Record<string, string>; now: string; business: FilesBusiness; /** The plan has ended: look, save and delete only. */ ended: boolean; /** The one used as their picture. */ photo?: string; thumb?: (id: string) => string }) {
  const router = useRouter();
  const [at, setAt] = useState(folders[0].id);
  const folder = folders.find((f) => f.id === at) ?? folders[0];
  /** Deleted just now: gone from the screen at once, before the page has caught up. */
  const [gone, setGone] = useState<string[]>([]);
  const files = (folder.files ?? []).filter((f) => f.done && !gone.includes(f.id));
  const [picked, setPicked] = useState<string[]>([]);
  const [selecting, setSelecting] = useState(false);
  /** The one open at full size: what's tapped there is about that one only. */
  const [big, setBig] = useState<string | null>(null);
  const viewing = !!big && files.some((f) => f.id === big);
  const chosen = files.filter((f) => (viewing ? f.id === big : picked.includes(f.id)));
  const photos = chosen.filter((f) => f.kind === "photo" && f.preview);
  const [sheet, setSheet] = useState<"send" | "add" | "page" | "delete" | null>(null);
  const [sending, setSending] = useState<string[]>([]);
  const [group, setGroup] = useState("");
  /** Something is on its way: the buttons wait. The message at the top says what (a sheet's own button does while it's open). */
  const [working, setWorking] = useState("");
  const say = (text: string) => (setWorking(text), toast.working(text));
  /** iPhones: fetched, and one more tap opens "Save to Photos". */
  const [ready, setReady] = useState<{ files: File[]; later: StoredFile[] } | null>(null);
  const toggle = (id: string) => setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]));
  const n = chosen.length;
  /** Back to just looking. */
  const rest = () => (setPicked([]), setSelecting(false), setBig(null));

  async function toPage() {
    let done = 0;
    try {
      for (const f of photos) {
        say(photos.length > 1 ? `Adding ${done + 1} of ${photos.length} to your page…` : "Adding to your page…");
        await putOnPage({ name: f.name, kind: "photo", thumb: thumb(f.id) }, group || undefined);
        done++;
      }
      toast.done(`${done === 1 ? "1 photo is" : `${done} photos are`} on your page now.`);
      rest();
    } catch (e) {
      toast.fail(`${e instanceof Error ? e.message : "That didn't work."}${done ? ` ${done} went on your page.` : ""}`);
    }
    setWorking("");
    setSheet(null);
    router.refresh();
  }

  async function face(f: StoredFile, on: boolean) {
    say("Saving…");
    try {
      const r = await filesApi<{ kind: string }>({ do: "face", id: f.id, on });
      if (r.kind !== "ok") throw new Error();
      rest();
      toast.done(on ? `That's ${name}'s picture now. Only you see it.` : `${name}'s picture is off.`);
      router.refresh();
    } catch {
      toast.fail("That didn't work. Check your network and try again.");
    }
    setWorking("");
  }

  async function remove() {
    const ids = chosen.map((f) => f.id);
    say(ids.length === 1 ? "Deleting…" : `Deleting ${ids.length} files…`);
    try {
      const r = await filesApi<{ kind: string }>({ do: "remove", ids });
      if (r.kind !== "ok") throw new Error();
      dropFiles(ids);
      setGone((g) => [...g, ...ids]);
      rest();
      setSheet(null);
      toast.done(`${ids.length === 1 ? "1 file" : `${ids.length} files`} deleted.`);
      if (ids.length === files.length && folders.length === 1 && files.length === folder.count) router.replace("/app/gallery");
      router.refresh();
    } catch {
      setSheet(null);
      toast.fail("That didn't work. Check your network and try again.");
    }
    setWorking("");
  }

  async function save(list: StoredFile[]) {
    setReady(null);
    if (!savesToPhotos()) {
      // One after another, so the phone keeps up.
      for (const [i, f] of list.entries()) {
        say(list.length > 1 ? `Saving ${i + 1} of ${list.length}…` : "Saving…");
        download(MINE, f.id);
        if (i < list.length - 1) await new Promise((r) => setTimeout(r, 1200));
      }
      setWorking("");
      return toast.done(list.length === 1 ? "Your browser is saving it to your Downloads." : "Your browser is saving them to your Downloads. If it asks, tap Allow.");
    }
    const { now: lot, later, big: files } = batches(list);
    for (const f of files) download(MINE, f.id);
    if (files.length) toast.done(`${files.length === 1 ? "The big video goes" : "The big videos go"} to your Files app, under Downloads.`);
    if (!lot.length) return;
    const out: File[] = [];
    try {
      for (const f of lot) {
        const part = (b: number) => say(`Getting ${out.length + 1} of ${lot.length}, ${Math.floor((b / f.bytes) * 100)}%`);
        part(0);
        out.push(await fetchFile(MINE, f, part, new AbortController().signal));
      }
      setReady({ files: out, later });
      toast.done(`Ready. Tap Save ${out.length} to Photos.`);
    } catch {
      toast.fail("That didn't finish. Check your network and try again.");
    }
    setWorking("");
  }
  async function toPhotos() {
    if (!ready) return;
    try {
      await navigator.share({ files: ready.files });
    } catch {
      return; // Closed it: the button stays.
    }
    const { later } = ready;
    setReady(null);
    if (later.length) void save(later);
    else toast.done("Saved to your phone.");
  }

  const live = !!folder.endsAt && new Date(now) < new Date(folder.endsAt);
  const onLink = live && chosen.some((f) => f.onLink);
  const plan = sendPlan(folder, files);
  const send = (ids: string[]) => (setSending(ids), setSheet("send"));
  function sendAll() {
    if (plan.kind !== "choose") return send(plan.ids);
    setPicked(plan.ids);
    setSelecting(true);
  }

  /** iPhones: what was fetched waits here for one more tap. */
  const toSave = ready && (
    <button type="button" className="btn min-h-12 w-full rounded-pill" onClick={() => void toPhotos()}>
      <Download size={18} aria-hidden="true" /> Save {ready.files.length} to Photos
    </button>
  );
  const wait = !!working;
  const deeds = (dark = false) => (
    <div className="grid auto-cols-fr grid-flow-col gap-1">
      <Small dark={dark} off={!n || wait} icon={<Download size={22} aria-hidden="true" />} onClick={() => void save(chosen)}>
        Save to phone
      </Small>
      {(photos.length > 0 || !viewing) && (
        <Small dark={dark} off={!photos.length || wait} icon={<Globe size={22} aria-hidden="true" />} onClick={() => setSheet("page")}>
          Put on my page
        </Small>
      )}
      {viewing && photos.length === 1 && folder.phone && (
        <Small dark={dark} off={wait} icon={<CircleUserRound size={22} aria-hidden="true" />} onClick={() => void face(photos[0], photo !== photos[0].id)}>
          {photo === photos[0].id ? "Remove as their picture" : "Use as their picture"}
        </Small>
      )}
      <Small dark={dark} danger off={!n || wait} icon={<Trash2 size={22} aria-hidden="true" />} onClick={() => setSheet("delete")}>
        Delete
      </Small>
    </div>
  );

  return (
    <>
      {folders.length > 1 && (
        <div className="flex flex-wrap gap-2" role="group" aria-label="Visits">
          {folders.map((f) => (
            <Chip key={f.id} on={f.id === folder.id} onClick={() => (setAt(f.id), rest())}>
              {f.service}, {when[f.id]}
            </Chip>
          ))}
        </div>
      )}
      <div className="flex items-center justify-between gap-3">
        <p className="text-body text-ink-muted">
          {folders.length === 1 && (
            <>
              {folder.service} · {when[folder.id]}
              <br />
            </>
          )}
          {filesWord(files)} · {folderState(folder, new Date(now))}
        </p>
        {files.length > 0 && (
          <button type="button" className="btn btn-secondary min-h-11 shrink-0 rounded-pill px-5" disabled={!!working} onClick={() => (selecting ? rest() : setSelecting(true))}>
            {selecting ? "Cancel" : "Select"}
          </button>
        )}
      </div>
      {!folder.kept && <p className="text-body rounded-md bg-gold-soft px-4 py-3">You sent these before the gallery, so they&apos;re deleted when the link ends.</p>}
      {files.length < folder.count && <p className="text-body rounded-md bg-gold-soft px-4 py-3">{folder.count - files.length} more didn&apos;t finish uploading. Tap Add more and pick the same files, and they carry on from where they stopped.</p>}
      <ul className="grid grid-cols-3 gap-1.5 sm:grid-cols-4 sm:gap-3 lg:grid-cols-5">
        {files.map((f, i) => {
          const on = selecting && picked.includes(f.id);
          return (
            <li key={f.id}>
              <button
                type="button"
                aria-pressed={selecting ? on : undefined}
                aria-label={selecting ? f.name : `Open ${f.kind} ${i + 1}`}
                disabled={!!working}
                onClick={() => (selecting ? toggle(f.id) : setBig(f.id))}
                className={`relative block w-full rounded-md ${on ? "outline-3 outline-offset-2 outline-brand" : ""}`}
              >
                <FileThumb file={{ name: f.name, kind: f.kind, thumb: f.preview ? thumb(f.id) : undefined }} className="rounded-md" />
                {selecting && <Tick on={on} />}
              </button>
            </li>
          );
        })}
        {!ended && !selecting && (
          <li>
            <button type="button" disabled={!!working} onClick={() => setSheet("add")} className="text-caption grid aspect-square w-full place-content-center justify-items-center gap-1 rounded-md border border-dashed border-line-strong font-semibold text-brand">
              <ImagePlus size={24} aria-hidden="true" />
              Add more
            </button>
          </li>
        )}
      </ul>
      {!viewing && (selecting || (!ended && files.length > 0) || ready) && (
        <div className="sticky bottom-[calc(72px+env(safe-area-inset-bottom))] z-10 grid gap-2 rounded-card border border-line bg-surface-raised p-3 shadow-raised lg:bottom-4 lg:mx-auto lg:w-full lg:max-w-xl">
          {toSave}
          {ready ? null : selecting ? (
            <>
              <p className="flex items-center justify-between gap-2">
                <span>{plan.kind === "choose" ? `Tick everything ${name} should get` : n ? <b>{n} selected</b> : "Tap the ones you want"}</span>
                <button type="button" className="min-h-11 px-2 font-semibold text-brand" onClick={() => setPicked(n === files.length ? [] : files.map((f) => f.id))}>
                  {n === files.length ? "Clear" : "Select all"}
                </button>
              </p>
              {!ended && (
                <button type="button" className="btn btn-lg w-full rounded-pill" disabled={!n || wait} onClick={() => send(chosen.map((f) => f.id))}>
                  <ActionIcon kind="whatsapp" /> Send {n || ""} to {name}
                </button>
              )}
              {deeds()}
            </>
          ) : !ended && files.length > 0 ? (
            <button type="button" className="btn btn-lg w-full rounded-pill" disabled={wait} onClick={sendAll}>
              <ActionIcon kind="whatsapp" /> {plan.kind === "all" ? `Send to ${name}` : `Send to ${name} again`}
            </button>
          ) : null}
        </div>
      )}
      {viewing && (
        <PhotoViewer files={files} at={big} thumb={thumb} onMove={(id) => (setReady(null), setBig(id))} onClose={() => setBig(null)}>
          {toSave ?? deeds(true)}
        </PhotoViewer>
      )}

      {sheet === "send" && (
        <SendFiles
          booking={{ id: folder.bookingId, name, what: folder.service, phone: folder.phone, online: folder.online }}
          business={business}
          pick={sending}
          onClose={() => {
            setSheet(null);
            rest();
            router.refresh();
          }}
        />
      )}
      {sheet === "add" && <SendFiles keep booking={{ id: folder.bookingId, name, what: folder.service, phone: folder.phone, online: folder.online }} business={business} onClose={() => (setSheet(null), router.refresh())} />}
      {sheet === "page" && (
        <Sheet title={`Put ${photos.length} on your page`} onClose={() => !working && setSheet(null)}>
          <p className="text-body text-ink-muted">
            New clients will see {photos.length === 1 ? "it" : "them"} on your page. Only add ones {name} is happy for you to show.
            {photos.length < n && " Videos go on your page from Your page."}
          </p>
          {business.collections.length > 0 && (
            <fieldset disabled={!!working}>
              <legend className="text-label mb-2">Which group?</legend>
              <div className="flex flex-wrap gap-2">
                {business.collections.map((c) => (
                  <Chip key={c.id} on={group === c.id} onClick={() => setGroup(c.id)}>
                    {c.name}
                  </Chip>
                ))}
                <Chip on={group === ""} onClick={() => setGroup("")}>
                  No group
                </Chip>
              </div>
            </fieldset>
          )}
          <button type="button" className="btn btn-lg w-full rounded-pill" disabled={!!working} onClick={() => void toPage()}>
            {wait && <Loader2 size={20} className="animate-spin" aria-hidden="true" />} {working || "Add to my page"}
          </button>
        </Sheet>
      )}
      {sheet === "delete" && (
        <Sheet title={`Delete ${n === 1 ? "this file" : `these ${n} files`}?`} onClose={() => !working && setSheet(null)}>
          <p className="text-body">
            {n === 1 ? "It's" : "They're"} deleted for good, and nobody can get {n === 1 ? "it" : "them"} back.
            {onLink && ` ${name} can't open ${n === 1 ? "it" : "them"} from the link any more either.`} What&apos;s on your page stays.
          </p>
          <button type="button" className="btn btn-lg w-full rounded-pill" disabled={!!working} onClick={() => void remove()}>
            {wait && <Loader2 size={20} className="animate-spin" aria-hidden="true" />} {working || "Delete for good"}
          </button>
          <button type="button" className="btn btn-ghost min-h-11 w-full" disabled={!!working} onClick={() => setSheet(null)}>
            Keep {n === 1 ? "it" : "them"}
          </button>
        </Sheet>
      )}
    </>
  );
}

function Small({ icon, danger = false, dark = false, off = false, onClick, children }: { icon: React.ReactNode; danger?: boolean; /** Under the big photo. */ dark?: boolean; off?: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button type="button" onClick={onClick} disabled={off} className={`text-caption grid min-h-16 content-start justify-items-center gap-1 rounded-md px-1 pt-2 font-semibold disabled:opacity-40 ${dark ? "text-on-night" : danger ? "text-danger" : "text-brand"}`}>
      {icon}
      {children}
    </button>
  );
}
