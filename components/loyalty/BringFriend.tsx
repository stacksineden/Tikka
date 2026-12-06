"use client";

import { HandHeart } from "lucide-react";

/**
 * "Bring a friend": shares the business page with this card's token, so a booking from it is theirs.
 * The phone's own share sheet where there is one, else WhatsApp.
 */
export function BringFriend({ url, business, thanks }: { url: string; business: string; thanks?: string }) {
  const text = `I go to ${business}. Book here: ${url}`;
  const share = async () => {
    if (navigator.share) {
      try {
        await navigator.share({ text, url });
        return;
      } catch {
        // closed the sheet: nothing to do
        return;
      }
    }
    window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, "_blank", "noopener");
  };
  return (
    <div className="grid gap-1.5">
      <button type="button" onClick={share} className="lyp-ghost flex min-h-13 w-full items-center justify-center gap-2 rounded-pill text-[16px] font-bold">
        <HandHeart size={20} aria-hidden="true" /> Bring a friend
      </button>
      {thanks && <p className="text-caption text-center text-ink-muted">When a friend who&apos;s new to {business} comes in and pays, you get {thanks}.</p>}
    </div>
  );
}
