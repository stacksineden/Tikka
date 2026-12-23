import "server-only";

// The demo's circle and teams, in memory (lib/circle.ts). Mirrors supabase/migrations/20261231850000_vendor_circle.sql.

import { randomBytes } from "node:crypto";
import type { CircleMember, TeamInput, TeamRow } from "./circle";

export type DemoMember = CircleMember & { removed?: boolean };
export interface DemoTeamRow extends TeamRow {
  removed?: boolean;
  expenseId?: string;
  /** The day they said yes to: another day is asked again. */
  answerFor?: string;
}

const circles: Map<string, DemoMember[]> = ((globalThis as { __tikkaCircle?: Map<string, DemoMember[]> }).__tikkaCircle ??= new Map());
/** The demo's circle links: link to owner. */
export const demoCircleLinks: Map<string, string> = ((globalThis as { __tikkaCircleLinks?: Map<string, string> }).__tikkaCircleLinks ??= new Map());
export function demoCircleLink(ownerId: string, fresh: boolean): string {
  const had = [...demoCircleLinks].find(([, o]) => o === ownerId)?.[0];
  if (had && !fresh) return had;
  if (had) demoCircleLinks.delete(had);
  const token = `demo-${randomBytes(8).toString("hex")}`;
  demoCircleLinks.set(token, ownerId);
  return token;
}

export function demoCircle(ownerId: string): DemoMember[] {
  let c = circles.get(ownerId);
  if (!c) circles.set(ownerId, (c = []));
  return c;
}

export const newDemoRow = (m: DemoMember, kobo: number): DemoTeamRow => ({
  id: `qt_${randomBytes(6).toString("hex")}`, memberId: m.id, name: m.name, does: m.does, phone: m.phone, kobo, token: `demo-${randomBytes(10).toString("hex")}`, onTikka: m.onTikka,
});

export const demoAsk = (t: DemoTeamRow) => {
  t.answer = undefined;
  t.askedAt = undefined;
  t.toldAt = undefined;
  t.answerFor = undefined;
};

/** The team as the form has it: a new amount is asked again; taken off keeps a link that says so. Null when someone isn't in the circle or was paid. */
export function demoSetTeam(ownerId: string, rows: DemoTeamRow[], team: TeamInput[], changed: boolean): DemoTeamRow[] | "bad_team" | "team_paid" {
  const live = rows.filter((r) => !r.removed);
  if (live.some((r) => r.paidAt && team.find((t) => t.memberId === r.memberId)?.kobo !== r.kobo)) return "team_paid";
  const next = rows.filter((r) => r.removed);
  for (const r of live) if (!team.some((t) => t.memberId === r.memberId)) next.push({ ...r, removed: true });
  for (const t of team) {
    const had = live.find((r) => r.memberId === t.memberId);
    const m = demoCircle(ownerId).find((x) => x.id === t.memberId && !x.removed);
    if (!had && !m) return "bad_team";
    const row = had ? { ...had } : newDemoRow(m!, t.kobo);
    if (had && !had.paidAt && (had.kobo !== t.kobo || changed)) demoAsk(row);
    row.kobo = t.kobo;
    next.push(row);
  }
  return next;
}
