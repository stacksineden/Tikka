"use client";

import { CalendarDays } from "lucide-react";
import { checkBrandColor } from "@/lib/color";

// Setup's "Your logo and brand colour" (19 Dec 2026): only what's true at this step, the logo (or
// initials) in their colour and the Book button customers tap, updating as they pick. Not a mock-up
// of the page: its style, photos and services come later in setup. It replaced the drop card, which
// new owners hadn't heard of. The business's own colour is used here, as on its page (design/BRAND.md,
// "The business page"). Always light, like the page customers see.

export function PagePreview({ name, initials, logoUrl, brandColor }: { name: string; initials: string; logoUrl?: string; brandColor: string }) {
  const on = checkBrandColor(brandColor).on;
  return (
    <div data-theme="light" className="flex items-center gap-4 rounded-card border border-line bg-surface-raised p-4 text-ink" aria-label="Your logo and Book button">
      <span className="grid size-16 shrink-0 place-items-center overflow-hidden rounded-pill text-lg font-extrabold" style={{ background: brandColor, color: on }} aria-hidden="true">
        {logoUrl ? (
          // eslint-disable-next-line @next/next/no-img-element -- the owner's own upload, shown small
          <img src={logoUrl} alt="" className="size-full object-cover" />
        ) : (
          initials
        )}
      </span>
      <div className="grid min-w-0 flex-1 gap-2">
        <b className="truncate text-[17px] leading-tight">{name.trim() || "Your business"}</b>
        <span className="flex min-h-11 items-center justify-center gap-1.5 rounded-pill text-[15px] font-semibold" style={{ background: brandColor, color: on }}>
          <CalendarDays size={17} aria-hidden="true" /> Book
        </span>
      </div>
    </div>
  );
}
