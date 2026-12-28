"use client";

// The owner's Birthdays page: the reward, the link to share, and sending one person their reminder.

import { Check, Copy, Loader2, Pencil } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { saveBirthdaysAction, setBirthdaysOnAction } from "@/app/app/birthday-actions";
import { markFollowUpAction } from "@/app/app/follow-up-actions";
import { ActionIcon } from "@/components/tikka/ActionIcon";
import { Chip, NairaInput, Sheet } from "@/components/today/Sheet";
import type { Memory } from "@/lib/birthday-memory";
import { whatsappLink } from "@/lib/booking";
import { MemorySheet } from "./MemorySheet";
import { BIRTHDAY_WINDOWS, birthdayShareText, giftOffer, type BirthdayGift } from "@/lib/birthdays";

export function BirthdaySetup({ initial, ideas, on, turnOn, onSaved }: { initial: BirthdayGift | null; ideas: string[]; on: boolean; turnOn?: boolean; onSaved?: () => void }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState("");
  const [kind, setKind] = useState<"own" | "amount">(initial?.reward.kind === "amount" ? "amount" : "own");
  const [text, setText] = useState(initial?.reward.kind === "own" ? initial.reward.text : "");
  const [naira, setNaira] = useState(initial?.reward.kind === "amount" ? initial.reward.kobo / 100 : 5000);
  const [days, setDays] = useState(initial?.days ?? 7);
  return (
    <div className="grid gap-5">
      <fieldset className="grid gap-2.5">
        <legend className="text-label mb-1.5">What do they get for their birthday?</legend>
        <div className="flex flex-wrap gap-2">
          <Chip on={kind === "own"} onClick={() => setKind("own")}>
            Something free
          </Chip>
          <Chip on={kind === "amount"} onClick={() => setKind("amount")}>
            Money off
          </Chip>
        </div>
        {kind === "own" ? (
          <>
            <input aria-label="What they get" className="input h-13 text-[17px]" value={text} maxLength={40} onChange={(e) => setText(e.target.value)} placeholder={`e.g. ${ideas[0]}`} autoComplete="off" />
            {!text.trim() && (
              <div className="flex flex-wrap gap-2">
                {ideas.map((i) => (
                  <button key={i} type="button" className="min-h-11 rounded-pill border border-line bg-surface px-4 text-left text-sm" onClick={() => setText(i)}>
                    {i}
                  </button>
                ))}
              </div>
            )}
          </>
        ) : (
          <NairaInput id="bd-naira" value={naira} onChange={setNaira} label="How much off" />
        )}
        <p className="text-caption text-ink-muted">They get it when they book and pay for a service. Once a year each.</p>
      </fieldset>
      <label className="grid gap-1.5">
        <span className="text-label">When can they use it?</span>
        <select className="input h-13 text-[17px]" value={days} onChange={(e) => setDays(Number(e.target.value))}>
          {BIRTHDAY_WINDOWS.map((w) => (
            <option key={w.days} value={w.days}>
              {w.label}
            </option>
          ))}
        </select>
        {days === 0 && <span className="text-caption text-ink-muted">If you&apos;re closed or fully booked on their birthday, they miss it that year.</span>}
      </label>
      {!turnOn && <p className="text-caption text-ink-muted">People who already added their birthday from your link keep what they were promised this year.</p>}
      {error && (
        <p role="alert" className="text-body font-semibold text-danger">
          {error}
        </p>
      )}
      <button
        type="button"
        disabled={pending}
        className="btn btn-primary min-h-13 w-full"
        onClick={() =>
          start(async () => {
            setError("");
            const r = await saveBirthdaysAction({ kind, text, naira, days, on: turnOn ? true : on });
            if (!r.ok) return setError(r.error);
            onSaved?.();
            router.refresh();
          })
        }
      >
        {pending && <Loader2 size={18} className="animate-spin" aria-hidden="true" />}
        {turnOn ? "Save and get my link" : "Save"}
      </button>
    </div>
  );
}

