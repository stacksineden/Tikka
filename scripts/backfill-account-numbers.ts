// Fills in the full account number for businesses set up before direct transfers (decision D5,
// docs/DIRECT_TRANSFERS.md §4.1). Tikka kept only the last 4 digits; Paystack's subaccount holds the
// whole number. For each payout with a subaccount of this key's mode and no full number:
//   1. ask Paystack for the subaccount (GET /subaccount/:code),
//   2. show the business, bank and the last 4 digits Paystack has against the ones on file,
//   3. with --apply only, save it through backfill_account_number() (checked, transfer first, cards kept).
//
//   pnpm jiti scripts/backfill-account-numbers.ts           look only (default)
//   pnpm jiti scripts/backfill-account-numbers.ts --apply   save, after the founder has seen the list
//
// Reads NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SECRET_KEY and PAYSTACK_SECRET_KEY from .env.local.
// Never prints a full account number.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createClient } from "@supabase/supabase-js";

function loadEnv(file: string) {
  try {
    for (const line of readFileSync(file, "utf8").split("\n")) {
      const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
      if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^["']|["']$/g, "");
    }
  } catch {
    // No file: use the environment as it is.
  }
}
loadEnv(join(__dirname, "..", ".env.local"));

const apply = process.argv.includes("--apply");
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.SUPABASE_SECRET_KEY;
const paystack = process.env.PAYSTACK_SECRET_KEY;
if (!url || !key || !paystack) {
  console.error("Needs NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SECRET_KEY and PAYSTACK_SECRET_KEY.");
  process.exit(1);
}
const mode = paystack.startsWith("sk_live_") ? "live" : "test";
const db = createClient(url, key, { auth: { persistSession: false } });

type Row = { business_id: string; bank_name: string; account_last4: string; subaccount_code: string; businesses: { name: string; slug: string } | null };

async function subaccountNumber(code: string): Promise<string | null> {
  const res = await fetch(`https://api.paystack.co/subaccount/${encodeURIComponent(code)}`, {
    headers: { Authorization: `Bearer ${paystack}` },
  });
  const json = (await res.json().catch(() => null)) as { status?: boolean; data?: { account_number?: string } } | null;
  const n = json?.data?.account_number ?? null;
  return json?.status && n && /^[0-9]{10}$/.test(n) ? n : null;
}

async function main() {
  const { data, error } = await db
    .from("business_payouts")
    .select("business_id, bank_name, account_last4, subaccount_code, businesses(name, slug)")
    .is("account_number", null)
    .not("subaccount_code", "is", null)
    .eq("paystack_mode", mode);
  if (error) throw error;
  const rows = (data ?? []) as unknown as Row[];
  console.log(`${rows.length} accounts without a full number (${mode} mode).${apply ? "" : " Looking only: add --apply to save."}\n`);

  let filled = 0;
  for (const r of rows) {
    const name = r.businesses?.name ?? r.business_id;
    const n = await subaccountNumber(r.subaccount_code).catch(() => null);
    if (!n) {
      console.log(`- ${name}: Paystack gave no number. The owner adds it on Get paid.`);
      continue;
    }
    const match = n.slice(-4) === r.account_last4;
    console.log(`- ${name} (${r.businesses?.slug ?? ""}): ${r.bank_name} ••••••${n.slice(-4)}${match ? "" : `, but Tikka has ••••${r.account_last4}: skipped`}`);
    if (!apply || !match) continue;
    const { data: out, error: e } = await db.rpc("backfill_account_number", { p_business: r.business_id, p_account_number: n });
    if (e) console.log(`  couldn't save: ${e.message}`);
    else if (out === "filled") filled++;
  }
  if (apply) console.log(`\nFilled ${filled}.`);
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
