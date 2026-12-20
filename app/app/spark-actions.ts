"use server";

import { getBusiness } from "@/lib/data";
import { newExperience } from "@/lib/experience";
import { SPARK_PREVIEW } from "@/lib/features";
import { sparkAnswer, sparkBrief, type SparkReply } from "@/lib/spark";
import { getSparkFacts } from "@/lib/spark-data";
import { getOwnerUser } from "@/lib/session";

// Spark, the PREVIEW (lib/spark.ts): owners only (its answers hold customers' numbers), never in
// production. Nothing here changes anything: approving a card in the preview saves nothing.

async function facts() {
  if (!SPARK_PREVIEW) return null;
  const user = await getOwnerUser();
  if (!user) return null;
  const b = await getBusiness(user);
  if (!b || !newExperience(b)) return null;
  return getSparkFacts(user, b);
}

/** The morning brief Spark opens with. */
export async function sparkStartAction(): Promise<SparkReply | null> {
  const f = await facts();
  return f ? sparkBrief(f) : null;
}

/** One question in, one answer out. `replying`: the owner is pasting a customer's message for "Reply for me". */
export async function sparkAskAction(
  question: string,
  replying = false,
): Promise<SparkReply | null> {
  const q = String(question ?? "")
    .slice(0, 1000)
    .trim();
  if (!q) return null;
  const f = await facts();
  return f ? sparkAnswer(q, f, !!replying) : null;
}
