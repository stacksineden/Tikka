"use client";

// The owner's circle link (lib/circle.ts): send it to people or a WhatsApp group and they add themselves.

import { Check, Copy, Loader2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { newCircleLinkAction } from "@/app/app/circle-actions";
import { ActionIcon } from "@/components/tikka/ActionIcon";
import { circleMessage } from "@/lib/circle";

export function CircleLink({ link, business }: { link: string; business: string }) {
  const router = useRouter();
  const [copied, setCopied] = useState(false);
  const [asking, setAsking] = useState(false);
  const [note, setNote] = useState("");
  const [pending, start] = useTransition();
  const swap = () =>
    start(async () => {
      const r = await newCircleLinkAction().catch(() => ({ ok: false as const, error: "Couldn't connect. Try again." }));
      if (r.ok) router.refresh();
      else setNote(r.error);
    });
  return (
    <section className="grid gap-3 rounded-card border border-line bg-surface-raised p-4" aria-labelledby="circle-link">
      <div className="grid gap-1">
        <h2 id="circle-link" className="text-title">
          Share your link
        </h2>
        <p className="text-body text-ink-muted">Send it to people you trust. They add their name, what they do and their number, and they&apos;re in your circle.</p>
      </div>
      <a href={`https://wa.me/?text=${encodeURIComponent(circleMessage(business, link))}`} target="_blank" rel="noopener noreferrer" className="btn btn-primary btn-lg w-full">
        <ActionIcon kind="whatsapp" /> Send on WhatsApp
      </a>
      <button
        type="button"
        className="btn btn-ghost min-h-12 w-full rounded-pill"
        onClick={() =>
          navigator.clipboard
            ?.writeText(link)
            .then(() => setCopied(true))
            .catch(() => setNote(`Couldn't copy. Here it is: ${link}`))
        }
      >
        {copied ? <Check size={18} aria-hidden="true" /> : <Copy size={18} aria-hidden="true" />} {copied ? "Link copied" : "Copy the link"}
      </button>
      {asking ? (
        <div className="grid gap-2 rounded-md bg-surface-sunken p-3">
          <p className="text-body">The old link stops working. Everyone already in your circle stays.</p>
          <div className="flex flex-wrap gap-2">
            <button type="button" className="btn btn-secondary min-h-11 rounded-pill px-4 text-sm" disabled={pending} onClick={swap}>
              {pending && <Loader2 size={16} className="animate-spin" aria-hidden="true" />} Make a new link
            </button>
            <button type="button" className="btn btn-ghost min-h-11 rounded-pill px-4 text-sm" onClick={() => setAsking(false)}>
              Keep this one
            </button>
          </div>
        </div>
      ) : (
        <button type="button" className="text-caption min-h-11 justify-self-center px-3 text-ink-muted underline underline-offset-4" onClick={() => setAsking(true)}>
          Someone has it who shouldn&apos;t?
        </button>
      )}
      {note && (
        <p role="alert" className="text-caption text-danger [overflow-wrap:anywhere]">
          {note}
        </p>
      )}
    </section>
  );
}
