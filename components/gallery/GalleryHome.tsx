"use client";

// The gallery, like the albums on a phone: one button to add, and a photo card per client. Tapping a client
// opens their photos and videos (ClientGallery). Making room only comes up when the space is nearly gone.

import { ChevronRight, ImagePlus, Images, Loader2, Search } from "lucide-react";
import Link, { useLinkStatus } from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { FileThumb } from "@/components/files/FileThumb";
import { type FilesBooking, type FilesBusiness, SendFiles } from "@/components/files/SendFiles";
import { Sheet } from "@/components/today/Sheet";
import { fileSize } from "@/lib/client-files";
import { type GalleryClient, nearlyFull, safeToDelete } from "@/lib/gallery";
import { matchesSearch } from "@/lib/clients";
import { FilesEndNotice } from "./FilesEndNotice";

export type AddTo = FilesBooking & { when: string };

type Thumb = (id: string) => string;

export function GalleryHome({ clients, used, limit, ends, bookings, business, thumb = (id) => `/api/files?id=${id}` }: { clients: GalleryClient[]; used: number; limit: number; ends?: { on: string; days: number }; bookings: AddTo[]; business: FilesBusiness; thumb?: Thumb }) {
  const router = useRouter();
  const [q, setQ] = useState("");
  const [open, setOpen] = useState<"pick" | AddTo | null>(null);
  const [room, setRoom] = useState(false);
  const tight = !ends && nearlyFull(used, limit);
  const saved = safeToDelete(clients);
  const making = room && tight && saved.length > 0;
  const shown = (making ? saved : clients).filter((c) => matchesSearch(c, q));
  return (
    <>
      {ends ? (
        <FilesEndNotice on={ends.on} days={ends.days} />
      ) : (
        <div className="grid gap-3 sm:flex sm:items-center sm:justify-between">
          <p className="text-body text-ink-muted">
            {fileSize(used)} of {fileSize(limit)} used
          </p>
          <button type="button" className={`btn btn-lg w-full rounded-pill sm:w-fit sm:px-8 ${clients.length ? "" : "sm:hidden"}`} onClick={() => setOpen("pick")}>
            <ImagePlus size={20} aria-hidden="true" /> Add photos
          </button>
        </div>
      )}
      {tight && (
        <div className="grid gap-3 rounded-card bg-gold-soft p-4 sm:flex sm:items-center sm:justify-between">
          <p className="text-body">
            <b>{used >= limit ? "Your gallery is full." : "Your gallery is almost full."}</b>{" "}
            {making ? "These clients have saved their photos already, so they're the safest to delete. Biggest first." : saved.length ? "Delete photos your clients have already saved, or get more space." : "Get more space, or delete photos you don't need."}
          </p>
          <div className="flex flex-wrap gap-2">
            {saved.length > 0 && (
              <button type="button" className="btn btn-secondary min-h-12 rounded-pill" onClick={() => setRoom(!making)}>
                {making ? "Show everyone" : "Choose what to delete"}
              </button>
            )}
            <Link href="/app/plus" className="inline-flex min-h-12 items-center px-2 font-semibold text-brand">
              Get more space
            </Link>
          </div>
        </div>
      )}
      {clients.length === 0 ? (
        <div className="grid justify-items-center gap-3 rounded-card border border-dashed border-line-strong bg-surface-raised px-4 py-10 text-center">
          <Images size={32} className="text-ink-muted" aria-hidden="true" />
          <b className="text-title">No photos yet</b>
          <p className="text-body max-w-sm text-ink-muted">Add a client&apos;s finished photos and videos. They stay here in full quality, off your phone, and you send them with one tap.</p>
          {!ends && (
            <button type="button" className="btn btn-lg hidden rounded-pill px-8 sm:inline-flex" onClick={() => setOpen("pick")}>
              <ImagePlus size={20} aria-hidden="true" /> Add photos
            </button>
          )}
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
          <ul className="grid grid-cols-2 gap-x-3 gap-y-5 sm:grid-cols-3 sm:gap-x-5 lg:grid-cols-4">
            {shown.map((c) => (
              <li key={c.id}>
                <ClientCard c={c} making={making} thumb={thumb} />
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

/** A client, like an album on a phone: their photo, their name, and where things stand. */
function ClientCard({ c, making, thumb }: { c: GalleryClient; making: boolean; thumb: Thumb }) {
  return (
    <Link href={`/app/gallery/${(making ? c.saved!.id : c.unsent) ?? c.id}`} className="group grid gap-2">
      <span className="relative block overflow-hidden rounded-card">
        <FileThumb file={{ name: "", kind: "photo", thumb: c.cover && thumb(c.cover) }} className="transition-transform duration-200 group-hover:scale-[1.03]" />
        <Opening />
        {c.unsent && !making && <span className="text-caption absolute top-2 left-2 rounded-pill bg-night px-2.5 py-1 font-semibold text-on-night">Not sent</span>}
      </span>
      <span className="grid min-w-0">
        <b className="truncate text-[17px]">{c.name}</b>
        <span className="text-caption text-ink-muted">{making ? `${fileSize(c.saved!.bytes)} to free up` : `${c.count} ${c.count === 1 ? "file" : "files"}`}</span>
        {!c.unsent && !making && <span className="text-caption text-ink-muted">{c.state}</span>}
      </span>
    </Link>
  );
}

/** On the card that was tapped, until the client's page is there. */
function Opening() {
  const { pending } = useLinkStatus();
  return pending ? (
    <span className="absolute inset-0 grid place-items-center bg-night/50 text-on-night" role="status" aria-label="Opening">
      <Loader2 size={32} className="animate-spin" aria-hidden="true" />
    </span>
  ) : null;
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
