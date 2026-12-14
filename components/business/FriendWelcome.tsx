"use client";

import { Gift, X } from "lucide-react";
import { useEffect, useState } from "react";

/**
 * Bring a friend, on the business page: a visitor who came from a customer's link (?ref=…) sees who
 * sent them and what they get on their first visit. The link is kept for this business while they
 * look around (the booking sheet sends it with the booking), and so is what they get, for the sheet.
 */
export function FriendWelcome({ slug, business }: { slug: string; business: string }) {
  const [invite, setInvite] = useState<{ from: string; welcome: string } | null>(null);
  const [closed, setClosed] = useState(false);
  useEffect(() => {
    let ref: string | null = null;
    try {
      const key = `tikka-ref:${slug}`;
      const fromUrl = new URLSearchParams(window.location.search).get("ref");
      if (fromUrl && /^[\w-]{8,40}$/.test(fromUrl)) sessionStorage.setItem(key, fromUrl);
      ref = sessionStorage.getItem(key);
    } catch {
      return;
    }
    if (!ref || !/^[\w-]{8,40}$/.test(ref)) return;
    let live = true;
    fetch(`/api/friend-invite?ref=${encodeURIComponent(ref)}&slug=${encodeURIComponent(slug)}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { invite: { from: string; welcome: string } | null } | null) => {
        if (!live || !d?.invite) return;
        setInvite(d.invite);
        try {
          sessionStorage.setItem(`tikka-ref-welcome:${slug}`, JSON.stringify(d.invite));
          window.dispatchEvent(new Event("tikka-friend-welcome"));
        } catch {
          // fine without it
        }
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [slug]);
  if (!invite || closed) return null;
  return (
    <div role="status" className="fixed inset-x-3 top-3 z-50 mx-auto flex max-w-md items-start gap-3 rounded-card bg-ink px-4 py-3 text-surface-raised shadow-raised">
      <Gift size={20} className="mt-0.5 shrink-0" aria-hidden="true" />
      <p className="text-body min-w-0 flex-1">
        <b>{invite.from} sent you.</b> Book with {business} and you get {invite.welcome}.
      </p>
      <button type="button" onClick={() => setClosed(true)} className="-m-2 grid size-11 shrink-0 place-items-center" aria-label="Close">
        <X size={18} aria-hidden="true" />
      </button>
    </div>
  );
}
