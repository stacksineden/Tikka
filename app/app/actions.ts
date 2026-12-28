"use server";

import { dbAdminSetPayments, dbAdminSetTransferTest, dbReviewKyc } from "@/lib/payouts-db";
import { limitFromInput } from "@/lib/kyc";

import { revalidatePath, updateTag } from "next/cache";
import { PRICES_TAG } from "@/lib/admin-db";
import { dbRedeemedOnPage } from "@/lib/team-db";
import { after } from "next/server";
import { sendDepositsLiveAlert } from "@/lib/push";
import { VIDEO_UPLOADS } from "@/lib/features";
import { fromStored } from "@/lib/media-path";
import { PAGE_LIMITS } from "@/lib/page";
import { createUpload, streamConfigured, videoState, type UploadPass } from "@/lib/stream";
import {
  BusinessSaveError,
  confirmRedemptionDb,
  completeDbPayment,
  DropSaveError,
  isDbId,
  publishInDb,
  addPortfolioPhoto,
  filePhotos,
  getPortfolioPlan,
  orderCollections,
  removeCollection,
  saveCollection,
  addPortfolioVideo,
  addPoster,
  addTikkas,
  cancelInvite,
  endDropEarly,
  extendDrop,
  adminGrantDrop,
  adminSavePack,
  adminSaveTier,
  adminDecide,
  adminPinDrop,
  adminSetBusiness,
  adminSetDropShown,
  adminForgetPerson,
  adminPersonLookup,
  buyPack,
  checkCode,
  checkWhatsappDigits,
  completeOwnerPayment,
  confirmRedemption,
  deleteDropDraft,
  dismissGuaranteeNotice,
  getBusiness,
  getDropTemplates,
  getPayment,
  giveMoreTime,
  setSpent,
  inviteStaff,
  publishProblem,
  publishWithVoucher,
  publishIncluded,
  quoteForBusiness,
  removeStaff,
  reportReview,
  saveBusiness,
  saveDropDraft,
  saveOwnerAlerts,
  savePage,
  savePosterHook,
  saveServices,
  startDropPayment,
  takenPrefixes,
  takenSlugs,
  updatePortfolio,
  type AddTikkasResult,
} from "@/lib/data";
import { initializeTransaction, paystackConfigured, verifyTransaction } from "@/lib/paystack";
import { validateDraft, watToIso, withThankYouFilled, type DropDraft } from "@/lib/drop";
import { dropCheck } from "@/lib/dropcheck";
import { templateCategory } from "@/lib/templates";
import { paymentPlace, type Payment } from "@/lib/payments";
import { slugAlternatives, slugError, suggestSlug } from "@/lib/slug";
import { collectionNameProblem } from "@/lib/portfolio";
import { getOwnerUser, getSessionUser } from "@/lib/session";
import { createClient as createSupabase } from "@/lib/supabase/server";
import { afterVisit } from "@/lib/loyalty-data";
import type { SessionUser } from "@/lib/types";
import { processQueue } from "@/lib/whatsapp/send";
import { LIMITS, normalizeNgPhone, prefixAlternatives, validateCard, type CardDraft, type Errors } from "@/lib/setup";
import type { CheckResult, DigitsResult } from "@/lib/redeem";
import { parseNaira, type SpentResult } from "@/lib/spent";
import type { BusinessPageInput } from "@/lib/page";
import type { Business, OpeningHours, PageStyle, PortfolioCollection, PortfolioPhoto, ServeMode, ServiceItem } from "@/lib/types";
import { requestPhone } from "@/lib/privacy";
import type { MoreTimeResult, PersonRecord } from "@/lib/data";
import { dbAdminSetEnquiryStatus } from "@/lib/studio-db";
import type { AdminFormState } from "@/components/admin/ActionForm";

export type Extras = Partial<Pick<Business, "tagline" | "about" | "hours" | "services" | "hasVideo" | "videoUrl" | "videoPosterUrl" | "address" | "slug">>;
export type SaveResult = { ok: true } | { ok: false; errors: Errors };

const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

function validateExtras(x: Extras): Errors {
  const e: Errors = {};
  if ((x.tagline ?? "").length > LIMITS.tagline) e.tagline = `Keep it under ${LIMITS.tagline} characters.`;
  if ((x.about ?? "").length > LIMITS.about) e.about = `Keep it under ${LIMITS.about} characters.`;
  if (x.services) {
    if (x.services.length > LIMITS.services) e.services = `Up to ${LIMITS.services} services.`;
    x.services.forEach((s, i) => {
      if (!s.name.trim()) e[`service-${i}`] = "Name this service, or remove it.";
      if (s.price !== null && (!Number.isInteger(s.price) || s.price < 0)) e[`service-${i}`] = "Enter the price in naira, or leave it empty.";
    });
  }
  if ((x.address ?? "").length > 120) e.address = "Keep the address under 120 characters.";
  if (x.hours) {
    for (const [k, d] of Object.entries(x.hours as OpeningHours)) {
      if (d.open && (!TIME.test(d.from) || !TIME.test(d.to) || d.from >= d.to)) e[`hours-${k}`] = "Closing time must be after opening time.";
    }
  }
  return e;
}

/** Saves card setup and Settings edits. Sends only the fields that changed; the rest stay. */
export async function saveCard(input: Partial<CardDraft> & Extras): Promise<SaveResult> {
  const user = await getOwnerUser();
  if (!user || user.role !== "owner") return { ok: false, errors: { form: "Only the business owner can change the card." } };
  const current = await getBusiness(user);

  const merged = { ...(current ?? { actions: [], background: { type: "color" } }), ...input } as CardDraft & Extras;
  const card = validateCard(merged, current?.name);
  const extraErrors = validateExtras(merged);
  const errors: Errors = { ...(card.ok ? {} : card.errors), ...extraErrors };

  if (card.ok && (await takenPrefixes(user)).has(card.card.codePrefix)) {
    errors.codePrefix = `${card.card.codePrefix} is taken by another business.`;
  }
  // The business page address: suggested from the name on first setup, checked every time.
  const slug = (merged.slug || current?.slug || suggestSlug(merged.name ?? "")).toLowerCase();
  const slugProblem = slugError(slug) ?? ((await takenSlugs(user)).has(slug) ? `usetikka.com/${slug} is taken.` : null);
  if (slugProblem) errors.slug = slugProblem;
  if (!card.ok || Object.keys(errors).length) return { ok: false, errors };

  const defaults: Pick<Business, "id" | "verified" | "reviewCount" | "hasVideo" | "portfolio" | "foundingMember" | "guaranteeUsed"> = {
    id: `biz_${user.id}`,
    verified: false,
    reviewCount: 0,
    hasVideo: false,
    portfolio: [],
    foundingMember: false,
    guaranteeUsed: false,
  };
  const next: Business = {
    ...defaults,
    ...current,
    ...merged,
    ...card.card,
    tagline: merged.tagline?.trim() || undefined,
    about: merged.about?.trim() || undefined,
    // Keep every field "Your page" adds (photo, description, group…); only tidy the name.
    services: (merged.services ?? current?.services ?? []).map((s) => ({ ...s, name: s.name.trim() })),
    address: merged.address?.trim() || undefined,
    slug,
  };
  try {
    await saveBusiness(user, next);
  } catch (e) {
    if (e instanceof BusinessSaveError) return { ok: false, errors: { [e.field ?? "form"]: e.message } };
    throw e;
  }
  revalidatePath("/app", "layout");
  return { ok: true };
}

