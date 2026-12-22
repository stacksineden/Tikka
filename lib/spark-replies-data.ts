import "server-only";

import { isDbId } from "./business-db";
import { createClient } from "./supabase/server";
import type { SavedReply } from "./spark";

// Spark's saved answers (20261231690000_spark_replies.sql): the owner's own replies. Real businesses
// through the owner-only functions; the demo keeps them in memory.

const demo: Map<string, SavedReply[]> = ((globalThis as { __tikkaSparkReplies?: Map<string, SavedReply[]> }).__tikkaSparkReplies ??= new Map());

export type SaveReplyResult = { kind: "saved"; id: string } | { kind: "needs_plus" | "too_many" | "bad" | "not_found" };

export async function getSavedReplies(businessId: string): Promise<SavedReply[]> {
  if (!isDbId(businessId)) return demo.get(businessId) ?? [];
  const sb = await createClient();
  const { data } = await sb.rpc("my_spark_replies", { p_business: businessId });
  return ((data as SavedReply[] | null) ?? []).map((r) => ({ id: String(r.id), title: String(r.title), body: String(r.body) }));
}

export async function saveSavedReply(businessId: string, id: string | null, title: string, body: string): Promise<SaveReplyResult> {
  const t = title.trim();
  const x = body.trim();
  if (t.length < 2 || t.length > 40 || x.length < 2 || x.length > 1000) return { kind: "bad" };
  if (!isDbId(businessId)) {
    const list = demo.get(businessId) ?? [];
    if (id) {
      const r = list.find((x) => x.id === id);
      if (!r) return { kind: "not_found" };
      r.title = t;
      r.body = x;
      return { kind: "saved", id };
    }
    if (list.length >= 20) return { kind: "too_many" };
    const made = { id: `demo-${Date.now().toString(36)}`, title: t, body: x };
    demo.set(businessId, [...list, made]);
    return { kind: "saved", id: made.id };
  }
  const sb = await createClient();
  const { data, error } = await sb.rpc("save_spark_reply", { p_business: businessId, p_id: id, p_title: t, p_body: x });
  if (error) return { kind: "bad" };
  return data as SaveReplyResult;
}

export async function removeSavedReply(businessId: string, id: string): Promise<boolean> {
  if (!isDbId(businessId)) {
    const list = demo.get(businessId) ?? [];
    demo.set(
      businessId,
      list.filter((r) => r.id !== id),
    );
    return list.length !== (demo.get(businessId) ?? []).length;
  }
  const sb = await createClient();
  const { data } = await sb.rpc("remove_spark_reply", { p_business: businessId, p_id: id });
  return data === true;
}
