"use client";

// The picture a client sent when booking, on the business's booking card: small, and full size on a tap.

import { useState } from "react";
import { Sheet } from "@/components/today/Sheet";

export function LookPhoto({ bookingId, name }: { bookingId: string; name: string }) {
  const [open, setOpen] = useState(false);
  const src = `/api/look?b=${bookingId}`;
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className="mt-1.5 flex w-fit items-center gap-2.5 rounded-md bg-surface-sunken p-1.5 pr-4 text-left">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={src} alt="" loading="lazy" className="size-12 shrink-0 rounded-md object-cover" />
        <span className="text-caption font-semibold">{name}&apos;s inspo</span>
      </button>
      {open && (
        <Sheet title={`${name}'s inspo`} onClose={() => setOpen(false)}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={src} alt={`${name}'s inspo`} className="max-h-[68dvh] w-full rounded-card bg-surface-sunken object-contain" />
        </Sheet>
      )}
    </>
  );
}