export async function checkSlug(slug: string, city: string): Promise<{ available: boolean; problem?: string; alternatives: string[] }> {
  const user = await getOwnerUser();
  if (!user) return { available: false, alternatives: [] };
  const taken = await takenSlugs(user);
  const problem = slugError(slug) ?? (taken.has(slug) ? `usetikka.com/${slug} is taken.` : null);
  return { available: !problem, problem: problem ?? undefined, alternatives: problem ? slugAlternatives(slug, city, taken) : [] };
}

/* -------------------------------------------------------------- portfolio */

/** One photo per call (each well under the request limit), like a Storage upload. */
export async function addPhoto(photo: Omit<PortfolioPhoto, "id">): Promise<{ ok: true; portfolio: PortfolioPhoto[] } | { ok: false; error: string }> {
  const user = await getOwnerUser();
  if (!user || user.role !== "owner") return { ok: false, error: "Only the business owner can change the page." };
  let portfolio: PortfolioPhoto[] | null;
  try {
    portfolio = await addPortfolioPhoto(user, { ...photo, caption: photo.caption?.slice(0, 80) });
  } catch (e) {
    if (e instanceof BusinessSaveError) return { ok: false, error: e.message };
    throw e;
  }
  if (!portfolio) return { ok: false, error: `Up to ${(await getPortfolioPlan(user)).items} photos and videos.` };
  revalidatePath("/app", "layout");
  return { ok: true, portfolio };
}

/* ------------------------------------------------------------ collections */

export type CollectionsResult = { ok: true; portfolio: PortfolioPhoto[]; collections: PortfolioCollection[] } | { ok: false; error: string };

/** Owner only; the data layer (and the database) decide whether collections are open. */
async function changeCollections(change: (user: NonNullable<Awaited<ReturnType<typeof getOwnerUser>>>) => Promise<Business | null>): Promise<CollectionsResult> {
  const user = await getOwnerUser();
  if (!user || user.role !== "owner") return { ok: false, error: "Only the business owner can change the page." };
  try {
    const b = await change(user);
    if (!b) return { ok: false, error: "Set up your card first." };
    revalidatePath("/app", "layout");
    revalidatePath(`/${b.slug}`, "layout");
    return { ok: true, portfolio: b.portfolio, collections: b.collections ?? [] };
  } catch (e) {
    if (e instanceof BusinessSaveError) return { ok: false, error: e.message };
    throw e;
  }
}

/** Create (no id) or change a collection: name, the service its Book button asks for, its cover. */
export async function saveCollectionAction(c: { id?: string; name: string; serviceName?: string; coverId?: string }): Promise<CollectionsResult> {
  return changeCollections(async (user) => {
    const b = await getBusiness(user);
    const problem = collectionNameProblem(c.name, (b?.collections ?? []).filter((x) => x.id !== c.id).map((x) => x.name));
    if (problem) throw new BusinessSaveError(problem);
    return saveCollection(user, { id: c.id, name: c.name.trim(), serviceName: c.serviceName?.trim().slice(0, 40) || undefined, coverId: c.coverId });
  });
}

export async function removeCollectionAction(id: string): Promise<CollectionsResult> {
  return changeCollections((user) => removeCollection(user, id));
}

export async function orderCollectionsAction(ids: string[]): Promise<CollectionsResult> {
  return changeCollections((user) => orderCollections(user, ids.slice(0, 20)));
}

/** Move photos into a collection, or out of every collection (null). */
export async function filePhotosAction(ids: string[], collectionId: string | null): Promise<CollectionsResult> {
  return changeCollections((user) => filePhotos(user, ids.slice(0, 100), collectionId));
}

/** Remove, reorder or caption photos (ids must already exist). */
export async function savePortfolio(next: { id: string; caption?: string }[]): Promise<PortfolioPhoto[]> {
  const user = await getOwnerUser();
  if (!user || user.role !== "owner") return [];
  const b = await getBusiness(user);
  if (!b) return [];
  const byId = new Map(b.portfolio.map((p) => [p.id, p]));
  const portfolio = next.flatMap((n) => {
    const p = byId.get(n.id);
    return p ? [{ ...p, caption: n.caption?.trim().slice(0, 80) || undefined }] : [];
  });
  const saved = await updatePortfolio(user, portfolio);
  revalidatePath("/app", "layout");
  return saved;
}

export async function checkPrefix(prefix: string, name: string): Promise<{ available: boolean; alternatives: string[] }> {
  const user = await getOwnerUser();
  if (!user) return { available: false, alternatives: [] };
  const taken = await takenPrefixes(user);
  const p = prefix.toUpperCase();
  return { available: /^[A-Z]{2}$/.test(p) && !taken.has(p), alternatives: prefixAlternatives(name || p, taken) };
}

/* ------------------------------------------------------------------ drops */

export type DropResult = { ok: true; id: string } | { ok: false; errors: Errors };

/** Saves the builder's draft at each step; nothing is validated until publish. */
export async function saveDrop(draft: DropDraft): Promise<DropResult> {
  const user = await getOwnerUser();
  if (!user || user.role !== "owner") return { ok: false, errors: { form: "Only the business owner can create offers." } };
  if (!(await getBusiness(user))) return { ok: false, errors: { form: "Set up your card before creating an offer." } };
  try {
    return { ok: true, id: await saveDropDraft(user, withThankYouFilled(draft)) };
  } catch (e) {
    if (e instanceof DropSaveError) return { ok: false, errors: { form: e.message } };
    throw e;
  }
}

export type PublishResult =
  | { ok: true; id: string; published: true }
  | { ok: true; id: string; published: false; paymentId: string }
  /** Drops run with Tikka Plus (decided 3 Dec 2026): the draft is saved; get Plus, then publish it. */
  | { ok: true; id: string; published: false; needsPlus: true }
  | { ok: false; errors: Errors };

/**
 * publish_drop. Re-checks everything and prices the drop on the server (rule 11); the browser's
 * checks and price are only a preview. Covered (first drop, season pack, earned, gifted) →
 * publish now. Paid → a pending payment; the drop stays a draft until the payment completes.
 */
