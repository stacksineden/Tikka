"use client";

// The gallery: how much space is used, one button to add, and a row per client. Tapping a client opens
// their photos and videos (ClientGallery).

import { ChevronRight, ImagePlus, Images, Search } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { FileThumb } from "@/components/files/FileThumb";
import { type FilesBooking, type FilesBusiness, SendFiles } from "@/components/files/SendFiles";
import { SpaceBar } from "@/components/plus/PlanCards";
import { Chip, Sheet } from "@/components/today/Sheet";
import { fileSize } from "@/lib/client-files";
import { type GalleryClient, type GalleryView, galleryView } from "@/lib/gallery";
import { matchesSearch } from "@/lib/clients";
import { FilesEndNotice } from "./FilesEndNotice";

export type AddTo = FilesBooking & { when: string };

export function GalleryHome({ clients, used, limit, ends, bookings, business, thumb = (id) => `/api/files?id=${id}` }: { clients: GalleryClient[]; used: number; limit: number; ends?: { on: string; days: number }; bookings: AddTo[]; business: FilesBusiness; thumb?: (id: string) => string }) {
  const router = useRouter();
  const [q, setQ] = useState("");
  const [open, setOpen] = useState<"pick" | AddTo | null>(null);
  const [view, setView] = useState<GalleryView>("all");
  const unsent = galleryView(clients, "unsent").length;
  const saved = galleryView(clients, "space").length;
  // A filter that has emptied itself (the last one was sent) goes back to everyone.
  const at = (view === "unsent" && !unsent) || (view === "space" && !saved) ? "all" : view;
  const shown = galleryView(clients, at).filter((c) => matchesSearch(c, q));
  return (
    <>
      {ends ? <FilesEndNotice on={ends.on} days={ends.days} /> : <SpaceBar used={used} limit={limit} short />}
      {!ends && (
        <button type="button" className="btn btn-lg w-full rounded-pill sm:w-fit sm:px-8" onClick={() => setOpen("pick")}>
          <ImagePlus size={20} aria-hidden="true" /> Add photos and videos
        </button>
      )}
      {clients.length === 0 ? (
        <div className="grid justify-items-center gap-2 rounded-card border border-dashed border-line-strong bg-surface-raised px-4 py-8 text-center">
          <Images size={28} className="text-ink-muted" aria-hidden="true" />
          <b>Nothing here yet</b>
          <p className="text-body max-w-sm text-ink-muted">Add a client&apos;s finished photos and videos. They stay here in full quality, off your phone, ready to send with one link.</p>
        </div>
      ) : (
        <>
          {clients.length > 5 && (
            <label className="relative">
              <span className="sr-only">Find a client</span>
              <Search size={18} className="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-ink-muted" aria-hidden="true" />
              <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Find a client" className="input h-12 w-full pl-10" />
            </label>
          )}
          {(unsent > 0 || saved > 0) && (
            <div className="flex flex-wrap gap-2" role="group" aria-label="Show">
              <Chip on={at === "all"} onClick={() => setView("all")}>
                All
              </Chip>
              {unsent > 0 && (
                <Chip on={at === "unsent"} onClick={() => setView("unsent")}>
                  Not sent · {unsent}
                </Chip>
              )}
              {saved > 0 && (
                <Chip on={at === "space"} onClick={() => setView("space")}>
                  Free up space
                </Chip>
              )}
            </div>
          )}
          {at === "space" && <p className="text-body text-ink-muted">These clients have saved from their link, biggest first. Open one to delete what you don&apos;t need any more.</p>}
          <ul className="grid rounded-card border border-line bg-surface-raised px-4 lg:grid-cols-2 lg:gap-x-8">
            {shown.map((c) => (
              <li key={c.id} className="border-b border-line last:border-b-0">
                <Link href={`/app/gallery/${(at === "unsent" ? c.unsent : at === "space" ? c.saved?.id : undefined) ?? c.id}`} className="flex min-h-16 items-center gap-3 py-3">
                  <span className="w-14 shrink-0">
                    <FileThumb file={{ name: "", kind: "photo", thumb: c.cover && thumb(c.cover) }} className="rounded-md" />
                  </span>
                  <span className="grid min-w-0 flex-1 gap-0.5">
                    <b className="truncate">{c.name}</b>
                    <span className="text-caption text-ink-muted">
                      {at === "space" ? `${fileSize(c.saved!.bytes)} on their link` : `${c.count} ${c.count === 1 ? "file" : "files"} · ${fileSize(c.bytes)}`}
                    </span>
                    <span className="text-caption text-ink-muted">{at === "unsent" ? "Not sent yet" : c.state}</span>
                  </span>
                  <ChevronRight size={20} className="shrink-0 text-ink-muted" aria-hidden="true" />
                </Link>
              </li>
            ))}
          </ul>
          {shown.length === 0 && <p className="text-body text-ink-muted">No client matches &ldquo;{q}&rdquo;.</p>}
        </>
      )}
      {open === "pick" && <WhoseSheet bookings={bookings} onPick={setOpen} onClose={() => setOpen(null)} />}
      {open && open !== "pick" && <SendFiles key={open.id} keep booking={open} business={business} onClose={() => (setOpen(null), router.refresh())} />}
    </>
  );
}

/** Files always belong to a visit, so they can be sent, and go when the client asks to be forgotten. */
function WhoseSheet({ bookings, onPick, onClose }: { bookings: AddTo[]; onPick: (b: AddTo) => void; onClose: () => void }) {
  const [q, setQ] = useState("");
  const found = bookings.filter((b) => matchesSearch(b, q));
  return (
    <Sheet title="Whose are they?" onClose={onClose}>
      {bookings.length === 0 ? (
        <>
          <p className="text-body text-ink-muted">Files are kept under a client&apos;s booking, and you don&apos;t have one yet. Add the booking first, then come back.</p>
          <Link href="/app/bookings?add=1" className="btn btn-lg w-full rounded-pill">
            Add a booking
          </Link>
        </>
      ) : (
        <>
          {bookings.length > 6 && (
            <label>
              <span className="sr-only">Find a client</span>
              <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Find a client" className="input h-12 w-full" />
            </label>
          )}
          <ul className="grid">
            {found.slice(0, 30).map((b) => (
              <li key={b.id} className="border-b border-line last:border-b-0">
                <button type="button" onClick={() => onPick(b)} className="flex min-h-14 w-full items-center gap-3 py-2 text-left">
                  <span className="grid min-w-0 flex-1">
                    <b className="truncate">{b.name}</b>
                    <span className="text-caption text-ink-muted">
                      {b.what} · {b.when}
                    </span>
                  </span>
                  <ChevronRight size={20} className="shrink-0 text-ink-muted" aria-hidden="true" />
                </button>
              </li>
            ))}
          </ul>
          {found.length === 0 && <p className="text-body text-ink-muted">Nobody by that name has a booking.</p>}
          {found.length > 30 && <p className="text-caption text-ink-muted">Type a name to find older ones.</p>}
        </>
      )}
    </Sheet>
  );
}
