// Visits to a business's own page (20261227110000_page_visits.sql). Pure rules: where a visit came
// from, and the owner's words for the numbers. One visit per visitor per day; the team never counts.

export const VISIT_SOURCES = ["instagram", "whatsapp", "tiktok", "facebook", "google", "card", "poster", "tikka", "other", "direct"] as const;
export type VisitSource = (typeof VISIT_SOURCES)[number];

export const SOURCE_LABEL: Record<VisitSource, string> = {
  instagram: "Instagram",
  whatsapp: "WhatsApp",
  tiktok: "TikTok",
  facebook: "Facebook",
  google: "Google",
  card: "Business card",
  poster: "Poster",
  tikka: "Tikka search",
  other: "Other sites",
  direct: "Link or typed in",
};

/**
 * Where a visit came from: the page's own markers first (?c=card from a business card, ?src= or
 * utm_source on a shared link), then the site that sent them. WhatsApp and Instagram's in-app
 * browsers often send no referrer, so those can show as "Link or typed in".
 */
export function visitSource(referrer: string, params: URLSearchParams, ownHost?: string): VisitSource {
  if (params.get("c") === "card") return "card";
  const tag = (params.get("src") ?? params.get("utm_source") ?? "").toLowerCase();
  if (tag) {
    if (tag.startsWith("ig") || tag.includes("instagram")) return "instagram";
    if (tag.startsWith("wa") || tag.includes("whatsapp")) return "whatsapp";
    if (tag.includes("tiktok")) return "tiktok";
    if (tag.startsWith("fb") || tag.includes("facebook")) return "facebook";
    if (tag.includes("poster") || tag === "qr") return "poster";
    if (tag.includes("card")) return "card";
    if (tag.includes("tikka")) return "tikka";
  }
  let host = "";
  try {
    host = referrer ? new URL(referrer).hostname.toLowerCase() : "";
  } catch {
    host = "";
  }
  if (!host) return "direct";
  if (host.includes("instagram")) return "instagram";
  if (host.includes("whatsapp") || host === "wa.me") return "whatsapp";
  if (host.includes("tiktok")) return "tiktok";
  if (host.includes("facebook") || host === "fb.com" || host.endsWith(".fb.com")) return "facebook";
  if (/(^|\.)google\./.test(host)) return "google";
  if (ownHost && (host === ownHost || host.endsWith(`.${ownHost}`))) return "tikka";
  if (host.endsWith("usetikka.com")) return "tikka";
  return "other";
}

export function isVisitSource(v: unknown): v is VisitSource {
  return typeof v === "string" && (VISIT_SOURCES as readonly string[]).includes(v);
}

export interface PageVisitStats {
  today: number;
  week: number;
  prevWeek: number;
  month: number;
  total: number;
  days: { day: string; visits: number }[];
  sources: { source: VisitSource; visits: number }[];
}

const n = (x: number) => x.toLocaleString("en-NG");

/** "34 visits this week, up from 21" for the card and the push. */
export function weekLine(week: number, prevWeek: number): string {
  const v = `${n(week)} visit${week === 1 ? "" : "s"} this week`;
  if (prevWeek <= 0) return v;
  if (week > prevWeek) return `${v}, up from ${n(prevWeek)}`;
  if (week < prevWeek) return `${v}, down from ${n(prevWeek)}`;
  return `${v}, the same as last week`;
}

/** The Monday push: the week's visits and a nudge to keep sharing. */
export function visitAlertText(a: { businessName: string; week: number; prevWeek: number }): { title: string; body: string } {
  const up = a.prevWeek > 0 && a.week > a.prevWeek;
  return {
    title: `Your page had ${n(a.week)} visit${a.week === 1 ? "" : "s"} this week`,
    body: up
      ? `Up from ${n(a.prevWeek)}. People are finding ${a.businessName}. Share your link again today.`
      : `People are looking at ${a.businessName}. Put your link in your bio and share it on your status.`,
  };
}

export const VISIT_ALERT_URL = "/app/page";

/** Monday in West Africa Time (the weekly push goes out with Monday's daily job). */
export function isMondayWat(now: Date): boolean {
  return new Date(now.getTime() + 3_600_000).getUTCDay() === 1;
}
