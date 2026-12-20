// One claimer's card from the database (private.card_json) as the claim page and the card page
// show it. Pure, so the mapping is pinned by tests. Never carries a phone number.

import { serialLabel } from "./claim";
import { reviewState, type CheckResult, type DigitsResult } from "./redeem";
import type { CardStatus, ClaimedCard, Lead, Source, Tier } from "./types";
import { validDaysLabel, VISIT_PARTS, visitOptions, type VisitPart } from "./visit";

export interface CardJson {
  view_token: string;
  kind: "drop" | "bounce_back";
  drop_id: string;
  tier: "legendary" | "rare" | "common";
  reward: string;
  action: string | null;
  terms?: string | null;
  /** One reward drops: the card's name (private.card_name()); null for tiered drops and next visits. */
  card_name?: string | null;
  code: string;
  serial: number | null;
  total: number;
  first_name: string;
  expires_at: string;
  redeemed_at: string | null;
  planned_visit_date: string | null;
  planned_visit_part: CardStatus["plannedVisitPart"] | null;
  valid_weekdays: number[] | null;
  /** False for a page claim with a typed number (lib/claim-mode.ts). */
  phone_confirmed?: boolean;
  /** Typed in with the counter check on, not checked yet. */
  counter_check?: boolean;
  /** The next-visit Tikka this used card made (drop Tikkas on a drop with one), else null. */
  next_visit?: { view_token: string; reward: string; expires_at: string; redeemed_at: string | null } | null;
}

const TIER: Record<CardJson["tier"], Tier> = { legendary: "legendary", rare: "rare", common: "thank_you" };

export function cardFrom(j: CardJson): ClaimedCard {
  return {
    token: j.view_token,
    kind: j.kind,
    tier: TIER[j.tier],
    reward: j.reward,
    instruction: j.action ? `${j.action} and show it at the counter` : undefined,
    action: j.action ?? undefined,
    terms: j.terms || undefined,
    cardName: j.card_name || undefined,
    code: j.code,
    serial: j.serial === null ? "" : serialLabel(j.serial, j.total),
    total: j.total,
    claimer: j.first_name,
    expiresAt: new Date(j.expires_at).toISOString(),
    confirmed: j.phone_confirmed !== false,
    counterCheck: j.counter_check === true ? true : undefined,
  };
}

export function statusFrom(j: CardJson, now: Date): CardStatus {
  const redeemedAt = j.redeemed_at ? new Date(j.redeemed_at).toISOString() : undefined;
  const expired = !redeemedAt && Date.parse(j.expires_at) <= now.getTime();
  const canPlan = !redeemedAt && !expired && j.kind === "drop";
  return {
    redeemedAt,
    expired,
    review: reviewState({ redeemedAt }, now),
    plannedVisitDate: j.planned_visit_date ?? undefined,
    plannedVisitPart: j.planned_visit_part ?? undefined,
    visitOptions: canPlan ? visitOptions(now, new Date(j.expires_at).toISOString(), j.valid_weekdays) : undefined,
    nextVisit: j.next_visit
      ? {
          token: j.next_visit.view_token,
          reward: j.next_visit.reward,
          expiresAt: new Date(j.next_visit.expires_at).toISOString(),
          redeemedAt: j.next_visit.redeemed_at ? new Date(j.next_visit.redeemed_at).toISOString() : undefined,
        }
      : undefined,
  };
}

/** "Claim my Tikka TK-4821K from Glow Studio", to Tikka's WhatsApp number (any chat until it's set). */
export function claimMessageUrl(token: string, businessName: string, number: string | undefined): string {
  const text = encodeURIComponent(`Claim my Tikka ${token} from ${businessName}`);
  const digits = (number ?? "").replace(/\D/g, "");
  return digits ? `https://wa.me/${digits}?text=${text}` : `https://wa.me/?text=${text}`;
}

/* ---------------------------------------------------------------- the counter */

