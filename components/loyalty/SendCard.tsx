"use client";

import { Loader2, Send } from "lucide-react";
import { useState, useTransition } from "react";
import { sendCardAction } from "@/app/app/loyalty-actions";
import { whatsappLink } from "@/lib/booking";

/**
 * "Send their card": opens the owner's own WhatsApp to this customer with their card's link and how
 * close they are (no Meta needed). The card is saved first so the link works.
 */
/** "10 Dec", in WAT. */
const sentDay = (iso: string) => new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", timeZone: "Africa/Lagos" }).format(new Date(iso));

export function SendCard({ phone, label = "Send", compact = false, sentAt }: { phone: string; label?: string; compact?: boolean; /** When it was last sent (saved): shows "Sent 10 Dec" after a reload too. */ sentAt?: string }) {
  const [pending, start] = useTransition();
  const [sent, setSent] = useState<string | null>(sentAt ?? null);
  const [error, setError] = useState("");
  const send = () => {
    // Open the window first (in the tap), so phones don't block it; point it at WhatsApp once ready.
    const w = typeof window !== "undefined" ? window.open("", "_blank") : null;
    start(async () => {
      setError("");
      const r = await sendCardAction(phone);
      if (!r.ok) {
        w?.close();
        return setError(r.error);
      }
      const href = whatsappLink(r.phone, r.message);
      if (w) w.location.href = href;
      else window.location.href = href;
      setSent(r.sentAt ?? new Date().toISOString());
    });
  };
  return (
    <span className="inline-grid justify-items-end gap-1">
      <button
        type="button"
        onClick={send}
        disabled={pending}
        className={`inline-flex min-h-11 items-center gap-1.5 rounded-pill border px-4 text-sm font-semibold disabled:opacity-60 ${sent ? "border-line bg-surface-raised text-ink-muted" : compact ? "border-brand bg-brand-soft text-brand" : "border-brand bg-brand text-on-brand"}`}
      >
        {pending ? <Loader2 size={16} className="animate-spin" aria-hidden="true" /> : <Send size={16} aria-hidden="true" />}
        {sent ? "Send again" : label}
      </button>
      {sent && <span className="text-caption font-semibold text-success">Sent {sentDay(sent)}</span>}
      {error && (
        <span role="alert" className="text-caption font-semibold text-danger">
          {error}
        </span>
      )}
    </span>
  );
}