export async function publishDrop(draft: DropDraft): Promise<PublishResult> {
  const user = await getOwnerUser();
  if (!user || user.role !== "owner") return { ok: false, errors: { form: "Only the business owner can publish offers." } };
  const business = await getBusiness(user);
  if (!business) return { ok: false, errors: { form: "Set up your card before creating an offer." } };
  const now = new Date();
  const checked = withThankYouFilled(draft);
  const errors = validateDraft(checked, now);
  if (Object.keys(errors).length) return { ok: false, errors };
  // Warnings still showing are recorded; the guarantee reads them (PRD B5).
  // Only a real template for this business's category counts as "from a template".
  const templates = await getDropTemplates(templateCategory(business.category));
  const templateId = templates.some((t) => t.id === checked.templateId) ? checked.templateId : undefined;
  const filled = { ...checked, templateId, ignoredWarnings: dropCheck(checked).map((w) => w.id) };

  const problem = await publishProblem(user, filled, now);
  if (problem) return { ok: false, errors: { form: problem } };
  const quote = await quoteForBusiness(user, filled.total);
  if (quote.kind === "contact") return { ok: false, errors: { total: `For offers over ${quote.maxSelfServe.toLocaleString("en-NG")} Tikkas, talk to us.` } };
  // Real accounts: the database prices it again and publishes or opens the payment (rule 11).
  if (isDbId(user.id)) {
    try {
      const r = await publishInDb(filled);
      revalidatePath("/app", "layout");
      if (r.kind === "published") return { ok: true, id: r.id, published: true };
      if (r.kind === "payment") return { ok: true, id: r.id, published: false, paymentId: r.paymentId };
      if (r.kind === "plus") return { ok: true, id: r.id, published: false, needsPlus: true };
      if (r.kind === "contact") return { ok: false, errors: { total: `For offers over ${r.max.toLocaleString("en-NG")} Tikkas, talk to us.` } };
      return { ok: false, errors: { form: PUBLISH_PROBLEMS[r.problem] ?? "We couldn't publish this offer. Check it and try again." } };
    } catch (e) {
      if (e instanceof DropSaveError) return { ok: false, errors: { form: e.message } };
      throw e;
    }
  }
  if (quote.kind === "plus") return { ok: false, errors: { form: "Limited offers run with Tikka Plus. Get Tikka Plus, then publish this offer." } };
  if (quote.kind === "included") {
    const id = await publishIncluded(user, filled, quote.tier, now);
    revalidatePath("/app", "layout");
    return { ok: true, id, published: true };
  }
  if (quote.kind === "voucher") {
    const id = await publishWithVoucher(user, filled, quote.voucher, now);
    revalidatePath("/app", "layout");
    return { ok: true, id, published: true };
  }
  const { dropId, payment } = await startDropPayment(user, filled, quote.tier, quote.amountKobo);
  revalidatePath("/app/drops");
  return { ok: true, id: dropId, published: false, paymentId: payment.id };
}

/** What publish_drop() says when it refuses, for the rare case the checks above didn't catch it first (a second tab). */
const PUBLISH_PROBLEMS: Record<string, string> = {
  rewards_dont_add_up: "Your Tikkas don't add up to the total. Check the numbers for each tier.",
  already_published: "This offer is already published.",
  live_exists: "You already have a live offer. Schedule this one to start after it ends, or end the live one first.",
  overlaps_live: "Your live offer is still running then. Start this one on or after its last day.",
  scheduled_exists: "You already have an offer scheduled. Publish this one after that offer starts.",
  ended: "This offer's end date has passed. Pick new dates.",
  too_long: "An offer can run for up to 30 days.",
};

/**
 * DEMO ONLY: stands in for Paystack's webhook (charge.success) until M7. It passes the payment's own
 * amount to complete_drop_payment, exactly as the verified webhook will.
 */
export async function completeTestPayment(paymentId: string): Promise<{ ok: boolean; next?: string; error?: string }> {
  const user = await getOwnerUser();
  if (!user) return { ok: false, error: "Only the business owner can pay for offers." };
  const payment = await getPayment(user, paymentId);
  if (!payment) return { ok: false, error: "We couldn't find that payment." };
  if (isDbId(user.id)) {
    // DEMO ONLY, development only: what the verified Paystack webhook will call, with the payment's own amount.
    if (process.env.NODE_ENV === "production") return { ok: false, error: "Test payments are off." };
    const r = await completeDbPayment(payment.reference, payment.amountKobo);
    if (r.failed) return { ok: false, error: "The amount didn't match, so nothing was published." };
    revalidatePath("/app", "layout");
    return { ok: true, next: afterPayment(payment) };
  }
  const result = await completeOwnerPayment(user, payment.reference, payment.amountKobo, new Date());
  if (result.effect === "failed") return { ok: false, error: "The amount didn't match, so nothing was published." };
  revalidatePath("/app", "layout");
  return { ok: true, next: afterPayment(payment) };
}

/** Where the owner lands once a payment is paid. */
function afterPayment(p: Payment): string {
  return paymentPlace(p).done;
}

/** buy_pack: opens a pending payment and sends the owner to pay it. */
export async function buyPackAction(packId: string): Promise<{ ok: true; paymentId: string } | { ok: false; error: string }> {
  const user = await getOwnerUser();
  if (!user) return { ok: false, error: "Only the business owner can buy season packs." };
  const r = await buyPack(user, packId);
  if (!r.ok) return r;
  revalidatePath("/app/settings/payments");
  return { ok: true, paymentId: r.payment.id };
}

export async function dismissGuaranteeAction(): Promise<void> {
  const user = await getOwnerUser();
  if (!user) return;
  await dismissGuaranteeNotice(user);
  revalidatePath("/app", "layout");
}

/* ------------------------------------------------------------ your page */

export type PageSaveResult = { ok: true } | { ok: false; errors: Record<string, string | undefined> };

export async function savePageAction(input: BusinessPageInput & { serveMode?: ServeMode; styleChoice?: "auto" | PageStyle }): Promise<PageSaveResult> {
  const user = await getOwnerUser();
  if (!user) return { ok: false, errors: { form: "Only the owner can edit the page." } };
  const r = await savePage(user, input);
  if (!r.ok) return r;
  revalidatePath(`/${r.business.slug}`);
  revalidatePath("/app", "layout");
  return { ok: true };
}

export async function saveServicesAction(services: ServiceItem[]): Promise<PageSaveResult> {
  const user = await getOwnerUser();
  if (!user) return { ok: false, errors: { form: "Only the owner can edit services." } };
  const r = await saveServices(user, services);
  if (!r.ok) return r;
  revalidatePath("/app", "layout");
  return { ok: true };
}

export async function addVideoAction(v: { url: string; thumbUrl: string; seconds: number; collectionId?: string }): Promise<{ ok: true; portfolio: PortfolioPhoto[] } | { ok: false; error: string }> {
  const user = await getOwnerUser();
  if (!user) return { ok: false, error: "Only the owner can add videos." };
  const r = await addPortfolioVideo(user, v);
  if (r.ok) revalidatePath("/app", "layout");
  return r;
}

