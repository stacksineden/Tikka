import { LIMITED_OFFERS } from "./features";
import "server-only";

import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { guideProblems, withTransfers, type HelpGuide } from "./help-shared";
import { dbTransfersPublic } from "./payouts-db";

// The Help centre's guides: JSON files in content/help/, read on the server. Only published
// guides show; a file that fails its checks is left out (and fails the unit test).

const ROOT = join(process.cwd(), "content", "help");

export function helpGuides(): HelpGuide[] {
  return readdirSync(ROOT)
    .filter((f) => f.endsWith(".json"))
    .map((f) => JSON.parse(readFileSync(join(ROOT, f), "utf8")) as Record<string, unknown>)
    .filter((g) => guideProblems(g).length === 0)
    .map((g) => g as unknown as HelpGuide)
    // Limited offers' guides are hidden with them (lib/features.ts).
    .filter((g) => g.published && (LIMITED_OFFERS || g.section !== "drops"));
}

export function helpGuide(slug: string): HelpGuide | null {
  return helpGuides().find((g) => g.slug === slug) ?? null;
}

/** The guides as they read now: payment guides use their transfer words while direct transfers are on. */
export async function helpGuidesNow(): Promise<HelpGuide[]> {
  const on = await dbTransfersPublic().catch(() => false);
  return helpGuides().map((g) => withTransfers(g, on));
}

export async function helpGuideNow(slug: string): Promise<HelpGuide | null> {
  return (await helpGuidesNow()).find((g) => g.slug === slug) ?? null;
}
