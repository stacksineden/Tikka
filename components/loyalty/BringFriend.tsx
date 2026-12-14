"use client";

import { HandHeart } from "lucide-react";

/**
 * "Bring a friend" (lib/bring-friend.ts): shares the business page with this customer's own link, so a
 * booking from it is theirs. The phone's own share sheet where there is one, else WhatsApp. With the
 * friend's welcome ("₦2,000 off your first visit") the message says what the friend gets.
 */
export function BringFriend({
  url,
  business,
  thanks,
  welcome,
  className = "lyp-ghost flex min-h-13 w-full items-center justify-center gap-2 rounded-pill text-[16px] font-bold",
  noteClassName = "text-caption text-center text-ink-muted",
}: {
  url: string;
  business: string;
  /** What they get when the friend comes in and pays: "a free lash fill". */
  thanks?: string;
  /** What the friend gets: "₦2,000 off your first visit". */
  welcome?: string;
  className?: string;
  noteClassName?: string;
}) {
  const text = welcome ? `I go to ${business} and I think you'd love it. Book with my link and you get ${welcome}: ${url}` : `I go to ${business}. Book here: ${url}`;
  const share = async () => {
    if (navigator.share) {
      try {
        await navigator.share({ text });
      } catch {
        // closed the sheet: nothing to do
      }
      return;
    }
    window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, "_blank", "noopener");
  };
  return (
    <div className="grid gap-1.5">
      <button type="button" onClick={share} className={className}>
        <HandHeart size={20} aria-hidden="true" /> Bring a friend
      </button>
      {(thanks || welcome) && (
        <p className={noteClassName}>
          {welcome ? `A friend who's new to ${business} gets ${welcome.replace(/\byour first visit\b/, "their first visit")}.` : ""}
          {thanks ? ` When they come in and pay, you get ${thanks}.` : ""}
        </p>
      )}
    </div>
  );
}