/* ------------------------------------------------------------ videos on Bunny Stream */

export type VideoUploadStart =
  | { ok: true; pass: UploadPass }
  /** Bunny isn't set up here (or the demo business): upload to Storage as before. */
  | { ok: false; fallback: true }
  | { ok: false; fallback?: false; error: string };

/**
 * A one-time pass to upload one video straight to Bunny Stream. The browser checked the length and
 * size already; the server checks again before Bunny hears of it.
 */
export async function startVideoUploadAction(v: { kind: "card" | "portfolio"; seconds: number; bytes: number }): Promise<VideoUploadStart> {
  const user = await getOwnerUser();
  if (!user) return { ok: false, error: "Only the owner can add videos." };
  if (!VIDEO_UPLOADS) return { ok: false, error: "Videos are switched off for now." };
  if (!isDbId(user.id) || !streamConfigured()) return { ok: false, fallback: true };
  const [maxSeconds, maxBytes] = v.kind === "card" ? [LIMITS.videoSeconds, LIMITS.videoBytes] : [PAGE_LIMITS.videoSeconds, PAGE_LIMITS.videoMb * 1024 * 1024];
  if (!(v.seconds > 0) || v.seconds > maxSeconds + 0.5) return { ok: false, error: `Keep it to ${maxSeconds} seconds.` };
  if (!(v.bytes > 0) || v.bytes > maxBytes) return { ok: false, error: `Keep it under ${Math.round(maxBytes / 1024 / 1024)} MB.` };
  try {
    return { ok: true, pass: await createUpload(user.id, `${v.kind} ${new Date().toISOString().slice(0, 10)}`) };
  } catch {
    return { ok: false, error: "We couldn't start that upload. Try again in a minute." };
  }
}

/** Is the video ready to play yet? Its address when it is. Only your own videos. */
export async function videoUploadStateAction(guid: string): Promise<{ state: "processing" } | { state: "ready"; url: string } | { state: "failed" }> {
  const user = await getOwnerUser();
  if (!user) return { state: "failed" };
  const s = await videoState(user.id, guid);
  if (!s || s.kind === "failed") return { state: "failed" };
  if (s.kind === "processing") return { state: "processing" };
  const url = fromStored(s.path);
  return url ? { state: "ready", url } : { state: "failed" };
}

/* ------------------------------------------------------------ posters */

export async function addPosterAction(_prev: { error?: string } | undefined, form: FormData): Promise<{ error?: string }> {
  const user = await getOwnerUser();
  if (!user) return { error: "Only the owner can add posters." };
  const r = await addPoster(user, String(form.get("label") ?? ""));
  if (!r.ok) return { error: r.error };
  revalidatePath("/app/posters");
  return {};
}

export async function savePosterHookAction(posterId: string, _prev: { error?: string; saved?: boolean } | undefined, form: FormData): Promise<{ error?: string; saved?: boolean }> {
  const user = await getOwnerUser();
  if (!user) return { error: "Only the owner can change posters." };
  const error = await savePosterHook(user, posterId, String(form.get("hook") ?? ""));
  if (error) return { error };
  revalidatePath("/app/posters");
  return { saved: true };
}

/** Settings › Account: where Tikka's alerts and the daily summary go, and whether to send it. */
export async function saveOwnerAlertsAction(_prev: { error?: string; saved?: boolean } | undefined, form: FormData): Promise<{ error?: string; saved?: boolean }> {
  const user = await getOwnerUser();
  if (!user) return { error: "Only the owner can change this." };
  const raw = String(form.get("ownerWhatsapp") ?? "").trim();
  const number = raw ? normalizeNgPhone(raw) : "";
  if (raw && !number) return { error: "Enter a Nigerian WhatsApp number, like 0803 123 4567." };
  if (!(await saveOwnerAlerts(user, number ?? "", form.get("dailySummary") === "on"))) return { error: "Set up your card first." };
  revalidatePath("/app/settings/account");
  return { saved: true };
}

/* --------------------------------------------------------------- admin */

/** is_admin from the profile (the demo owner is the demo store's admin). The database checks again. */
async function getAdmin() {
  const user = await getOwnerUser();
  return user && user.role === "owner" && user.isAdmin ? user : null;
}

/** Verified badge, suspend, founding member. */
export async function adminSetBusinessAction(id: string, patch: { verified?: boolean; suspended?: boolean; foundingMember?: boolean }): Promise<void> {
  const admin = await getAdmin();
  if (!admin) return;
  await adminSetBusiness(admin, id, patch);
  revalidatePath("/admin", "layout");
}

/** Grant a free drop: a size, and an optional last day to use it (WAT). Never expires without one. */
export async function adminGrantDropAction(id: string, form: FormData): Promise<void> {
  const admin = await getAdmin();
  if (!admin) return;
  const tierId = String(form.get("tier") ?? "");
  const expiresOn = String(form.get("expiresOn") ?? "");
  await adminGrantDrop(admin, id, tierId, /^\d{4}-\d{2}-\d{2}$/.test(expiresOn) ? watToIso(`${expiresOn}T23:59`) : undefined);
  revalidatePath("/admin", "layout");
}

/** Gift a month of Plus with its drop (partners and ambassadors bring businesses in). */
export async function adminGiftPlusAction(id: string, form: FormData): Promise<void> {
  const admin = await getAdmin();
  if (!admin || !isDbId(admin.id)) return;
  const days = Math.round(Number(form.get("days") ?? 30));
  const note = String(form.get("note") ?? "").slice(0, 200);
  const { createClient } = await import("@/lib/supabase/server");
  const sb = await createClient();
  await sb.rpc("admin_gift_plus", { p_business: id, p_days: Number.isFinite(days) && days > 0 ? days : 30, p_note: note || null, p_plan: form.get("plan") === "pro" ? "pro" : "plus" });
  revalidatePath("/admin", "layout");
}

/** "First drop free" for new businesses: off since 5 Dec 2026, back on if Tikka wants a push. */
export async function adminFirstDropFreeAction(_prev: AdminFormState, form: FormData): Promise<AdminFormState> {
  const admin = await getAdmin();
  if (!admin || !isDbId(admin.id)) return { error: "Only Tikka admins can change this." };
  const { createClient } = await import("@/lib/supabase/server");
  const sb = await createClient();
  const { error } = await sb.rpc("admin_set_first_drop_free", { p_on: form.get("on") === "1" });
  if (error) return { error: "Couldn't save. Try again." };
  revalidatePath("/admin", "layout");
  return { savedAt: Date.now() };
}

const naira = (form: FormData, key: string) => Number(String(form.get(key) ?? "").replace(/[^\d.]/g, ""));

