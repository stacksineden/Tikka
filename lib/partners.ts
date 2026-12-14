// Partners (supabase/migrations/20261231320000_partners.sql): people outside Tikka who bring
// businesses in through their own usetikka.com/join/<code> link. Pure rules shared by /admin.
// The terms (agreed 7 Dec 2026, lawyer before signing): 30% of each business's Tikka Plus payments
// for its first 12 months. The ₦1,000 first-deposit bonus was dropped on 14 Dec 2026
// (20261231430000_partner_no_bonus.sql): Tikka earns nothing on transfer deposits, so partners are
// paid only from Tikka Plus money Tikka has received. Tikka pays by hand; the database works the
// numbers out (admin_partners()). The first deposit still shows as a step.

export const PARTNER_SHARE = 0.3;

export interface PartnerBusiness {
  id: string;
  name: string;
  slug: string;
  joinedAt: string;
  active: boolean;
  suspended: boolean;
  firstDepositAt?: string;
  /** Paid Tikka Plus within 12 months of joining. */
  plusKobo: number;
  plusUntil?: string;
}

export interface PartnerPayout {
  amountKobo: number;
  paidOn: string;
  note?: string;
}

export interface Partner {
  id: string;
  name: string;
  phone: string;
  code: string;
  /** Their private page: usetikka.com/p/<token>. */
  pageToken: string;
  /** Where Tikka sends their money (admins only). */
  bank?: { code?: string; name: string; number: string; accountName?: string; setAt?: string };
  note?: string;
  pausedAt?: string;
  createdAt: string;
  businesses: PartnerBusiness[];
  bonusKobo: number;
  shareKobo: number;
  paidOutKobo: number;
  payouts: PartnerPayout[];
}

/** Earned (the Tikka Plus share; bonusKobo is 0 since 14 Dec 2026), paid out, and still owed (never below ₦0). */
export function partnerTotals(p: Pick<Partner, "bonusKobo" | "shareKobo" | "paidOutKobo">): { earnedKobo: number; paidKobo: number; owedKobo: number } {
  const earnedKobo = p.bonusKobo + p.shareKobo;
  return { earnedKobo, paidKobo: p.paidOutKobo, owedKobo: Math.max(0, earnedKobo - p.paidOutKobo) };
}

/** A partner's code as typed: letters and numbers, 3 to 20, lower case; null if it can't be one. */
export function normalizePartnerCode(input: string): string | null {
  const c = input.trim().toLowerCase();
  return /^[a-z0-9]{3,20}$/.test(c) ? c : null;
}

/** A first suggestion from their name: "Ada Okoro" → "ada"; too short → the first two names. */
export function suggestPartnerCode(name: string): string {
  const words = name.toLowerCase().normalize("NFD").replace(/[^a-z\s]/g, "").split(/\s+/).filter(Boolean);
  const first = words[0] ?? "";
  const code = first.length >= 3 ? first : words.slice(0, 2).join("");
  return code.slice(0, 20);
}

/** Their link, as they'll share it. */
export function partnerLink(code: string, site = "https://usetikka.com"): string {
  return `${site}/join/${code}`;
}

/** Their private page, where they see who joined and what they've earned. */
export function partnerPageLink(token: string, site = "https://usetikka.com"): string {
  return `${site}/p/${token}`;
}

/** What Tikka sends them (from Tikka's own WhatsApp): their link, their code and their page. */
export function partnerMessage(name: string, code: string, token: string): string {
  const first = name.trim().split(/\s+/)[0] || name.trim();
  return [
    `Hi ${first}, welcome to Tikka's partners!`,
    `Your link: ${partnerLink(code)}`,
    `Share it with the businesses you know. Anyone who sets up Tikka through it, or types your code "${code}" when they set up, is counted as yours.`,
    `Your page, with who has joined and what you've earned: ${partnerPageLink(token)}`,
  ].join("\n\n");
}

/** What a business owner gets when a partner shares (business first: no Tikka explainer). */
export function partnerShareText(code: string): string {
  return `Get your own booking website, free. Customers pick a time and pay a deposit before they come: ${partnerLink(code)}`;
}

/** One business on the partner's own page. */
export interface PartnerPageBusiness {
  name: string;
  /** Their business page, unless suspended. */
  slug?: string;
  joinedAt: string;
  /** When the 30% stops: 12 months after joining. */
  endsAt: string;
  firstDepositAt?: string;
  plusKobo: number;
  onPlus: boolean;
}

/** The partner's own page (partner_page()): never a phone number. */
export interface PartnerPage {
  name: string;
  code: string;
  paused: boolean;
  since: string;
  /** The bank Tikka pays into: never the full number. */
  bank?: { bankName: string; last4: string; accountName?: string };
  businesses: PartnerPageBusiness[];
  bonusKobo: number;
  shareKobo: number;
  paidOutKobo: number;
  payouts: { amountKobo: number; paidOn: string }[];
}

/** What one business has earned them so far. */
export function businessEarned(b: Pick<PartnerPageBusiness, "plusKobo">): number {
  return Math.round(b.plusKobo * PARTNER_SHARE);
}

/** What admin_save_partner() and admin_record_partner_payout() answer, in words. */
export const PARTNER_ERRORS: Record<string, string> = {
  name: "Add their name (2 to 60 letters).",
  phone: "That isn't a Nigerian WhatsApp number.",
  code: "Codes are 3 to 20 letters and numbers, no spaces.",
  code_taken: "That code is taken. Try another.",
  not_found: "That partner isn't there any more.",
  amount: "Type the amount you sent.",
  date: "Pick a day in the last year, not ahead.",
  no_business: "No business has that page link. Check it on their page.",
  already_linked: "That business is already linked to someone.",
  number: "An account number is 10 digits.",
  bank: "Pick their bank.",
  no_account: "The bank says there's no account with that number. Check it with them.",
};
