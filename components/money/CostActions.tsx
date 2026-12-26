"use client";

// Change and Remove on one thing spent, inside Day by day: the amount, what it was for and the
// day change in place (edit_expense() / edit_regular_cost()); Remove asks once more.

import { Loader2, Pencil, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { removeExpenseAction } from "@/app/app/today-actions";
import { ExpenseSheet } from "@/components/today/ExpenseSheet";
import type { ExpenseKind } from "@/lib/ledger";

export function CostActions({ id, kind, what, kobo, label, day }: { id: string; kind: "once" | "regular"; what: ExpenseKind; kobo: number; label: string; /** The day it was spent (WAT), so it can be moved. */ day?: string }) {
  const router = useRouter();
  const [editing, setEditing] = useState(false);
  const [asking, setAsking] = useState(false);
  const [problem, setProblem] = useState(false);
  const [pending, start] = useTransition();

  function remove() {
    start(async () => {
      const r = await removeExpenseAction(kind, id);
      if (r.ok) {
        setAsking(false);
        router.refresh();
      } else setProblem(true);
    });
  }

  if (asking)
    return (
      <span className="flex items-center gap-1.5">
        <span className="text-caption text-ink-muted">{problem ? "Didn't go through." : kind === "regular" ? "Stop it from today?" : "Remove it?"}</span>
        <button type="button" onClick={remove} disabled={pending} className="text-label min-h-11 rounded-md bg-danger px-3 text-on-danger">
          {pending ? <Loader2 size={16} className="animate-spin" aria-hidden="true" /> : "Yes"}
        </button>
        <button type="button" onClick={() => setAsking(false)} className="text-label min-h-11 rounded-md px-2 text-ink-muted">
          No
        </button>
      </span>
    );
  return (
    <span className="flex items-center">
      <button type="button" onClick={() => setEditing(true)} aria-label={`Change ${label}`} className="grid size-11 place-items-center rounded-pill text-ink-muted hover:text-brand">
        <Pencil size={18} aria-hidden="true" />
      </button>
      <button type="button" onClick={() => setAsking(true)} aria-label={`Remove ${label}`} className="grid size-11 place-items-center rounded-pill text-ink-muted hover:text-danger">
        <Trash2 size={18} aria-hidden="true" />
      </button>
      {editing && <ExpenseSheet edit={{ id, kind, what, naira: Math.round(kobo / 100), day }} onClose={() => setEditing(false)} />}
    </span>
  );
}