export async function adminSaveTierAction(id: string, _prev: AdminFormState, form: FormData): Promise<AdminFormState> {
  const admin = await getAdmin();
  if (!admin) return { error: "Only Tikka admins can change prices." };
  const price = naira(form, "price");
  const founding = naira(form, "founding");
  const min = Math.floor(Number(form.get("guaranteeMin") ?? 0));
  if (!(Number.isFinite(price) && price > 0)) return { error: "Enter a price above ₦0." };
  if (!(Number.isFinite(founding) && founding > 0)) return { error: "Enter a founding price above ₦0." };
  if (!Number.isFinite(min) || min < 0) return { error: "The guarantee is a whole number, or leave it empty." };
  try {
    await adminSaveTier(admin, id, { priceKobo: Math.round(price * 100), foundingPriceKobo: Math.round(founding * 100), guaranteeMinRedemptions: min > 0 ? min : null });
  } catch {
    return { error: "Couldn't save. Try again." };
  }
  updateTag(PRICES_TAG);
  revalidatePath("/admin", "layout");
  return { savedAt: Date.now() };
}

export async function adminSavePackAction(id: string, _prev: AdminFormState, form: FormData): Promise<AdminFormState> {
  const admin = await getAdmin();
  if (!admin) return { error: "Only Tikka admins can change prices." };
  const price = naira(form, "price");
  const founding = naira(form, "founding");
  if (!Number.isFinite(price) || price <= 0) return { error: "Enter a price above ₦0." };
  try {
    await adminSavePack(admin, id, Math.round(price * 100), form.get("active") === "on", Number.isFinite(founding) && founding > 0 ? Math.round(founding * 100) : undefined);
  } catch {
    return { error: "Couldn't save. Try again." };
  }
  updateTag(PRICES_TAG);
  revalidatePath("/admin", "layout");
  return { savedAt: Date.now() };
}

/** The moderation queue: hide or keep. */
export async function adminDecideAction(targetType: "drop" | "review", id: string, hide: boolean): Promise<void> {
  const admin = await getAdmin();
  if (!admin) return;
  await adminDecide(admin, targetType, id, hide);
  revalidatePath("/admin", "layout");
}

export async function adminSetDropShownAction(id: string, shown: boolean): Promise<void> {
  const admin = await getAdmin();
  if (!admin) return;
  await adminSetDropShown(admin, id, shown);
  revalidatePath("/admin", "layout");
  revalidatePath("/drops");
}

/** Pin to the featured carousel (an empty headline unpins). */
export async function adminPinDropAction(id: string, form: FormData): Promise<void> {
  const admin = await getAdmin();
  if (!admin) return;
  await adminPinDrop(admin, id, String(form.get("headline") ?? "").slice(0, 60), String(form.get("blurb") ?? "").slice(0, 140));
  revalidatePath("/admin", "layout");
  revalidatePath("/drops");
}

/* ------------------------------------------------- Studio enquiries */

/** An admin moves a Tikka Studio enquiry along: new → contacted → converted or closed. */
export async function adminEnquiryStatusAction(id: string, form: FormData): Promise<void> {
  const admin = await getAdmin();
  if (!admin || !isDbId(admin.id)) return;
  const status = String(form.get("status") ?? "");
  if (status !== "new" && status !== "contacted" && status !== "converted" && status !== "closed") return;
  await dbAdminSetEnquiryStatus(id, status);
  revalidatePath("/admin", "layout");
}

/* ------------------------------------------------- Tikka Plus (admin) */

/** A web-address request moves along: contacted, done or declined. */
export async function adminDomainStatusAction(id: string, form: FormData): Promise<void> {
  const admin = await getAdmin();
  if (!admin || !isDbId(admin.id)) return;
  const status = String(form.get("status") ?? "");
  if (status !== "new" && status !== "contacted" && status !== "done" && status !== "declined") return;
  const { dbAdminDomainRequest } = await import("@/lib/plus-db");
  await dbAdminDomainRequest(id, status);
  revalidatePath("/admin", "layout");
}

/** The plans' prices. Payments already made keep theirs. */
export async function adminSavePlusPriceAction(_prev: AdminFormState, form: FormData): Promise<AdminFormState> {
  const admin = await getAdmin();
  if (!admin || !isDbId(admin.id)) return { error: "Only Tikka admins can change prices." };
  const price = naira(form, "price");
  const pro = naira(form, "pro");
  if (!Number.isFinite(price) || price <= 0) return { error: "Enter a price above \u20a60." };
  if (!Number.isFinite(pro) || pro <= 0) return { error: "Enter a price above \u20a60 for Tikka Pro." };
  const quarter = naira(form, "quarter");
  if (!Number.isFinite(quarter) || quarter <= 0) return { error: "Enter a price above \u20a60 for 3 months." };
  const { createClient } = await import("@/lib/supabase/server");
  const sb = await createClient();
  const { error } = await sb.rpc("admin_save_plan_prices", { p_plus_kobo: Math.round(price * 100), p_pro_kobo: Math.round(pro * 100), p_pro_quarter_kobo: Math.round(quarter * 100) });
  if (error) return { error: "Couldn't save. Try again." };
  updateTag(PRICES_TAG);
  revalidatePath("/admin", "layout");
  return { savedAt: Date.now() };
}

/** The customer's fee (lib/fees.ts): on from now, or off. Links and bookings already made keep theirs. */
export async function adminCustomerFeeAction(_prev: AdminFormState, form: FormData): Promise<AdminFormState> {
  const admin = await getAdmin();
  if (!admin || !isDbId(admin.id)) return { error: "Only Tikka admins can change this." };
  const on = form.get("on") === "1";
  const { dbSetCustomerFee } = await import("@/lib/customer-fee-db");
  const state = await dbSetCustomerFee(on);
  if (!state) return { error: "Couldn't save. Try again." };
  revalidatePath("/admin", "layout");
  return { savedAt: Date.now() };
}

/** The December 2026 fee (3%, the owner chooses who pays): on from now for new links and bookings, or off. */
export async function adminFeeChoiceAction(_prev: AdminFormState, form: FormData): Promise<AdminFormState> {
  const admin = await getAdmin();
  if (!admin || !isDbId(admin.id)) return { error: "Only Tikka admins can change this." };
  const on = form.get("on") === "1";
  const { dbSetFeeChoice } = await import("@/lib/customer-fee-db");
  const state = await dbSetFeeChoice(on);
  if (!state) return { error: "Couldn't save. Try again." };
  revalidatePath("/admin", "layout");
  return { savedAt: Date.now() };
}

/** "Their Tikka link is in their bio": Tikka's team ticks it after looking (the pilot's third check). */
export async function adminBioLinkAction(businessId: string, on: boolean): Promise<void> {
  const admin = await getAdmin();
  if (!admin || !isDbId(admin.id)) return;
  const { dbSetBioLink } = await import("@/lib/pilot-db");
  await dbSetBioLink(businessId, on);
  revalidatePath("/admin", "layout");
}

/* ------------------------------------------------- partners */

