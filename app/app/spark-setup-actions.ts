"use server";

import { revalidatePath } from "next/cache";
import { getBusiness } from "@/lib/data";
import { newExperience } from "@/lib/experience";
import { SPARK_ON } from "@/lib/features";
import { getFollowUp } from "@/lib/follow-up-data";
import { getJobMarks, markJob } from "@/lib/jobs-data";
import { SERVICE_FOCAL } from "@/lib/page";
import { plusUnlocked } from "@/lib/plus";
import { cleanSetup, setupDone, setupJobs, setupProblem, type SetupValue } from "@/lib/spark-setup";
import { getOwnerUser } from "@/lib/session";
import { savePageAction, saveServicesAction } from "./actions";
import { saveAftercareAction, saveBackOfferAction, saveRebookDaysAction } from "./follow-up-actions";

// Spark's setup jobs (lib/spark-setup.ts), saved from the chat. Nothing from the browser is trusted:
// the job is worked out again for this owner, the value is checked, and it's saved through the same
// action as its own screen. Owners with Tikka Plus only.

const FAILED = "That didn't save. Try again.";

export async function sparkSetupAction(id: string, value: SetupValue | null): Promise<{ ok: true; done: string; left: number } | { ok: false; error: string }> {
  if (!SPARK_ON) return { ok: false, error: FAILED };
  const user = await getOwnerUser();
  if (!user) return { ok: false, error: "Only the owner can change this." };
  const b = await getBusiness(user);
  if (!b || !newExperience(b)) return { ok: false, error: FAILED };
  if (!plusUnlocked(b)) return { ok: false, error: "This needs Tikka Plus." };
  const now = new Date();
  const [page, marks] = await Promise.all([getFollowUp(user, b, now), getJobMarks(user, b)]);
  const all = setupJobs({ business: b, gaps: page.services, aftercare: page.aftercare, backOffer: page.backOffer, marks, now });
  const job = all.find((j) => j.id === id);
  if (!job) return { ok: false, error: "This one is already done." };
  const left = all.length - 1;

  // "Not now": it rests for 2 weeks.
  if (value === null) {
    const ok = await markJob(user, b, { kind: "setup", ref: job.id, skipped: true });
    if (ok) revalidatePath("/app", "layout");
    return ok ? { ok: true, done: "OK, I'll ask again in 2 weeks.", left } : { ok: false, error: FAILED };
  }

  const v = cleanSetup(job, value);
  if (!v) return { ok: false, error: setupProblem(job.kind) };
  const names = job.services ?? [];
  let ok = false;
  switch (job.kind) {
    case "photo": {
      const photo = b.portfolio.find((p) => p.id === v.photoId && p.kind !== "video");
      if (!photo) return { ok: false, error: setupProblem("photo") };
      ok = (await saveServicesAction(b.services.map((s) => (s.name === names[0] ? { ...s, imageUrl: photo.url, focal: SERVICE_FOCAL } : s)))).ok;
      break;
    }
    case "about":
      ok = (await savePageAction({ about: v.text })).ok;
      break;
    case "rebook": {
      const ids = page.services.filter((s) => names.includes(s.name)).map((s) => s.id);
      ok = ids.length > 0;
      for (const sid of ids) ok = (await saveRebookDaysAction(sid, v.days!)).ok && ok;
      break;
    }
    case "aftercare":
      ok = names.length > 0;
      for (const n of names) ok = (await saveAftercareAction(n, v.text!)).ok && ok;
      break;
    case "offer":
      ok = (await saveBackOfferAction(v.text!)).ok;
      break;
  }
  return ok ? { ok: true, done: setupDone(job, v), left } : { ok: false, error: FAILED };
}
