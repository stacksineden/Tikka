"use client";

import { CalendarDays, Clock3 } from "lucide-react";
import { checkBrandColor } from "@/lib/color";
import { priceText } from "@/lib/page";
import type { ServiceItem } from "@/lib/types";

// Setup's "Your logo and brand colour" (19 Dec 2026): the top of the owner's own booking page as a
// customer sees it on a phone, so they see where the logo and colour go. It replaced the drop card,
// which new owners hadn't heard of. Like the business page itself, the business's own colour is used
// here (design/BRAND.md, "The business page"); Tikka's tokens frame it. Always light, like the page
// customers see, whatever the dashboard's theme.

export function PagePreview({
  name,
  initials,
  logoUrl,
  brandColor,
  line,
  services,
}: {
  name: string;
  initials: string;
  logoUrl?: string;
  brandColor: string;
  /** "Makeup, gele". */
  line: string;
  /** Two or three to show: theirs, or the usual ones for their trade. */
  services: Pick<ServiceItem, "name" | "price" | "priceKind" | "unit" | "unitLabel" | "options" | "perPerson" | "duration">[];
}) {
  const on = checkBrandColor(brandColor).on;
  return (
    <figure className="grid justify-items-center gap-2 rounded-card bg-surface-sunken px-4 pt-5 pb-3" aria-label="How your booking page looks">
      <div data-theme="light" className="w-full max-w-[280px] overflow-hidden rounded-[22px] border border-line bg-surface-raised text-ink shadow-sm">
        <div className="h-16" style={{ background: brandColor }} aria-hidden="true" />
        <div className="-mt-8 grid justify-items-center gap-1 px-4 pb-4 text-center">
          <span
            className="grid size-16 place-items-center overflow-hidden rounded-pill border-4 border-surface-raised text-lg font-extrabold"
            style={{ background: brandColor, color: on }}
            aria-hidden="true"
          >
            {logoUrl ? (
              // eslint-disable-next-line @next/next/no-img-element -- the owner's own upload, shown small
              <img src={logoUrl} alt="" className="size-full object-cover" />
            ) : (
              initials
            )}
          </span>
          <b className="text-[17px] leading-tight">{name.trim() || "Your business"}</b>
          <span className="text-caption text-ink-muted">{line}</span>
          <ul className="mt-2 grid w-full gap-1.5 text-left">
            {services.slice(0, 2).map((s) => (
              <li key={s.name} className="flex items-center justify-between gap-2 rounded-md border border-line px-3 py-2">
                <span className="min-w-0">
                  <span className="block truncate text-[13px] font-semibold">{s.name}</span>
                  {s.duration && (
                    <span className="flex items-center gap-1 text-[11px] text-ink-muted">
                      <Clock3 size={11} aria-hidden="true" /> {s.duration}
                    </span>
                  )}
                </span>
                <span className="shrink-0 text-[12px] font-semibold">{priceText(s)}</span>
              </li>
            ))}
          </ul>
          <span className="mt-2 flex min-h-10 w-full items-center justify-center gap-1.5 rounded-pill text-[14px] font-semibold" style={{ background: brandColor, color: on }}>
            <CalendarDays size={16} aria-hidden="true" /> Book
          </span>
        </div>
      </div>
      <figcaption className="text-caption text-ink-muted">Your booking page</figcaption>
    </figure>
  );
}