/** Add a partner (id null) or change one (supabase/migrations/20261231320000_partners.sql). */
export async function adminSavePartnerAction(id: string | null, _prev: AdminFormState, form: FormData): Promise<AdminFormState> {
  const admin = await getAdmin();
  if (!admin || !isDbId(admin.id)) return { error: "Only Tikka admins can add partners." };
  const { normalizePartnerCode, suggestPartnerCode, PARTNER_ERRORS } = await import("@/lib/partners");
  const name = String(form.get("name") ?? "").trim();
  const phone = normalizeNgPhone(String(form.get("phone") ?? ""));
  if (!phone) return { error: PARTNER_ERRORS.phone };
  const typed = String(form.get("code") ?? "").trim();
  const code = typed ? normalizePartnerCode(typed) : suggestPartnerCode(name);
  if (!code) return { error: PARTNER_ERRORS.code };
  const { dbSavePartner } = await import("@/lib/partners-db");
  const err = await dbSavePartner(id, { name, phone, code, note: String(form.get("note") ?? "") });
  if (err) return { error: PARTNER_ERRORS[err] ?? "Couldn't save. Try again." };
  revalidatePath("/admin", "layout");
  return { savedAt: Date.now() };
}

/** Pause a partner's link (what they earned stays) or start it again. */
export async function adminPausePartnerAction(id: string, paused: boolean): Promise<void> {
  const admin = await getAdmin();
  if (!admin || !isDbId(admin.id)) return;
  const { dbPausePartner } = await import("@/lib/partners-db");
  await dbPausePartner(id, paused);
  revalidatePath("/admin", "layout");
}

