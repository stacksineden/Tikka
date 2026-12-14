import "server-only";

// Has the owner finished setup? (supabase/migrations/20261231440000_setup_done.sql, 14 Dec 2026.)
// A business exists from setup's services screen on; until the pay step is saved the dashboard sends
// the owner back into setup at the first step they haven't finished. Read and written through its own
// functions, never the business select: if the database can't answer (say, before the migration is
// pushed), the business counts as set up, so nobody is ever stuck in setup.

import { createClient } from "@/lib/supabase/server";
import { isDbId } from "@/lib/data";
import type { Business } from "@/lib/types";

export async function setupFinished(b: Pick<Business, "id" | "trades" | "setupDone">): Promise<boolean> {
  // Set up the old way (no trades): /app/finish asks what's missing instead.
  if (!b.trades?.length) return true;
  if (!isDbId(b.id)) return b.setupDone !== false;
  try {
    const sb = await createClient();
    const { data, error } = await sb.rpc("setup_done", { p_business: b.id });
    return error ? true : data !== false;
  } catch {
    return true;
  }
}

/** Real businesses only: the demo keeps `setupDone` on the business itself. */
export async function dbFinishSetup(businessId: string): Promise<void> {
  const sb = await createClient();
  await sb.rpc("finish_setup", { p_business: businessId });
}
