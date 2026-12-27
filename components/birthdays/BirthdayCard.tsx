"use client";

import { Cake, Loader2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { birthdayRewardOffAction } from "@/app/app/birthday-actions";

/** On a customer's page: their birthday and the reward saved for it, which the owner can take away. */
export function BirthdayCard({ phone, first, date, soon, reward, when, off, usedThisYear }: { phone: string; first: string; date: string; soon: string; reward?: string; when?: string; off: boolean; usedThisYear: boolean }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState("");
  return (
    <section className="grid gap-1 rounded-card border border-line bg-surface-raised p-4" aria-label="Birthday">
      <p className="text-body flex items-center gap-2 font-semibold">
        <Cake size={18} className="shrink-0 text-gold-text" aria-hidden="true" /> Birthday {date}
        <span className="font-normal text-ink-muted">{soon}</span>
      </p>
      {off ? (
        <p className="text-body text-ink-muted">You took their birthday reward away.</p>
      ) : reward ? (
        <p className="text-body">
          <b>{reward}</b> <span className="text-ink-muted">· {when}</span>
        </p>
      ) : null}
      {usedThisYear && !off && <p className="text-caption text-ink-muted">{first} already used the last one.</p>}
      {(off || reward) && (
        <button
          type="button"
          disabled={pending}
          className="text-caption inline-flex min-h-11 w-fit items-center gap-1.5 text-ink-muted underline underline-offset-4"
          onClick={() =>
            start(async () => {
              const r = await birthdayRewardOffAction(phone, !off);
              if (r.ok) router.refresh();
              else setError(r.error);
            })
          }
        >
          {pending && <Loader2 size={14} className="animate-spin" aria-hidden="true" />} {off ? "Give it back" : "Take this reward away"}
        </button>
      )}
      {error && (
        <p role="alert" className="text-caption text-danger">
          {error}
        </p>
      )}
    </section>
  );
}
