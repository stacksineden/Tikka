import "server-only";

import { createHmac, timingSafeEqual } from "node:crypto";
import { logPaymentTry } from "./payment-tries";

// Paystack for drop payments (TECH_PLAN §11). Server-side only: the secret key never reaches
// the browser, and amounts always come from the drop_payments row, never from a request.

const API = "https://api.paystack.co";

function secret(): string | undefined {
  return process.env.PAYSTACK_SECRET_KEY || undefined;
}

/** Which Paystack world the key belongs to: test and live subaccounts don't see each other. */
export function paystackMode(): "test" | "live" | null {
  const k = secret();
  return !k ? null : k.startsWith("sk_live_") ? "live" : "test";
}

/** Until the keys are added, the pay page shows the demo checkout instead. */
export function paystackConfigured(): boolean {
  return Boolean(secret());
}

/** x-paystack-signature: HMAC-SHA512 of the raw body with the secret key. */
export function verifySignature(
  rawBody: string,
  signature: string | null,
  key = secret(),
): boolean {
  if (!key || !signature) return false;
  const expected = createHmac("sha512", key).update(rawBody).digest("hex");
  const a = Buffer.from(expected, "utf8");
  const b = Buffer.from(signature, "utf8");
  return a.length === b.length && timingSafeEqual(a, b);
}

async function call<T>(path: string, init?: RequestInit): Promise<T> {
  const key = secret();
  if (!key) throw new Error("Paystack isn't configured");
  const res = await fetch(`${API}${path}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${key}`,
      "Content-Type": "application/json",
      ...init?.headers,
    },
    cache: "no-store",
  });
  const json = (await res.json()) as {
    status: boolean;
    message: string;
    data: T;
  };
  if (!res.ok || !json.status)
    throw new Error(json.message || `Paystack ${res.status}`);
  return json.data;
}

/** Starts a checkout for card or bank transfer. Returns the page to send the owner to. */
export async function initializeTransaction(input: {
  email: string;
  amountKobo: number;
  reference: string;
  callbackUrl: string;
  metadata: Record<string, string>;
}): Promise<{ authorizationUrl: string }> {
  const data = await logged(input, () =>
    call<{ authorization_url: string }>("/transaction/initialize", {
      method: "POST",
      body: JSON.stringify({
        email: input.email,
        amount: input.amountKobo,
        currency: "NGN",
        reference: input.reference,
        callback_url: input.callbackUrl,
        channels: ["card", "bank_transfer"],
        metadata: input.metadata,
      }),
    }),
  );
  return { authorizationUrl: data.authorization_url };
}

/** Every checkout start goes in the payment log (lib/payment-tries.ts), accepted or refused with Paystack's words. */
async function logged<T>(
  input: { reference: string; amountKobo: number; email: string },
  start: () => Promise<T>,
): Promise<T> {
  try {
    const data = await start();
    await logPaymentTry({
      reference: input.reference,
      mode: paystackMode(),
      amountKobo: input.amountKobo,
      email: input.email,
      ok: true,
    });
    return data;
  } catch (e) {
    await logPaymentTry({
      reference: input.reference,
      mode: paystackMode(),
      amountKobo: input.amountKobo,
      email: input.email,
      ok: false,
      message: e instanceof Error ? e.message : String(e),
    });
    throw e;
  }
}

/** Everything Paystack says about a try, for the payment log: its status, own words, channel and the customer's steps. */
export async function verifyDetail(
  reference: string,
): Promise<{
  status: string;
  message: string | null;
  channel: string | null;
  attempts: number | null;
  errors: number | null;
  history: unknown;
}> {
  const data = await call<{
    status: string;
    gateway_response?: string | null;
    channel?: string | null;
    log?: { attempts?: number; errors?: number; history?: unknown } | null;
  }>(`/transaction/verify/${encodeURIComponent(reference)}`);
  return {
    status: data.status,
    message: data.gateway_response ?? null,
    channel: data.channel ?? null,
    attempts: data.log?.attempts ?? null,
    errors: data.log?.errors ?? null,
    history: data.log?.history ?? null,
  };
}

/** The verify fallback: what Paystack says happened to a reference. */
export async function verifyTransaction(
  reference: string,
): Promise<{ status: string; amountKobo: number }> {
  const data = await call<{ status: string; amount: number }>(
    `/transaction/verify/${encodeURIComponent(reference)}`,
  );
  return { status: data.status, amountKobo: data.amount };
}

/* ------------------------------------------------- Get paid (REVENUE_PLAN 5.3) */

export interface Bank {
  code: string;
  name: string;
}

let banksCache: { at: number; banks: Bank[] } | null = null;

