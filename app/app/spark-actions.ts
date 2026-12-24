"use server";

import { revalidatePath } from "next/cache";
import { cleanAssistantName, DEFAULT_ASSISTANT } from "@/lib/assistant-name";
import { isDbId } from "@/lib/business-db";
import { getBusiness, saveBusiness } from "@/lib/data";
import { createClient } from "@/lib/supabase/server";
import { newExperience } from "@/lib/experience";
import { SPARK_ON } from "@/lib/features";
import { plusUnlocked } from "@/lib/plus";
import { sparkAnswer, sparkBrief, sparkLocked, type SparkAct, type SparkReply } from "@/lib/spark";
import type { MoveAsk } from "@/lib/spark-move";
import { getSparkFacts } from "@/lib/spark-data";
import { removeSavedReply, saveSavedReply } from "@/lib/spark-replies-data";
import { getOwnerUser } from "@/lib/session";
import { moveBookingAction, blockTimeAction } from "./bookings-actions";
import { paidAction, payBalanceAction } from "./today-actions";

// Spark (lib/spark.ts): owners only (its answers hold customers' numbers, rule 4), for new-setup
// businesses. With Tikka Plus it answers and Approve really saves, through the same actions as Today
// and Calendar; without, it shows what it would do (docs/PLUS_PHASES.md, phase 2).

async function context() {
  if (!SPARK_ON) return null;
  const user = await getOwnerUser();
  if (!user) return null;
  const b = await getBusiness(user);
  if (!b || !newExperience(b)) return null;
  return { user, b, plus: plusUnlocked(b), facts: await getSparkFacts(user, b) };
}

/** The morning brief Spark opens with. Without Tikka Plus: the brief's counts and what Spark would do. */
export async function sparkStartAction(): Promise<SparkReply | null> {
  const c = await context();
  if (!c) return null;
  return c.plus ? sparkBrief(c.facts) : sparkLocked(c.facts);
}

/** What the assistant was asking about, sent back by the browser: only these fields, only in their shape. */
function cleanAsk(a: MoveAsk | undefined): MoveAsk | undefined {
  if (!a || typeof a !== "object") return undefined;
  return {
    id: typeof a.id === "string" ? a.id : undefined,
    day: typeof a.day === "string" && /^\d{4}-\d{2}-\d{2}$/.test(a.day) ? a.day : undefined,
    minute: Number.isInteger(a.minute) && a.minute! >= 0 && a.minute! < 1440 ? a.minute : undefined,
  };
}

/** One question in, one answer out. `replying`: the owner is pasting a customer's message for "Reply for me". */
export async function sparkAskAction(question: string, replying = false, asked?: MoveAsk): Promise<SparkReply | null> {
  const q = String(question ?? "")
    .slice(0, 1000)
    .trim();
  if (!q) return null;
  const c = await context();
  if (!c) return null;
  return c.plus ? sparkAnswer(q, c.facts, !!replying, cleanAsk(asked)) : sparkLocked(c.facts, q);
}

const METHODS = ["cash", "transfer", "card"] as const;
const MAX_KOBO = 1_000_000_000;

/**
 * Approve on a Spark card. Nothing from the browser is trusted: the booking or bill must be in this
 * owner's facts again, the amount within what's left, and the change runs through the usual action.
 */
