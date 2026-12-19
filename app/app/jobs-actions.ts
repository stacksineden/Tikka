"use server";

import { revalidatePath } from "next/cache";
import { getBusiness } from "@/lib/data";
import { JOB_MARK_KINDS, markJob, type JobMarkKind } from "@/lib/jobs-data";
import { getOwnerUser } from "@/lib/session";
import { markFollowUpAction } from "./follow-up-actions";

// Things to do (lib/jobs.ts): Send, Done and Skip record the job so it leaves the list; Undo brings
// it back. Follow up's jobs go through Follow up's own action. Owners only.

export async function markJobAction(input: {
  via: "job" | "follow_up";
  kind: string;
  ref: string;
  phone?: string;
  skipped?: boolean;
  undo?: boolean;
}): Promise<{ ok: boolean }> {
  if (input.via === "follow_up") {
    if (!input.phone) return { ok: false };
    return markFollowUpAction({ phone: input.phone, kind: input.kind, ref: input.ref, skipped: input.skipped, undo: input.undo });
  }
  const user = await getOwnerUser();
  if (!user || !(JOB_MARK_KINDS as readonly string[]).includes(input.kind) || !input.ref || input.ref.length > 80) return { ok: false };
  const b = await getBusiness(user);
  if (!b) return { ok: false };
  const ok = await markJob(user, b, { kind: input.kind as JobMarkKind, ref: input.ref, skipped: !!input.skipped }, !!input.undo);
  if (ok) revalidatePath("/app", "layout");
  return { ok };
}
