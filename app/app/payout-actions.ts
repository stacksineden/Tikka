"use server";

import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { headers } from "next/headers";
import { getBusiness, isDbId } from "@/lib/data";
import { createSubaccount, deactivateSubaccount, listBanks, paystackConfigured, paystackMode, resolveAccount, type Bank } from "@/lib/paystack";
import { bankOpen, dbAddCacPapers, dbNoteDepositsLive, dbPayoutState, dbRemovePayout, dbSavePayout, dbSetPayMethod, dbSubmitKyc } from "@/lib/payouts-db";
import { sendDepositsLiveAlert } from "@/lib/push";
import { cacNumber, ID_TYPES, REGISTERED, type IdType, type Registered } from "@/lib/kyc";
import { tooMany } from "@/lib/rate-limit";
import { demoAllowed, getOwnerUser } from "@/lib/session";

// Get paid (REVENUE_PLAN 5.3, docs/DIRECT_TRANSFERS.md): the owner adds the bank account payments go
// to. The account name always comes from the bank through Paystack, never from the browser. Tikka
// keeps the full number, because customers paying by transfer need it; a Paystack subaccount is made
// too for cards (required while direct transfers are off). The database checks the owner and that
// payments are open for the business again.

const ACCOUNT = /^\d{10}$/;

async function owned() {
  const user = await getOwnerUser();
  const business = user ? await getBusiness(user) : null;
  if (!user || !business || !isDbId(business.id)) return null;
  const state = await dbPayoutState(business.id);
  return state ? { user, business, state } : null;
}

export async function banksAction(): Promise<Bank[]> {
  if (!paystackConfigured() || !(await owned())) return [];
  try {
    return await listBanks();
  } catch {
    return [];
  }
}

export type CheckResult = { kind: "found"; name: string } | { kind: "not_found" | "cant_check" | "bad_number" | "closed" | "slow_down" };

/** Step 1: the name on the account, from the bank. */
export async function checkAccountAction(bankCode: string, accountNumber: string): Promise<CheckResult> {
  const o = await owned();
  if (!o || !bankOpen(o.state) || !paystackConfigured()) return { kind: "closed" };
  const number = String(accountNumber ?? "").replace(/\D/g, "");
  if (!ACCOUNT.test(number) || typeof bankCode !== "string" || !bankCode) return { kind: "bad_number" };
  if (await tooMany({ headers: await headers() }, "resolve_account", o.business.id)) return { kind: "slow_down" };
  try {
    const name = await resolveAccount(bankCode, number);
    return name ? { kind: "found", name } : { kind: "not_found" };
  } catch {
    return { kind: "cant_check" };
  }
}

export type SaveResult = { kind: "saved"; name: string; needsCheck: boolean } | { kind: "closed" | "bad_number" | "not_found" | "failed" | "slow_down" };

/** Step 2: "Yes, this is my account". Creates the Paystack subaccount and saves it. */
export async function savePayoutAction(bankCode: string, accountNumber: string): Promise<SaveResult> {
  const o = await owned();
  if (!o || !bankOpen(o.state) || !paystackConfigured()) return { kind: "closed" };
  const number = String(accountNumber ?? "").replace(/\D/g, "");
  if (!ACCOUNT.test(number)) return { kind: "bad_number" };
  if (await tooMany({ headers: await headers() }, "resolve_account", o.business.id)) return { kind: "slow_down" };
  const bank = (await listBanks().catch(() => [])).find((b) => b.code === bankCode);
  if (!bank) return { kind: "bad_number" };

  // The name again, from the bank: what the browser showed is never trusted.
  let resolved: string | null = null;
  try {
    resolved = await resolveAccount(bank.code, number);
    if (resolved === null) return { kind: "not_found" };
  } catch {
    // The check couldn't run (it may not be available on this Paystack account): creating the
    // subaccount resolves the name too, and the owner sees it before any money moves.
  }
  // With transfers on, customers pay into this account directly, so a subaccount (for cards) is a
  // bonus: if Paystack can't make one now, the account is still saved. With them off it's required.
  let sub: { code: string; accountName: string } | null = null;
  try {
    sub = await createSubaccount({ businessName: o.business.name, bankCode: bank.code, accountNumber: number });
  } catch {
    if (!o.state.transfer.on) return { kind: "failed" };
  }
  // A transfer goes to the name the bank gave: never save one the bank didn't confirm.
  if (!resolved && !sub?.accountName && o.state.transfer.on) return { kind: "failed" };
  const name = (resolved || sub?.accountName || "").trim();
  const saved = await dbSavePayout({
    businessId: o.business.id,
    userId: o.user.id,
    bankCode: bank.code,
    bankName: bank.name,
    accountNumber: number,
    accountName: name || "Name not shown by the bank",
    subaccount: sub?.code ?? null,
    // Test and live subaccounts live in separate worlds at Paystack: remember which this is.
    mode: sub ? (paystackMode() ?? "test") : null,
  });
  if (saved.kind !== "saved") {
    if (sub) await deactivateSubaccount(sub.code);
    return { kind: saved.kind === "error" ? "failed" : "closed" };
  }
  // The old subaccount goes when a new one replaced it, or the account changed (it pays elsewhere).
  if (saved.replaced && saved.replaced !== sub?.code && (sub || saved.changed)) await deactivateSubaccount(saved.replaced);
  // Approved before the bank account came in: the deposit picked in setup starts now. Tell them once.
  const businessId = o.business.id;
  if (await dbNoteDepositsLive(businessId)) after(() => sendDepositsLiveAlert(businessId));
  revalidatePath("/app/settings/get-paid");
  revalidatePath("/app/settings");
  return { kind: "saved", name, needsCheck: saved.needsCheck === true };
}

