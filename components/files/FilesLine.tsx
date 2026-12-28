"use client";

// Where a booking's files stand, on its card in Calendar: still being put together, sent, saved by the
// customer, or a link about to end (with a reminder to send from the owner's own WhatsApp).

import { Clock } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useRef } from "react";
import { ActionIcon } from "@/components/tikka/ActionIcon";
import { whatsappLink } from "@/lib/booking";
import { daysLeft, type Delivery, deliveryState, endingMessage, filesWord, lastDay, leftWords } from "@/lib/client-files";
import type { StoredDelivery } from "@/lib/client-files-data";
import { busy, useUpload } from "@/lib/file-upload";
import { fileLink } from "./SendFiles";

export const asDelivery = (d: StoredDelivery, name: string, what: string): Delivery => ({ id: d.id, name, what, files: d.files.filter((f) => f.done && f.onLink).map((f) => ({ ...f, url: "" })), sentAt: d.sentAt!, endsAt: d.endsAt, downloadedAt: d.downloadedAt, deletedAt: d.deletedAt });

export function FilesLine({ d, name, what, phone, business, now, onOpen, who = false }: { d: StoredDelivery; name: string; what: string; phone?: string; business: string; now: Date; onOpen: () => void; /** Away from the booking's own card: say whose they are. */ who?: boolean }) {
  const up = useUpload(d.id);
  // It finished while they were looking at the calendar: the card counts the new ones.
  const router = useRouter();
  const going = busy(up);
  const was = useRef(going);
  useEffect(() => {
    if (was.current && !going) router.refresh();
    was.current = going;
  }, [going, router]);
  if (!d.sentAt) {
    const files = up.files.length ? up.files : d.files;
    const done = up.files.length ? up.files.filter((f) => f.state === "done").length : d.files.filter((f) => f.done).length;
    if (!files.length) return null;
    return (
      <div className="mt-2 flex flex-wrap items-center justify-between gap-2 rounded-md bg-gold-soft px-3 py-2">
        <p className="text-body" role="status">
          <b>{busy(up) ? "Uploading their files" : "Files not sent yet"}</b> · {done} of {files.length} uploaded
        </p>
        <button type="button" className="btn btn-secondary min-h-11 rounded-pill px-4" onClick={onOpen}>
          Open
        </button>
      </div>
    );
  }
  const x = asDelivery(d, name, what);
  const state = deliveryState(x, now);
  const adding = state === "gone" || !busy(up) ? 0 : up.files.filter((f) => f.state !== "done").length;
  const nudge = state === "ending" && !d.downloadedAt;
  return (
    <div className={`mt-2 grid gap-2 rounded-md px-3 py-3 ${nudge ? "bg-gold-soft" : "bg-surface-sunken"}`}>
      <p className="text-body flex items-start gap-2">
        <Clock size={18} className="mt-0.5 shrink-0" aria-hidden="true" />
        <span>
          <b>{state === "gone" ? (d.deletedAt || !d.kept ? "Files deleted" : "Their files link has ended") : `${who ? `${name}'s ` : ""}${filesWord(x.files)} sent`}</b>
          <br />
          {d.downloadedAt ? `${name} has downloaded` : `${name} ${state === "gone" ? "didn't download" : d.changedAt ? "hasn't downloaded the new ones yet" : "hasn't downloaded yet"}`}
          {state !== "gone" && ` · ${leftWords(daysLeft(d.sentAt, now)).toLowerCase()}`}
        </span>
      </p>
      {adding > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-body" role="status">
            Uploading {adding} more…
          </p>
          {!who && (
            <button type="button" className="btn btn-secondary min-h-11 rounded-pill px-4" onClick={onOpen}>
              Open
            </button>
          )}
        </div>
      )}
      {state === "ending" && <p className="text-body">Their link works until {lastDay(d.sentAt)}.{d.kept ? " Your copies stay in your gallery." : " Then the files are deleted."}</p>}
      {nudge && phone && (
        <a className="btn min-h-12 w-full rounded-pill" href={whatsappLink(phone, endingMessage(x, business, fileLink(d.token)))} target="_blank" rel="noopener noreferrer">
          <ActionIcon kind="whatsapp" /> Remind {name}
        </a>
      )}
    </div>
  );
}