export function BirthdayLink({ link, gift }: { link: string; gift: BirthdayGift }) {
  const [copied, setCopied] = useState(false);
  const [note, setNote] = useState("");
  return (
    <section className="grid gap-3 rounded-card border border-line bg-surface-raised p-4" aria-labelledby="bd-link">
      <div className="grid gap-1">
        <h2 id="bd-link" className="text-title">
          Share your birthday link
        </h2>
        <p className="text-body text-ink-muted">Post it on your WhatsApp status or send it to your regulars. They add their birthday and get {giftOffer(gift)}.</p>
      </div>
      <a href={`https://wa.me/?text=${encodeURIComponent(birthdayShareText(gift, link))}`} target="_blank" rel="noopener noreferrer" className="btn btn-primary btn-lg w-full">
        <ActionIcon kind="whatsapp" /> Share on WhatsApp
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
      {note && (
        <p role="alert" className="text-caption text-danger [overflow-wrap:anywhere]">
          {note}
        </p>
      )}
    </section>
  );
}

export function BirthdayChange({ gift, ideas, on, label, when }: { gift: BirthdayGift; ideas: string[]; on: boolean; label: string; when: string }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, start] = useTransition();
  const [error, setError] = useState("");
  return (
    <section className="grid gap-3 rounded-card border border-line bg-surface-raised p-4" aria-labelledby="bd-reward">
      <div className="grid gap-0.5">
        <h2 id="bd-reward" className="text-caption text-ink-muted">
          Your birthday reward
        </h2>
        <b className="text-title">{label}</b>
        <span className="text-caption text-ink-muted">{when}. Once a year, with a service they pay for.</span>
      </div>
      <button type="button" className="btn btn-secondary min-h-12 w-full rounded-pill" onClick={() => setOpen(true)}>
        <Pencil size={16} aria-hidden="true" /> Change it
      </button>
      <label className="flex min-h-12 items-center justify-between gap-3 border-t border-line pt-3">
        <span className="grid">
          <b className="text-body">{on ? "On" : "Paused"}</b>
          <span className="text-caption text-ink-muted">{on ? "New people can add their birthday." : "The link is closed. People already promised a reward keep it."}</span>
        </span>
        <input
          type="checkbox"
          role="switch"
          className="size-6 shrink-0 accent-brand"
          checked={on}
          disabled={pending}
          aria-label="Birthday rewards on"
          onChange={() =>
            start(async () => {
              setError("");
              const r = await setBirthdaysOnAction(!on);
              if (r.ok) router.refresh();
              else setError(r.error);
            })
          }
        />
      </label>
      {error && (
        <p role="alert" className="text-caption text-danger">
          {error}
        </p>
      )}
      {open && (
        <Sheet title="Change the birthday reward" onClose={() => setOpen(false)}>
          <BirthdaySetup initial={gift} ideas={ideas} on={on} onSaved={() => setOpen(false)} />
        </Sheet>
      )}
    </section>
  );
}

/** The reminder that's due: opens the owner's WhatsApp (or the photo and message, when there's a look to
 *  remember) and takes it off Things to do and Follow up. */
export function SendBirthday({ name, phone, message, memory, refId }: { name: string; phone: string; message: string; memory?: Memory | null; refId: string }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const sent = () => {
    setOpen(false);
    void markFollowUpAction({ phone, kind: "birthday", ref: refId }).then(() => router.refresh());
  };
  const look = "inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-pill border border-brand bg-brand-soft px-4 text-sm font-semibold text-brand [&_svg]:size-4";
  if (memory)
    return (
      <>
        <button type="button" className={look} onClick={() => setOpen(true)}>
          <ActionIcon kind="whatsapp" /> Send
        </button>
        {open && <MemorySheet name={name} phone={phone} memory={memory} plain={message} onSent={sent} onClose={() => setOpen(false)} />}
      </>
    );
  return (
    <a href={whatsappLink(phone, message)} target="_blank" rel="noopener noreferrer" className={look} onClick={sent}>
      <ActionIcon kind="whatsapp" /> Send
    </a>
  );
}
