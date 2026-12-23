"use client";

// "Bringing your circle?" on a quote (lib/circle.ts): tap someone from the circle, type what they get. What
// the customer pays is the owner's own prices plus the team's, shown as pays / team gets / you keep.

import { Plus, UsersRound, X } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import type { CircleMember } from "@/lib/circle";
import { naira } from "@/lib/format";
import { MemberSheet } from "./MemberSheet";

export interface TeamPick {
  memberId: string;
  name: string;
  does: string;
  amount: string;
  /** Already marked as paid: stays, at that amount. */
  paid?: boolean;
}

export function TeamFields({
  picks, onChange, people, plus, open, onOpen, showTeam, onShowTeam, customer, totalKobo, teamKobo,
}: {
  picks: TeamPick[];
  onChange: (p: TeamPick[]) => void;
  people: CircleMember[];
  plus: boolean;
  open: boolean;
  onOpen: () => void;
  showTeam: boolean;
  onShowTeam: (v: boolean) => void;
  customer: string;
  totalKobo: number;
  teamKobo: number;
}) {
  const [added, setAdded] = useState<CircleMember[]>([]);
  const [sheet, setSheet] = useState(false);
  const all = [...people, ...added.filter((a) => !people.some((p) => p.id === a.id))];
  const rest = all.filter((m) => !picks.some((p) => p.memberId === m.id));
  const who = customer.trim().split(/\s+/)[0];
  const pick = (m: CircleMember) => onChange([...picks, { memberId: m.id, name: m.name, does: m.does, amount: "" }]);

  if (!open && !picks.length)
    return plus ? (
      <button type="button" onClick={onOpen} className="flex min-h-14 w-full items-center gap-3 rounded-card border border-line bg-surface-raised px-4 py-3 text-left">
        <UsersRound size={20} className="shrink-0 text-brand" aria-hidden="true" />
        <span className="min-w-0 flex-1">
          <b className="block">Bringing your circle?</b>
          <span className="text-caption block text-ink-muted">Add your gele artist or photographer, and send one price for everyone.</span>
        </span>
        <Plus size={20} className="shrink-0 text-ink-muted" aria-hidden="true" />
      </button>
    ) : (
      <Link href="/app/plus" className="flex min-h-14 items-center gap-3 rounded-card border border-line bg-surface-raised px-4 py-3">
        <UsersRound size={20} className="shrink-0 text-brand" aria-hidden="true" />
        <span className="min-w-0 flex-1">
          <b className="block">Bringing your circle?</b>
          <span className="text-caption block text-ink-muted">With Tikka Plus you can add your gele artist or photographer, and send one price for everyone.</span>
        </span>
      </Link>
    );

  return (
    <fieldset className="grid gap-3">
      <legend className="text-[19px] mb-1 font-bold">Your circle</legend>
      <p className="text-caption -mt-1 text-ink-muted">Type what each person gets. Only you see these amounts.</p>
      {picks.length > 0 && (
        <ul className="grid gap-2">
          {picks.map((p, i) => (
            <li key={p.memberId} className="grid grid-cols-[1fr_7.5rem_2.75rem] items-center gap-1.5">
              <span className="min-w-0">
                <b className="block [overflow-wrap:anywhere]">{p.name}</b>
                <span className="text-caption block text-ink-muted">{p.does}</span>
              </span>
              <input
                className="input h-12"
                inputMode="numeric"
                aria-label={`What ${p.name} gets`}
                placeholder="₦"
                value={p.amount}
                disabled={p.paid}
                onChange={(e) => onChange(picks.map((x, j) => (j === i ? { ...x, amount: e.target.value.replace(/[^\d]/g, "").slice(0, 8) } : x)))}
              />
              {p.paid ? (
                <span className="text-caption justify-self-end text-success">Paid</span>
              ) : (
                <button type="button" className="inline-flex size-11 items-center justify-center justify-self-end rounded-pill text-ink-muted" aria-label={`Take ${p.name} off`} onClick={() => onChange(picks.filter((_, j) => j !== i))}>
                  <X size={18} aria-hidden="true" />
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
      {picks.length < 12 && (
        <div className="flex flex-wrap gap-2">
          {plus &&
            rest.map((m) => (
              <button key={m.id} type="button" className="inline-flex min-h-11 items-center gap-1.5 rounded-pill border border-line bg-surface px-3.5 text-left text-sm" onClick={() => pick(m)}>
                <Plus size={16} className="shrink-0 text-brand" aria-hidden="true" />
                <span>
                  {m.name} <span className="text-ink-muted">· {m.does}</span>
                </span>
              </button>
            ))}
          {plus && (
            <button type="button" className="btn btn-secondary min-h-11 rounded-pill px-4 text-sm" onClick={() => setSheet(true)}>
              <Plus size={16} aria-hidden="true" /> {all.length ? "Someone new" : "Add someone"}
            </button>
          )}
        </div>
      )}
      {picks.length > 0 && (
        <>
          <dl className="text-body grid gap-1.5 rounded-card bg-surface-sunken px-4 py-3">
            <div className="flex items-baseline justify-between gap-3">
              <dt className="text-label">{who || "Your customer"} pays</dt>
              <dd className="text-[20px] font-bold">{naira(totalKobo / 100)}</dd>
            </div>
            <div className="flex justify-between gap-3">
              <dt>Your circle gets</dt>
              <dd>{naira(teamKobo / 100)}</dd>
            </div>
            <div className="flex justify-between gap-3">
              <dt>You keep</dt>
              <dd className="font-bold">{naira((totalKobo - teamKobo) / 100)}</dd>
            </div>
          </dl>
          <p className="text-caption text-ink-muted">Want something for organising everyone? Add it to your own price above.</p>
          <label className="flex min-h-11 items-start gap-3">
            <input type="checkbox" className="mt-1 size-5 shrink-0 accent-brand" checked={showTeam} onChange={(e) => onShowTeam(e.target.checked)} />
            <span className="text-body">
              Show {who || "your customer"} everyone&apos;s names
              <span className="text-caption block text-ink-muted">Like &ldquo;{picks[0].does} by {picks[0].name}&rdquo;. Never what they get.</span>
            </span>
          </label>
        </>
      )}
      {sheet && (
        <MemberSheet
          onClose={() => setSheet(false)}
          onSaved={(m) => {
            setSheet(false);
            setAdded((a) => [...a, m]);
            pick(m);
          }}
        />
      )}
    </fieldset>
  );
}