export async function sparkApproveAction(act: SparkAct): Promise<{ ok: true } | { ok: false; error: string }> {
  const c = await context();
  if (!c || !c.plus) return { ok: false, error: "Spark needs Tikka Plus." };
  const f = c.facts;
  const kobo = Math.round(Number((act as { kobo?: number }).kobo));
  const method = (act as { method?: string }).method as (typeof METHODS)[number];
  switch (act?.kind) {
    case "pay_sale": {
      if (!METHODS.includes(method) || !(kobo > 0) || kobo > MAX_KOBO) return { ok: false, error: "Check the amount." };
      const known = f.owed.some((o) => o.saleId === act.saleId) || f.bookings.some((b) => b.saleId === act.saleId);
      if (!known) return { ok: false, error: "I couldn't find that bill. Take the payment on Today." };
      const r = await payBalanceAction(act.saleId, Math.round(kobo / 100), method);
      return r.ok ? { ok: true } : { ok: false, error: "That didn't save. Take the payment on Today." };
    }
    case "pay_booking": {
      const b = f.bookings.find((x) => x.id === act.bookingId && !x.saleId);
      if (!b || !METHODS.includes(method) || !(kobo > 0) || b.leftKobo <= 0) return { ok: false, error: "Take this payment on Today." };
      const left = Math.round(b.leftKobo / 100);
      const r = await paidAction({ bookingId: b.id, name: b.name, item: b.service, totalNaira: left, paidNaira: Math.min(left, Math.round(kobo / 100)), method, phone: b.phone });
      return r.ok ? { ok: true } : { ok: false, error: "That didn't save. Take the payment on Today." };
    }
    case "move": {
      if (![...f.bookings, ...(f.later ?? [])].some((x) => x.id === act.bookingId)) return { ok: false, error: "Move this one on Calendar." };
      const r = await moveBookingAction(act.bookingId, String(act.startsAt), act.force === true);
      return r.kind === "moved" ? { ok: true } : { ok: false, error: "That time doesn't work. Move it on Calendar." };
    }
    case "block": {
      const r = await blockTimeAction(String(act.startsAt), String(act.endsAt), String(act.note ?? "").slice(0, 60));
      return r.kind === "blocked" ? { ok: true } : { ok: false, error: "That didn't save. Block it on Calendar." };
    }
  }
  return { ok: false, error: "That didn't save." };
}

const SAVE_ERRORS: Record<string, string> = {
  needs_plus: "Saving answers is part of Tikka Plus.",
  too_many: "You can keep up to 20 answers. Remove one first.",
  bad: "Give it a name of 2 to 40 letters, and a reply.",
  not_found: "That answer was removed. Save it again.",
};

/** Save the owner's version of an answer (id: change their own). */
export async function sparkSaveReplyAction(id: string | null, title: string, body: string): Promise<{ ok: true; id: string } | { ok: false; error: string }> {
  const c = await context();
  if (!c) return { ok: false, error: "Only the owner can save answers." };
  if (!c.plus) return { ok: false, error: SAVE_ERRORS.needs_plus };
  const r = await saveSavedReply(c.b.id, id, String(title ?? "").slice(0, 40), String(body ?? "").slice(0, 1000));
  return r.kind === "saved" ? { ok: true, id: r.id } : { ok: false, error: SAVE_ERRORS[r.kind] ?? "That didn't save." };
}

export async function sparkRemoveReplyAction(id: string): Promise<{ ok: boolean }> {
  const c = await context();
  if (!c) return { ok: false };
  return { ok: await removeSavedReply(c.b.id, String(id)) };
}

const NAME_ERROR = "Any name up to 24 letters works, just not a web link or a phone number.";

/** Name the assistant ("" goes back to Spark). Owners only; no Tikka Plus needed. */
export async function sparkNameAction(raw: string): Promise<{ ok: true; name: string } | { ok: false; error: string }> {
  if (!SPARK_ON) return { ok: false, error: "That didn't save." };
  const user = await getOwnerUser();
  if (!user) return { ok: false, error: "Only the owner can name the assistant." };
  const b = await getBusiness(user);
  if (!b || !newExperience(b)) return { ok: false, error: "That didn't save." };
  const name = cleanAssistantName(String(raw ?? "").slice(0, 100));
  if (name === null) return { ok: false, error: NAME_ERROR };
  if (isDbId(b.id)) {
    const sb = await createClient();
    const { data, error } = await sb.rpc("set_assistant_name", { p_business: b.id, p_name: name });
    if (error || (data as { kind?: string } | null)?.kind !== "saved") return { ok: false, error: NAME_ERROR };
  } else {
    await saveBusiness(user, { ...b, assistantName: name || undefined });
  }
  revalidatePath("/app", "layout");
  return { ok: true, name: name || DEFAULT_ASSISTANT };
}
