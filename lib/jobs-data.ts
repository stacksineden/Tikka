import "server-only";

// Things to do's data (lib/jobs.ts has the rules). Owners only (rule 4). Real businesses read and
// write job_marks through job_marks(), mark_job() and unmark_job(); the demo keeps its marks in
// memory. Follow up's jobs are marked through lib/follow-up-data.ts.

import { isDbId } from "./data";
import type { JobMark } from "./jobs";
import { createClient } from "./supabase/server";
import type { Business, SessionUser } from "./types";

type Owner = Pick<SessionUser, "id" | "role">;

export const JOB_MARK_KINDS = ["owed", "tomorrow", "quiet", "status", "setup", "report", "part", "package"] as const;
export type JobMarkKind = (typeof JOB_MARK_KINDS)[number];

const demo: Map<string, JobMark[]> = ((globalThis as { __tikkaJobs?: Map<string, JobMark[]> }).__tikkaJobs ??= new Map());

export async function getJobMarks(user: Owner, b: Pick<Business, "id">): Promise<JobMark[]> {
  if (user.role !== "owner") return [];
  if (!isDbId(b.id)) return demo.get(user.id) ?? [];
  const sb = await createClient();
  const { data, error } = await sb.rpc("job_marks", { p_business: b.id });
  if (error || !Array.isArray(data)) return [];
  return (data as { kind: string; ref: string; skipped: boolean; at: string }[]).map((m) => ({ kind: m.kind, ref: m.ref, skipped: !!m.skipped, at: m.at }));
}

/** Done or skipped; undo brings the job back. */
export async function markJob(user: Owner, b: Pick<Business, "id">, m: { kind: JobMarkKind; ref: string; skipped: boolean }, undo = false): Promise<boolean> {
  if (user.role !== "owner" || !m.ref || m.ref.length > 80) return false;
  if (!isDbId(b.id)) {
    const list = (demo.get(user.id) ?? []).filter((x) => !(x.kind === m.kind && x.ref === m.ref));
    if (!undo) list.push({ kind: m.kind, ref: m.ref, skipped: m.skipped, at: new Date().toISOString() });
    demo.set(user.id, list);
    return true;
  }
  const sb = await createClient();
  const { data, error } = undo
    ? await sb.rpc("unmark_job", { p_business: b.id, p_kind: m.kind, p_ref: m.ref })
    : await sb.rpc("mark_job", { p_business: b.id, p_kind: m.kind, p_ref: m.ref, p_skipped: m.skipped });
  return !error && data === true;
}