/** check_code()'s answer as the counter screen shows it (lib/redeem.ts CheckResult). Never a phone number. */
export function checkFrom(j: Record<string, unknown>): CheckResult {
  const code = String(j.code ?? "");
  switch (j.kind) {
    case "valid":
      return {
        kind: "valid",
        code,
        name: String(j.name ?? ""),
        reward: String(j.reward ?? ""),
        tier: TIER[(j.tier as CardJson["tier"]) ?? "common"] ?? "thank_you",
        ...(typeof j.card_name === "string" && j.card_name ? { cardName: j.card_name } : {}),
        expiresAt: new Date(String(j.expires_at)).toISOString(),
        action: typeof j.action === "string" ? j.action : undefined,
        terms: typeof j.terms === "string" && j.terms ? j.terms : undefined,
        suggestedStatus: j.suggested_status === "returning" ? "returning" : "new",
        whatsappCheck: j.whatsapp_check && typeof j.whatsapp_check === "object"
          ? { triesLeft: Number((j.whatsapp_check as { tries_left?: unknown }).tries_left ?? 0) }
          : undefined,
        plannedVisitDate: typeof j.planned_visit_date === "string" ? j.planned_visit_date : undefined,
        plannedVisitPart: VISIT_PARTS.some((p) => p.id === j.planned_visit_part) ? (j.planned_visit_part as VisitPart) : undefined,
      };
    case "already_used":
      return {
        kind: "already_used",
        code,
        at: new Date(String(j.at)).toISOString(),
        name: typeof j.name === "string" ? j.name : undefined,
        spentKobo: typeof j.spent_kobo === "number" ? j.spent_kobo : undefined,
        canSetSpent: j.can_set_spent === true,
      };
    case "expired":
      return {
        kind: "expired",
        code,
        at: new Date(String(j.at)).toISOString(),
        name: typeof j.name === "string" ? j.name : undefined,
        reward: typeof j.reward === "string" ? j.reward : undefined,
        moreTime: typeof j.more_time === "string" ? new Date(j.more_time).toISOString() : undefined,
      };
    case "wrong_day":
      return { kind: "wrong_day", code, days: validDaysLabel((j.days as number[]) ?? []) };
    case "wrong_business":
      return { kind: "wrong_business", code };
    default:
      return { kind: "unknown", code };
  }
}

/* ------------------------------------------------------------------ leads */

export interface LeadRow {
  claim_id: string;
  drop_id: string;
  first_name: string;
  profile_name: string | null;
  phone: string;
  source: string;
  is_new_lead: boolean;
  claimed_at: string;
  expires_at: string;
  redeemed_at: string | null;
  bill_amount_kobo: number | null;
  planned_visit_date: string | null;
  planned_visit_part: Lead["plannedVisitPart"] | null;
  tier: CardJson["tier"];
  reward: string;
  marketing_opt_in: boolean;
  last_followup_at: string | null;
  phone_confirmed?: boolean;
  counter_checked?: boolean;
  extended_at?: string | null;
}

const SOURCES: Source[] = ["wa", "ig", "qr", "web", "ads", "market", "card", "direct"];

/** One row of get_leads() as the Leads page shows it: the owner sees the full name and number (rule 4). */
export function leadFrom(r: LeadRow): Lead {
  const iso = (v: string | null) => (v ? new Date(v).toISOString() : undefined);
  return {
    id: r.claim_id,
    name: r.profile_name?.trim() || r.first_name,
    phone: r.phone,
    status: r.redeemed_at ? "redeemed" : "claimed",
    isNew: r.is_new_lead,
    fromMarketplace: r.source === "market",
    source: SOURCES.includes(r.source as Source) ? (r.source as Source) : "direct",
    tier: TIER[r.tier] ?? "thank_you",
    reward: r.reward,
    dropId: r.drop_id,
    claimedAt: new Date(r.claimed_at).toISOString(),
    redeemedAt: iso(r.redeemed_at),
    spent: r.bill_amount_kobo ? r.bill_amount_kobo / 100 : undefined,
    lastFollowupAt: iso(r.last_followup_at),
    marketingOptIn: r.marketing_opt_in,
    expiresAt: new Date(r.expires_at).toISOString(),
    plannedVisitDate: r.planned_visit_date ?? undefined,
    plannedVisitPart: r.planned_visit_part ?? undefined,
    phoneConfirmed: r.phone_confirmed !== false,
    counterChecked: r.counter_checked === true,
    extendedAt: iso(r.extended_at ?? null),
  };
}

/** The database's answer to the 4-digit check, as the counter screen reads it. */
export function digitsFrom(j: Record<string, unknown>, fallbackCode: string): CheckResult | DigitsResult {
  const code = String(j.code ?? fallbackCode);
  switch (j.kind) {
    case "matched":
    case "used_by_this_whatsapp":
    case "closed_today":
    case "not_needed":
    case "invalid_digits":
      return { kind: j.kind, code };
    case "no_match":
      return { kind: "no_match", code, triesLeft: Number(j.tries_left ?? 0) };
    default:
      return checkFrom(j);
  }
}
