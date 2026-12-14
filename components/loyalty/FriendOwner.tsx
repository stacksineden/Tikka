"use client";

import { Loader2, Pencil, Send } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { saveFriendAction, sendFriendLinkAction, setFriendOnAction } from "@/app/app/friend-actions";
import { Sheet } from "@/components/today/Sheet";
import { whatsappLink } from "@/lib/booking";
import { welcomeWords, rewardWords } from "@/lib/bring-friend";
import type { LoyaltyReward } from "@/lib/loyalty";
import { fromDraft, RewardField, toDraft, type Draft, type PricedService } from "./LoyaltySetup";

/**
 * Bring a friend's setup: what the friend gets on their first visit (for sure), and what the customer
 * gets when that friend comes in and pays. Ready-made for the trade; nothing is on until Turn on.
 */
export function FriendSetup({
  services,
  initial,
  turnOn,
  on = true,
  onSaved,
}: {
  services: PricedService[];
  initial: { welcome: LoyaltyReward; thanks: LoyaltyReward };
  /** First setup: the button turns it on. A change keeps it as it is. */
  turnOn?: boolean;
  /** For a change: whether it's on now (kept). */
  on?: boolean;
  onSaved?: () => void;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState("");
  const [welcome, setWelcome] = useState<Draft>(toDraft(initial.welcome, services, "amount"));
  const [thanks, setThanks] = useState<Draft>(toDraft(initial.thanks, services, "amount"));
  const w = fromDraft(welcome, services);
  const t = fromDraft(thanks, services);

  const save = () =>
    start(async () => {
      setError("");
      if (!w) return setError("Say what the friend gets.");
      if (!t) return setError("Say what your customer gets.");
      const r = await saveFriendAction({ welcome: w, thanks: t, on: turnOn ? true : on });
      if (!r.ok) return setError(r.error);
      onSaved?.();
      router.refresh();
    });

  return (
    <div className="grid gap-5">
      <RewardField id="fr-welcome" title="The friend gets, on their first visit" hint="For sure, so they book. Only for people new to you." value={welcome} onChange={setWelcome} services={services} />
      <RewardField id="fr-thanks" title="Your customer gets, when the friend comes in and pays" hint="On their next visit. Up to 3 can wait at a time." value={thanks} onChange={setThanks} services={services} />
      {w && t && (
        <p className="text-body rounded-md bg-surface-sunken px-4 py-3">
          A friend gets <b>{welcomeWords(w, "their")}</b>. When they come in and pay, your customer gets <b>{rewardWords(t)}</b>.
        </p>
      )}
      {error && (
        <p role="alert" className="text-body font-semibold text-danger">
          {error}
        </p>
      )}
      <button type="button" onClick={save} disabled={pending} className="btn btn-primary min-h-13 w-full">
        {pending && <Loader2 size={18} className="animate-spin" aria-hidden="true" />}
        {turnOn ? "Turn on Bring a friend" : "Save"}
      </button>
    </div>
  );
}

export function FriendOnSwitch({ on }: { on: boolean }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [value, setValue] = useState(on);
  const flip = () =>
    start(async () => {
      const r = await setFriendOnAction(!value);
      if (r.ok) {
        setValue(!value);
        router.refresh();
      }
    });
  return (
    <label className="flex min-h-14 items-center justify-between gap-3 rounded-card border border-line bg-surface-raised px-4 py-3">
      <span className="grid gap-0.5">
        <b>{value ? "Bring a friend is on" : "Bring a friend is paused"}</b>
        <span className="text-caption text-ink-muted">{value ? "Customers' links work, and friends get their reward." : "Links show your page without the reward. Rewards already earned still work."}</span>
      </span>
      <input type="checkbox" role="switch" className="size-6 accent-brand" checked={value} disabled={pending} onChange={flip} aria-label="Bring a friend on" />
    </label>
  );
}

/** "Send their link": opens the owner's own WhatsApp to this customer with their own link. */
export function SendFriendLink({ phone }: { phone: string }) {
  const [pending, start] = useTransition();
  const [sent, setSent] = useState(false);
  const [error, setError] = useState("");
  const send = () => {
    const w = typeof window !== "undefined" ? window.open("", "_blank") : null;
    start(async () => {
      setError("");
      const r = await sendFriendLinkAction(phone);
      if (!r.ok) {
        w?.close();
        return setError(r.error);
      }
      const href = whatsappLink(r.phone, r.message);
      if (w) w.location.href = href;
      else window.location.href = href;
      setSent(true);
    });
  };
  return (
    <span className="inline-grid justify-items-end gap-1">
      <button
        type="button"
        onClick={send}
        disabled={pending}
        className={`inline-flex min-h-11 items-center gap-1.5 rounded-pill border px-4 text-sm font-semibold disabled:opacity-60 ${sent ? "border-line bg-surface-raised text-ink-muted" : "border-brand bg-brand-soft text-brand"}`}
      >
        {pending ? <Loader2 size={16} className="animate-spin" aria-hidden="true" /> : <Send size={16} aria-hidden="true" />}
        {sent ? "Send again" : "Send their link"}
      </button>
      {error && (
        <span role="alert" className="text-caption font-semibold text-danger">
          {error}
        </span>
      )}
    </span>
  );
}

/** "Change the rewards": the setup in a sheet. */
export function FriendChange(props: { services: PricedService[]; initial: { welcome: LoyaltyReward; thanks: LoyaltyReward }; on: boolean }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className="btn btn-secondary min-h-12 w-full rounded-pill" onClick={() => setOpen(true)}>
        <Pencil size={16} aria-hidden="true" /> Change the rewards
      </button>
      {open && (
        <Sheet title="Change Bring a friend" onClose={() => setOpen(false)}>
          <FriendSetup {...props} onSaved={() => setOpen(false)} />
        </Sheet>
      )}
    </>
  );
}