/** Nigerian banks that can receive payouts. Cached for a day. */
export async function listBanks(): Promise<Bank[]> {
  if (banksCache && Date.now() - banksCache.at < 86_400_000)
    return banksCache.banks;
  const data = await call<
    {
      code: string;
      name: string;
      active: boolean;
      is_deleted: boolean | null;
      currency: string;
    }[]
  >("/bank?country=nigeria&currency=NGN&perPage=200");
  const seen = new Set<string>();
  const banks = data
    .filter(
      (b) =>
        b.active &&
        !b.is_deleted &&
        b.currency === "NGN" &&
        !seen.has(b.code) &&
        seen.add(b.code),
    )
    .map((b) => ({ code: b.code, name: b.name }))
    .sort((a, b) => a.name.localeCompare(b.name));
  banksCache = { at: Date.now(), banks };
  return banks;
}

/**
 * The name on a bank account, from the bank (Paystack's Resolve Account Number; free).
 * `null` when the bank says there's no such account; throws when the check itself couldn't run.
 */
export async function resolveAccount(
  bankCode: string,
  accountNumber: string,
): Promise<string | null> {
  const key = secret();
  if (!key) throw new Error("Paystack isn't configured");
  const res = await fetch(
    `${API}/bank/resolve?account_number=${encodeURIComponent(accountNumber)}&bank_code=${encodeURIComponent(bankCode)}`,
    {
      headers: { Authorization: `Bearer ${key}` },
      cache: "no-store",
    },
  );
  const json = (await res.json().catch(() => null)) as {
    status: boolean;
    message?: string;
    data?: { account_name: string };
  } | null;
  if (json?.status && json.data?.account_name) return json.data.account_name;
  // 422/400: the bank couldn't find it. Anything else: the check didn't run.
  if (res.status === 422 || res.status === 400) return null;
  throw new Error(json?.message || `Paystack ${res.status}`);
}

/**
 * A subaccount for the business's account: payments split to it pay out to that bank the next
 * working day; `percentage_charge` is the share kept by Tikka's main account (1%).
 */
export async function createSubaccount(input: {
  businessName: string;
  bankCode: string;
  accountNumber: string;
}): Promise<{ code: string; accountName: string }> {
  const data = await call<{ subaccount_code: string; account_name?: string }>(
    "/subaccount",
    {
      method: "POST",
      body: JSON.stringify({
        business_name: input.businessName.slice(0, 100),
        settlement_bank: input.bankCode,
        bank_code: input.bankCode,
        account_number: input.accountNumber,
        percentage_charge: 1,
        description: "Tikka business",
      }),
    },
  );
  return { code: data.subaccount_code, accountName: data.account_name ?? "" };
}

/** Switches an old subaccount off (a changed or removed account). Never throws. */
export async function deactivateSubaccount(code: string): Promise<void> {
  try {
    await call(`/subaccount/${encodeURIComponent(code)}`, {
      method: "PUT",
      body: JSON.stringify({ active: false }),
    });
  } catch {
    // Nothing is split to it any more; switching it off is tidiness.
  }
}

/* ------------------------------------------------- Pay links (REVENUE_PLAN 5.3) */

/**
 * A checkout split with the business's subaccount: Tikka's main account keeps `tikkaKobo`, the
 * subaccount gets the rest. With the customer's fee (lib/fees.ts) `amountKobo` is the business's amount
 * plus the fee, `tikkaKobo` is the fee and `bearer` is "account": Paystack's fee comes out of Tikka's
 * share, so the business receives exactly its amount. Without it (the old 1%), `bearer` is
 * "subaccount" and the business pays Paystack's fee.
 */
export async function initializeSplitTransaction(input: {
  email: string;
  amountKobo: number;
  tikkaKobo: number;
  subaccount: string;
  /** Who pays Paystack's fee: Tikka ("account", with the customer's fee) or the business. */
  bearer: "account" | "subaccount";
  reference: string;
  callbackUrl: string;
  metadata: Record<string, string>;
}): Promise<{ authorizationUrl: string }> {
  const data = await logged(input, () =>
    call<{ authorization_url: string }>("/transaction/initialize", {
      method: "POST",
      body: JSON.stringify({
        email: input.email,
        amount: input.amountKobo,
        currency: "NGN",
        reference: input.reference,
        callback_url: input.callbackUrl,
        subaccount: input.subaccount,
        // Capped at ₦8,000 a month per business (lib/fees.ts), so it can be 0: that overrides the
        // subaccount's 1% percentage_charge. Try a ₦0 split in Paystack's test mode before relying on it.
        transaction_charge: input.tikkaKobo,
        bearer: input.bearer,
        channels: ["card", "bank_transfer", "ussd"],
        metadata: input.metadata,
      }),
    }),
  );
  return { authorizationUrl: data.authorization_url };
}

/** What Paystack says about a payment: status, amount, its fee and the payer's email. */
export async function verifyPayment(
  reference: string,
): Promise<{
  status: string;
  amountKobo: number;
  feeKobo: number;
  email: string | null;
}> {
  const data = await call<{
    status: string;
    amount: number;
    fees: number | null;
    customer?: { email?: string };
  }>(`/transaction/verify/${encodeURIComponent(reference)}`);
  return {
    status: data.status,
    amountKobo: data.amount,
    feeKobo: data.fees ?? 0,
    email: data.customer?.email ?? null,
  };
}