/** Take cards too (Paystack, card fees) or transfers only. */
export async function setPayMethodAction(cards: boolean): Promise<{ ok: boolean }> {
  const o = await owned();
  if (!o) return { ok: false };
  const ok = await dbSetPayMethod(o.business.id, cards ? "both" : "transfer");
  revalidatePath("/app/settings/get-paid");
  return { ok };
}

/** Removes the account; its subaccount is switched off at Paystack. */
export async function removePayoutAction(): Promise<{ ok: boolean }> {
  const o = await owned();
  if (!o) return { ok: false };
  const code = await dbRemovePayout(o.business.id).catch(() => null);
  if (code) await deactivateSubaccount(code);
  revalidatePath("/app/settings/get-paid");
  revalidatePath("/app/settings");
  return { ok: true };
}

export type KycResult = { kind: "submitted" } | { kind: "bad" | "missing_file" | "already_verified" | "closed" | "failed"; message?: string };

/** The owner's ID (and CAC papers if registered). The photos are already in their own private folder. */
export async function submitKycAction(input: { idType: string; idName: string; idPhoto: string; registered: string; cacNumber?: string; cacPhoto?: string }): Promise<KycResult> {
  const o = await owned();
  if (!o) return { kind: "closed" };
  const idType = ID_TYPES.find((t) => t.id === input.idType)?.id as IdType | undefined;
  const registered = REGISTERED.find((r) => r.id === input.registered)?.id as Registered | undefined;
  const name = String(input.idName ?? "").trim().replace(/\s+/g, " ").slice(0, 120);
  if (!idType || !registered || name.length < 3 || !input.idPhoto) return { kind: "bad", message: "Fill in every step first." };
  const cac = registered === "no" ? null : cacNumber(registered, String(input.cacNumber ?? ""));
  if (registered !== "no" && (!cac || !input.cacPhoto)) return { kind: "bad", message: "Add your CAC number and certificate, or pick Not registered yet." };
  const kind = await dbSubmitKyc({
    businessId: o.business.id,
    idType,
    idName: name,
    idPhoto: input.idPhoto,
    registered,
    cacNumber: cac,
    cacPhoto: registered === "no" ? null : (input.cacPhoto ?? null),
  });
  revalidatePath("/app/settings/get-paid");
  revalidatePath("/app");
  if (kind === "submitted") return { kind };
  if (kind === "missing_file" || kind === "already_verified") return { kind };
  return { kind: kind === "error" ? "failed" : "closed" };
}

/** CAC papers, added later on Get paid: the BN or RC number and the certificate. The ID check stays as it is. */
export async function addCacAction(input: { registered: string; cacNumber: string; cacPhoto: string }): Promise<{ ok: true } | { ok: false; error: string }> {
  const o = await owned();
  if (!o) return { ok: false, error: "Only the owner can add these." };
  const type = input.registered === "bn" || input.registered === "rc" ? input.registered : null;
  if (!type) return { ok: false, error: "Pick business name (BN) or company (RC)." };
  const num = cacNumber(type, String(input.cacNumber ?? ""));
  if (!num) return { ok: false, error: `Type your ${type.toUpperCase()} number, like ${type.toUpperCase()} 1234567.` };
  if (!input.cacPhoto) return { ok: false, error: "Add a photo of your CAC certificate." };
  const kind = await dbAddCacPapers(o.business.id, type, num, input.cacPhoto);
  revalidatePath("/app/settings/get-paid");
  if (kind === "added") return { ok: true };
  const why: Record<string, string> = {
    bad_number: `Check your ${type.toUpperCase()} number and try again.`,
    missing_file: "The certificate photo didn't upload. Add it again.",
    already_added: "Your CAC papers are already with us. To change them, message Tikka on WhatsApp.",
    no_id: "Send your ID first.",
  };
  return { ok: false, error: why[kind] ?? "Couldn't save. Try again." };
}

/**
 * DEMO (development only): the demo setup asks Paystack for the real bank list and the real account
 * name, so an owner's journey can be tried with a real account. Nothing is saved.
 */
export async function demoBanksAction(): Promise<Bank[]> {
  const user = await getOwnerUser();
  if (!demoAllowed || !user || isDbId(user.id) || !paystackConfigured()) return [];
  return listBanks().catch(() => []);
}

export async function demoCheckAccountAction(bankCode: string, accountNumber: string): Promise<CheckResult> {
  const user = await getOwnerUser();
  if (!demoAllowed || !user || isDbId(user.id) || !paystackConfigured()) return { kind: "cant_check" };
  const number = String(accountNumber ?? "").replace(/\D/g, "");
  if (!ACCOUNT.test(number) || typeof bankCode !== "string" || !bankCode) return { kind: "bad_number" };
  try {
    const name = await resolveAccount(bankCode, number);
    return name ? { kind: "found", name } : { kind: "not_found" };
  } catch {
    return { kind: "cant_check" };
  }
}
