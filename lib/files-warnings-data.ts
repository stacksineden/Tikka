import "server-only";

// The four warnings before a gallery is deleted (lib/gallery.ts has the words), from the daily job: to the
// owner's phones and by email. files_warned() records each first, so it goes once; the database deletes
// nothing until the last one is a day old. Never throws.

import { emailConfigured, sendEmail } from "./email";
import { filesWarning } from "./gallery";
import { sendToPhones } from "./push";
import { adminClient } from "./supabase/admin";
import { siteUrl } from "./supabase/env";

type Row = { business_id: string; business_name: string; plus_until: string; stage: number; ends_on: string; files: number; emails: string[] | null; subscriptions: { endpoint: string; p256dh: string; auth: string }[] | null };

export async function sendFilesWarnings(now = new Date()): Promise<number> {
  let n = 0;
  try {
    const admin = adminClient();
    const { data } = await admin.rpc("files_warnings_due");
    for (const r of (data ?? []) as Row[]) {
      const { data: fresh } = await admin.rpc("files_warned", { p_business: r.business_id, p_until: r.plus_until, p_stage: r.stage });
      if (fresh !== true) continue;
      const w = filesWarning({ endsOn: r.ends_on, files: r.files, business: r.business_name }, now);
      if (r.subscriptions?.length) await sendToPhones(r.subscriptions, { ...w, tag: "files-end", url: "/app/gallery" });
      if (emailConfigured()) for (const to of r.emails ?? []) await sendEmail({ to, subject: w.title, body: w.body, button: { label: "Open your gallery", url: `${siteUrl()}/app/gallery` } });
      n++;
    }
  } catch {
    // A warning never breaks the daily job.
  }
  return n;
}
