"use client";

// Your circle (lib/circle.ts): the people the owner brings on jobs. Tap someone to change or remove them.

import { ChevronDown, Loader2, Plus, UsersRound } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { removeMemberAction } from "@/app/app/circle-actions";
import type { CircleMember } from "@/lib/circle";
import { formatPhone } from "@/lib/clients";
import { CircleLink } from "./CircleLink";
import { MemberSheet } from "./MemberSheet";

export function CircleScreen({ people, canAdd, business, link }: { people: CircleMember[]; canAdd: boolean; business: string; link: string | null }) {
  const router = useRouter();
  const [adding, setAdding] = useState(false);
  const [open, setOpen] = useState<string | null>(null);
  const [editing, setEditing] = useState<CircleMember | null>(null);
  const [note, setNote] = useState("");
  const [pending, start] = useTransition();
  const remove = (m: CircleMember) =>
    start(async () => {
      const r = await removeMemberAction(m.id);
      setNote(r.ok ? `${m.name} is off your circle. Jobs they're already on don't change.` : r.error);
      router.refresh();
    });
  return (
    <>
      <div className="grid gap-1">
        <h1 className="text-heading">Your circle</h1>
        <p className="text-body text-ink-muted">People you trust and bring on jobs. Set it up now, so you&apos;re ready when a job comes. Nobody else can see this list.</p>
      </div>
      {link && <CircleLink key={link} link={link} business={business} />}
      {people.length > 0 ? (
        <ul className="divide-y divide-line overflow-hidden rounded-card border border-line bg-surface-raised">
          {people.map((m) => (
            <li key={m.id} className="px-4 py-2">
              <button type="button" className="flex min-h-12 w-full items-center gap-3 text-left" aria-expanded={open === m.id} onClick={() => setOpen(open === m.id ? null : m.id)}>
                <span className="min-w-0 flex-1">
                  <b className="block [overflow-wrap:anywhere]">{m.name}</b>
                  <span className="text-caption block text-ink-muted">{m.does}{m.joinedAt ? " · joined from your link" : ""}</span>
                </span>
                {m.onTikka && <span className="text-caption shrink-0 rounded-pill bg-success-soft px-2.5 py-1 font-semibold text-success">On Tikka</span>}
                <ChevronDown size={18} className={`shrink-0 text-ink-muted ${open === m.id ? "rotate-180" : ""}`} aria-hidden="true" />
              </button>
              {open === m.id && (
                <div className="grid gap-2 pb-2">
                  <p className="text-caption text-ink-muted">{formatPhone(m.phone)}</p>
                  <div className="flex flex-wrap gap-2">
                    <button type="button" className="btn btn-secondary min-h-11 rounded-pill px-4 text-sm" onClick={() => setEditing(m)}>
                      Change
                    </button>
                    <button type="button" className="btn btn-ghost min-h-11 rounded-pill px-4 text-sm text-danger" disabled={pending} onClick={() => remove(m)}>
                      {pending && <Loader2 size={16} className="animate-spin" aria-hidden="true" />} Remove
                    </button>
                  </div>
                </div>
              )}
            </li>
          ))}
        </ul>
      ) : (
        <div className="grid justify-items-center gap-2 rounded-card border border-line bg-surface-raised px-4 py-6 text-center">
          <UsersRound size={28} className="text-brand" aria-hidden="true" />
          <p className="text-body text-ink-muted">{link ? "Nobody yet. When someone joins from your link, they show here." : "Start with who you already work with, like your gele artist or your photographer."}</p>
        </div>
      )}
      {note && (
        <p role="status" className="text-caption text-ink-muted">
          {note}
        </p>
      )}
      {canAdd && (
        <button type="button" className={`btn btn-lg w-full ${people.length || link ? "btn-secondary" : "btn-primary"}`} onClick={() => setAdding(true)}>
          <Plus aria-hidden="true" /> {link ? "Add someone yourself" : "Add someone"}
        </button>
      )}
      {people.length > 0 && canAdd && (
        <Link href="/app/quotes/new?team=1" className="btn btn-primary btn-lg w-full">
          Send a quote with your circle
        </Link>
      )}
      {(adding || editing) && (
        <MemberSheet
          key={editing?.id ?? "new"}
          member={editing ?? undefined}
          onClose={() => (setAdding(false), setEditing(null))}
          onSaved={(m) => (setAdding(false), setEditing(null), setOpen(null), setNote(editing ? "Saved." : `${m.name} is in your circle.`), router.refresh())}
        />
      )}
    </>
  );
}