/** Link a business the partner's link missed (by its page link or slug). */
export async function adminLinkPartnerBusinessAction(id: string, _prev: AdminFormState, form: FormData): Promise<AdminFormState> {
  const admin = await getAdmin();
  if (!admin || !isDbId(admin.id)) return { error: "Only Tikka admins can do this." };
  const { PARTNER_ERRORS } = await import("@/lib/partners");
  const slug = String(form.get("slug") ?? "").trim().toLowerCase().replace(/^https?:\/\//, "").replace(/^(www\.)?usetikka\.com\//, "").replace(/[/?#].*$/, "");
  if (!slug) return { error: PARTNER_ERRORS.no_business };
  const { dbLinkPartnerBusiness } = await import("@/lib/partners-db");
  const err = await dbLinkPartnerBusiness(id, slug);
  if (err) return { error: PARTNER_ERRORS[err] ?? "Couldn't save. Try again." };
  revalidatePath("/admin", "layout");
  return { savedAt: Date.now() };
}

/** Where Tikka pays a partner: their bank and account number. The name comes from the bank (Paystack)
 *  when the check can run; "remove" clears it. */
export async function adminSavePartnerBankAction(id: string, _prev: AdminFormState, form: FormData): Promise<AdminFormState> {
  const admin = await getAdmin();
  if (!admin || !isDbId(admin.id)) return { error: "Only Tikka admins can do this." };
  const { PARTNER_ERRORS } = await import("@/lib/partners");
  const { dbSavePartnerBank } = await import("@/lib/partners-db");
  if (form.get("remove")) {
    const err = await dbSavePartnerBank(id, null);
    if (err) return { error: PARTNER_ERRORS[err] ?? "Couldn't save. Try again." };
    revalidatePath("/admin", "layout");
    return { savedAt: Date.now() };
  }
  const number = String(form.get("number") ?? "").replace(/\D/g, "");
  if (!/^\d{10}$/.test(number)) return { error: PARTNER_ERRORS.number };
  const { listBanks, resolveAccount } = await import("@/lib/paystack");
  const code = String(form.get("bank") ?? "");
  const typed = String(form.get("bankName") ?? "").trim();
  const bank = paystackConfigured() ? (await listBanks().catch(() => [])).find((b) => b.code === code) : undefined;
  const name = bank?.name ?? typed;
  if (name.length < 2) return { error: PARTNER_ERRORS.bank };
  let accountName: string | undefined;
  if (bank) {
    try {
      const found = await resolveAccount(bank.code, number);
      if (found === null) return { error: PARTNER_ERRORS.no_account };
      accountName = found;
    } catch {
      // The check couldn't run: save it without the name, and the card says to check it before paying.
    }
  }
  const err = await dbSavePartnerBank(id, { code: bank?.code ?? "", name, number, accountName });
  if (err) return { error: PARTNER_ERRORS[err] ?? "Couldn't save. Try again." };
  revalidatePath("/admin", "layout");
  return { savedAt: Date.now() };
}

/** A payout Tikka sent a partner by hand. */
export async function adminPartnerPayoutAction(id: string, _prev: AdminFormState, form: FormData): Promise<AdminFormState> {
  const admin = await getAdmin();
  if (!admin || !isDbId(admin.id)) return { error: "Only Tikka admins can record payouts." };
  const { PARTNER_ERRORS } = await import("@/lib/partners");
  const amount = naira(form, "amount");
  if (!Number.isFinite(amount) || amount < 1) return { error: PARTNER_ERRORS.amount };
  const day = String(form.get("paidOn") ?? "");
  const { dbRecordPartnerPayout } = await import("@/lib/partners-db");
  const err = await dbRecordPartnerPayout(id, Math.round(amount * 100), /^\d{4}-\d{2}-\d{2}$/.test(day) ? day : null, String(form.get("note") ?? ""));
  if (err) return { error: PARTNER_ERRORS[err] ?? "Couldn't save. Try again." };
  revalidatePath("/admin", "layout");
  return { savedAt: Date.now() };
}

/* ------------------------------------------------- privacy requests */

export type PersonLookupState =
  | { step: "idle" }
  | { step: "error"; error: string; input?: string }
  | { step: "found"; phone: string; record: PersonRecord }
  | { step: "deleted"; phoneHint: string; counts: Record<string, number> };

/** Privacy requests (admin): what Tikka holds for a number. Posted, so the number never sits in an address. */
export async function adminLookupPersonAction(_prev: PersonLookupState, form: FormData): Promise<PersonLookupState> {
  const admin = await getAdmin();
  if (!admin) return { step: "error", error: "Admins only." };
  const input = String(form.get("phone") ?? "");
  const phone = requestPhone(input);
  if (!phone) return { step: "error", error: "Type the WhatsApp number, like 0803 123 4567 or +44 7700 900123.", input };
  const record = await adminPersonLookup(admin, phone);
  if (!record) return { step: "error", error: "Privacy requests work on real accounts, not the demo.", input };
  revalidatePath("/admin", "layout");
  return { step: "found", phone, record };
}

/** Deletes everything held for a number, once the admin ticks that the person asked. */
export async function adminForgetPersonAction(_prev: PersonLookupState, form: FormData): Promise<PersonLookupState> {
  const admin = await getAdmin();
  if (!admin) return { step: "error", error: "Admins only." };
  const phone = requestPhone(String(form.get("phone") ?? ""));
  if (!phone) return { step: "error", error: "That number doesn't look right." };
  if (form.get("asked") !== "on") return { step: "error", error: "Tick that the person asked for this first." };
  const counts = await adminForgetPerson(admin, phone);
  if (!counts) return { step: "error", error: "Privacy requests work on real accounts, not the demo." };
  revalidatePath("/admin", "layout");
  return { step: "deleted", phoneHint: `${phone.slice(0, 4)}•••${phone.slice(-4)}`, counts };
}

/* ------------------------------------------------------------ Paystack */

/** Starts Paystack checkout for a pending payment. The amount comes from the payment row, never the browser. */
export async function startPaystack(paymentId: string): Promise<{ ok: true; url: string } | { ok: false; error: string }> {
  const user = await getOwnerUser();
  if (!user) return { ok: false, error: "Only the business owner can pay for offers." };
  const payment = await getPayment(user, paymentId);
  if (!payment || payment.status !== "pending") return { ok: false, error: "This payment isn't waiting any more. Start again." };
  try {
    const site = process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000";
    const { authorizationUrl } = await initializeTransaction({
      email: user.email,
      amountKobo: payment.amountKobo,
      reference: payment.reference,
      callbackUrl: `${site}/app/pay/confirm?payment=${payment.id}`,
      metadata: { payment_id: payment.id, business_id: payment.businessId },
    });
    return { ok: true, url: authorizationUrl };
  } catch {
    return { ok: false, error: "Paystack didn't respond. Nothing was charged. Try again in a moment." };
  }
}

export type PaymentPoll = { status: "pending" | "paid" | "failed" | "abandoned"; next?: string };

/** The confirm page polls this; after 10 s it asks for the verify fallback. */
export async function pollPayment(paymentId: string, verify: boolean): Promise<PaymentPoll | null> {
  const user = await getOwnerUser();
  if (!user) return null;
  let payment = await getPayment(user, paymentId);
  if (!payment) return null;
  if (payment.status === "pending" && verify && paystackConfigured()) {
    try {
      const v = await verifyTransaction(payment.reference);
      if (v.status === "success") {
        if (isDbId(user.id)) await completeDbPayment(payment.reference, v.amountKobo);
        else await completeOwnerPayment(user, payment.reference, v.amountKobo, new Date());
      }
    } catch {}
    payment = await getPayment(user, paymentId);
    if (!payment) return null;
  }
  if (payment.status === "paid") revalidatePath("/app", "layout");
  return { status: payment.status, next: payment.status === "paid" ? afterPayment(payment) : undefined };
}

/* --------------------------------------------------------- add Tikkas */

export async function addTikkasAction(dropId: string, extra: number): Promise<AddTikkasResult> {
  const user = await getOwnerUser();
  if (!user) return { ok: false, error: "Only the owner can add Tikkas." };
  const r = await addTikkas(user, dropId, extra);
  if (r.ok) revalidatePath("/app", "layout");
  return r;
}

export async function deleteDraft(id: string): Promise<void> {
  const user = await getOwnerUser();
  if (!user || user.role !== "owner") return;
  await deleteDropDraft(user, id);
  revalidatePath("/app/drops");
}

/* ------------------------------------------------------------- redeem */

/** check_code: never uses the code (rule 5). Owners and staff. */
export async function checkCodeAction(code: string): Promise<CheckResult | { kind: "no_access" }> {
  const user = await getSessionUser();
  if (!user) return { kind: "no_access" };
  return checkCode(user, code);
}

/**
 * "Give more time": one extra week on one Tikka, once, never past 30 days from the claim. Owners
 * only (the database checks again). From Leads by the claim, or at the counter by the code.
 */
export async function giveMoreTimeAction(target: { claimId: string } | { code: string }): Promise<MoreTimeResult> {
  const user = await getOwnerUser();
  if (!user) return { kind: "unknown" };
  const r = await giveMoreTime(user, target).catch((): MoreTimeResult => ({ kind: "unknown" }));
  if (r.kind === "extended") revalidatePath("/app/leads");
  return r;
}

/**
 * "What did they spend?" after redeeming: add or fix the amount on a used Tikka, so the drop's
 * results count it. Owners only (the database checks again), within 30 days of the visit. From
 * Leads by the claim, or at the counter by the code. The browser sends naira; the server checks it.
 */
export async function setSpentAction(target: { claimId: string } | { code: string }, input: string): Promise<SpentResult> {
  const user = await getOwnerUser();
  if (!user) return { kind: "unknown" };
  const naira = parseNaira(input);
  if (naira === null) return { kind: "bad_amount" };
  const r = await setSpent(user, target, naira).catch((): SpentResult => ({ kind: "unknown" }));
  // Leads, Home and every drop's results add it up.
  if (r.kind === "saved") revalidatePath("/app", "layout");
  return r;
}

/** The WhatsApp check at the counter: the last 6 digits staff read off the customer's WhatsApp. Never uses the Tikka. */
export async function checkDigitsAction(code: string, digits: string): Promise<CheckResult | DigitsResult | { kind: "no_access" }> {
  const user = await getSessionUser();
  if (!user) return { kind: "no_access" };
  return checkWhatsappDigits(user, code, digits.replace(/\D/g, "").slice(0, 6));
}

/** `askReview`: a page claim, so Tikka can't send the WhatsApp thank-you; staff ask at the counter. */
export type ConfirmActionResult =
  | { ok: true; name: string; askReview?: boolean }
  | { ok: false; result: CheckResult | { kind: "needs_action" | "needs_whatsapp_check" | "used_by_this_whatsapp" | "no_access"; code?: string } };

export async function confirmRedemptionAction(
  code: string,
  billNaira: number | null,
  actionConfirmed: boolean,
  customerStatus?: "new" | "returning",
): Promise<ConfirmActionResult> {
  const user = await getSessionUser();
  if (!user) return { ok: false, result: { kind: "no_access" } };
  const input = {
    billKobo: billNaira && billNaira > 0 ? Math.round(billNaira * 100) : undefined,
    actionConfirmed,
    customerStatus: customerStatus === "returning" ? "returning" : customerStatus === "new" ? "new" : undefined,
  } as const;
  if (isDbId(user.id)) {
    const r = await confirmRedemptionDb(user, code, input);
    if (!r.ok) return { ok: false, result: r.result };
    // The thank-you (with the next-visit Tikka and the review link) leaves right away.
    after(() => processQueue(10).catch(() => {}));
    // The owner's loyalty card snapshot gets the stamp now, so their card, pass and receipt show it.
    if (user.role === "owner") after(() => refreshLoyaltyFor(user, code).catch(() => {}));
    revalidatePath("/app", "layout");
    return { ok: true, name: r.name, askReview: await dbRedeemedOnPage(code).catch(() => false) };
  }
  const r = await confirmRedemption(user, code, input);
  if (!r.ok) return { ok: false, result: r.result };
  revalidatePath("/app", "layout");
  return { ok: true, name: r.name };
}

/* --------------------------------------------------------------- team */

export type InviteState = { ok?: boolean; link?: string; email?: string; error?: string } | undefined;

export async function inviteStaffAction(_prev: InviteState, form: FormData): Promise<InviteState> {
  const user = await getOwnerUser();
  if (!user) return { error: "Only the owner can invite staff." };
  const r = await inviteStaff(user, String(form.get("email") ?? ""));
  if (!r.ok) return { error: r.error };
  revalidatePath("/app/settings/team");
  // DEMO: the invite email goes out with Supabase in M1; until then the owner shares the link.
  return { ok: true, email: r.invite.email, link: `/invite/${r.invite.token}` };
}

export async function cancelInviteAction(form: FormData): Promise<void> {
  const user = await getOwnerUser();
  if (!user) return;
  await cancelInvite(user, String(form.get("token") ?? ""));
  revalidatePath("/app/settings/team");
}

export async function removeStaffAction(form: FormData): Promise<void> {
  const user = await getOwnerUser();
  if (!user) return;
  await removeStaff(user, String(form.get("userId") ?? ""));
  revalidatePath("/app/settings/team");
}

/* ------------------------------------------------------------ reviews */

export async function reportReviewAction(id: string, reason: string): Promise<{ ok: boolean }> {
  const user = await getOwnerUser();
  if (!user) return { ok: false };
  const ok = await reportReview(user, id, reason.trim().slice(0, 200) || "No reason given");
  if (ok) revalidatePath("/app/reviews");
  return { ok };
}

/* ----------------------------------------------------- extend / end */

export async function extendDropAction(dropId: string, endsAtWat: string): Promise<{ ok: true } | { ok: false; error: string }> {
  const user = await getOwnerUser();
  if (!user) return { ok: false, error: "Only the owner can change an offer." };
  const r = await extendDrop(user, dropId, watToIso(endsAtWat));
  if (r.ok) revalidatePath("/app", "layout");
  return r;
}

export async function endDropEarlyAction(dropId: string): Promise<{ ok: true } | { ok: false; error: string }> {
  const user = await getOwnerUser();
  if (!user) return { ok: false, error: "Only the owner can change an offer." };
  const r = await endDropEarly(user, dropId);
  if (r.ok) revalidatePath("/app", "layout");
  return r;
}

/** Payments for a business (REVENUE_PLAN 5.7): on or off, and the most one payment can be (₦). */
/** Admin: an ID check's decision. Approve marks the business Verified with payments on at the limit set; Ask again needs a reason the owner sees. */
export async function adminReviewKycAction(id: string, form: FormData): Promise<void> {
  const admin = await getAdmin();
  if (!admin || !isDbId(id)) return;
  const approve = form.get("decision") === "approve";
  const limit = limitFromInput(String(form.get("limit") ?? ""));
  const note = String(form.get("note") ?? "").trim().slice(0, 200);
  const r = await dbReviewKyc(id, approve, approve ? null : note || null, approve ? limit : null);
  // The deposit they picked in setup starts now (if their bank account is in): tell them, after the response.
  if (r.depositsLive) after(() => sendDepositsLiveAlert(id));
  revalidatePath("/admin", "layout");
}

export async function adminSetPaymentsAction(id: string, form: FormData): Promise<void> {
  const admin = await getAdmin();
  if (!admin || !isDbId(id)) return;
  const enabled = form.get("enabled") === "on";
  const max = Math.round(Number(String(form.get("max") ?? "").replace(/[^\d.]/g, "")));
  await dbAdminSetPayments(id, enabled, max >= 100 && max <= 1_000_000 ? max * 100 : null);
  revalidatePath("/admin", "layout");
}

/** Admin: direct transfers for one business while the main switch is off (/admin/b/[slug]). */
export async function adminTransferTestAction(id: string, on: boolean): Promise<void> {
  const admin = await getAdmin();
  if (!admin || !isDbId(id)) return;
  await dbAdminSetTransferTest(id, on);
  revalidatePath("/admin", "layout");
}

/** The used Tikka's number (owners read their own claims) → the loyalty card snapshot. */
async function refreshLoyaltyFor(user: SessionUser, code: string): Promise<void> {
  const sb = await createSupabase();
  const clean = code.toUpperCase().replace(/[^A-Z0-9]/g, "");
  const { data } = await sb.from("claims").select("phone").eq("code", clean.length === 7 ? `${clean.slice(0, 2)}-${clean.slice(2)}` : clean).maybeSingle();
  const b = await getBusiness(user);
  if (data?.phone && b) await afterVisit(user, b, data.phone as string);
}

/** Direct transfers (docs/DIRECT_TRANSFERS.md): off until the lawyer has cleared the terms and privacy text. */
export async function adminDirectTransfersAction(_prev: AdminFormState, form: FormData): Promise<AdminFormState> {
  const admin = await getAdmin();
  if (!admin || !isDbId(admin.id)) return { error: "Only Tikka admins can change this." };
  const { createClient } = await import("@/lib/supabase/server");
  const sb = await createClient();
  const { error } = await sb.rpc("admin_set_direct_transfers", { p_on: form.get("on") === "1" });
  if (error) return { error: "Couldn't save. Try again." };
  revalidatePath("/admin", "layout");
  // The public pages' wording follows the switch (dbTransfersPublic()).
  updateTag(PRICES_TAG);
  return { savedAt: Date.now() };
}

/** CAC papers added after approval: Tikka admin looked at them (they leave To review). */
export async function adminCacSeenAction(_prev: AdminFormState, form: FormData): Promise<AdminFormState> {
  const admin = await getAdmin();
  if (!admin || !isDbId(admin.id)) return { error: "Only Tikka admins can do this." };
  const id = String(form.get("business") ?? "");
  if (!isDbId(id)) return { error: "We couldn't find that business." };
  const { dbCacSeen } = await import("@/lib/payouts-db");
  if (!(await dbCacSeen(id))) return { error: "Couldn't save. Try again." };
  revalidatePath("/admin", "layout");
  return { savedAt: Date.now() };
}

/** "Account checked": the bank's name for a new or changed account matches the owner or the business. */
export async function adminCheckAccountAction(_prev: AdminFormState, form: FormData): Promise<AdminFormState> {
  const admin = await getAdmin();
  if (!admin || !isDbId(admin.id)) return { error: "Only Tikka admins can check accounts." };
  const id = String(form.get("business") ?? "");
  if (!isDbId(id)) return { error: "We couldn't find that business." };
  const { createClient } = await import("@/lib/supabase/server");
  const sb = await createClient();
  const { data, error } = await sb.rpc("admin_check_account", { p_business: id });
  if (error || data !== "checked") return { error: "Couldn't save. Try again." };
  const { sendDepositsLiveAlert } = await import("@/lib/push");
  after(() => sendDepositsLiveAlert(id));
  revalidatePath("/admin", "layout");
  return { savedAt: Date.now() };
}
