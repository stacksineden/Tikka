import "server-only";

import { clientName } from "./client-name";
import type { Booking } from "./bookings";
import type { ExpenseKind, Ledger, PayMethod, Sale } from "./ledger";
import { adminClient } from "./supabase/admin";
import { laterFrom } from "./quote-parts";
import { createClient } from "./supabase/server";

// Sales and money for businesses in Supabase (supabase/migrations/20261209100000_sales_money.sql,
// docs/DB_MOVE.md step 4). Owners only; the database checks it. Amounts are kobo.

type Row = Record<string, unknown>;

/** A pay link paid online, shown as a sale paid by pay link (read from pay_links, never stored as one). */
export const PAY_LINK_SALE = "pl:";

function saleFrom(r: Row): Sale & { receiptToken?: string } {
  return {
    id: String(r.id),
    at: String(r.at),
    name: clientName(r.name),
    item: String(r.item),
    totalKobo: Number(r.total_kobo),
    payments: ((r.payments as Row[] | null) ?? []).map((p) => ({ at: String(p.at), kobo: Number(p.kobo), method: p.method as PayMethod })),
    bookingId: (r.booking_id as string | null) ?? undefined,
    phone: (r.phone as string | null) ?? undefined,
    receiptToken: (r.receipt_token as string | null) ?? undefined,
    packageId: (r.package_id as string | null) ?? undefined,
    packageUse: (r.package_use as string | null) ?? undefined,
    ...(r.team_job === true ? { teamJob: true } : {}),
    added: r.added_label ? { label: String(r.added_label), kobo: Number(r.added_kobo) } : undefined,
  };
}

/** get_ledger(): sales with their payments, expenses, regular costs, and paid pay links as sales. */
export async function dbGetLedger(businessId: string): Promise<Ledger & { receipts: Record<string, string> }> {
  const sb = await createClient();
  const { data, error } = await sb.rpc("get_ledger", { p_business: businessId });
  if (error || !data) return { sales: [], expenses: [], regular: [], receipts: {} };
  return ledgerFrom(data as Row);
}

/** counter_money(): typed at the counter and not recorded anywhere else. Throws, so a statement never leaves money out quietly. */
export async function dbCounterMoney(businessId: string): Promise<{ at: string; kobo: number; name: string }[]> {
  const sb = await createClient();
  const { data, error } = await sb.rpc("counter_money", { p_business: businessId });
  if (error) throw new Error("The counter's payments couldn't be read.");
  return ((data ?? []) as Row[]).map((r) => ({ at: String(r.at), kobo: Number(r.kobo), name: clientName(r.name) }));
}

/** The ledger as get_ledger() and money_alert_data() give it. */
export function ledgerFrom(r: Row): Ledger & { receipts: Record<string, string> } {
  const sales = ((r.sales as Row[] | null) ?? []).map(saleFrom);
  const links: Sale[] = ((r.pay_links as Row[] | null) ?? []).map((l) => ({
    id: PAY_LINK_SALE + String(l.id),
    at: String(l.paid_at),
    name: clientName(l.name),
    item: String(l.note ?? "Payment link"),
    totalKobo: Number(l.kobo),
    payments: [{ at: String(l.paid_at), kobo: Number(l.kobo), method: "pay_link" as const }],
    phone: (l.phone as string | null) ?? undefined,
    claimId: (l.claim_id as string | null) ?? undefined,
  }));
  return {
    sales: [...sales.map(({ receiptToken: _t, ...s }) => s), ...links].sort((a, b) => a.at.localeCompare(b.at)),
    expenses: ((r.expenses as Row[] | null) ?? []).map((e) => ({ id: String(e.id), at: String(e.at), kind: e.kind as ExpenseKind, kobo: Number(e.kobo), ...(e.pay_to ? { payTo: String(e.pay_to) } : {}) })),
    // Running ones, and stopped ones for the days before they were stopped.
    regular: [...((r.regular as Row[] | null) ?? []), ...((r.stopped as Row[] | null) ?? [])].map((x) => ({ id: String(x.id), kind: x.kind as ExpenseKind, kobo: Number(x.kobo), every: x.every as "week" | "month", from: String(x.from), ...(x.until ? { until: String(x.until) } : {}) })),
    receipts: Object.fromEntries(sales.filter((s) => s.receiptToken).map((s) => [s.id, s.receiptToken!])),
  };
}

/** record_sale(): returns the sale's id (the same one for a booking already settled). */
export async function dbRecordSale(
  businessId: string,
  input: { name: string; item: string; totalKobo: number; paidKobo: number; method: Exclude<PayMethod, "pay_link">; bookingId?: string; phone?: string },
): Promise<string | null> {
  const sb = await createClient();
  const { data, error } = await sb.rpc("record_sale", {
    p_business: businessId,
    p_name: input.name,
    p_item: input.item,
    p_total_kobo: input.totalKobo,
    p_paid_kobo: input.paidKobo,
    p_method: input.method,
    p_booking: input.bookingId ?? null,
    p_phone: input.phone ?? null,
  });
  return error || !data ? null : String(data);
}

/** set_customer_phone(): sales and pay links saved under this name without a number get it. Null when it failed. */
export async function dbSetCustomerPhone(businessId: string, name: string, phone: string): Promise<number | null> {
  const sb = await createClient();
  const { data, error } = await sb.rpc("set_customer_phone", { p_business: businessId, p_name: name, p_phone: phone });
  return error || data == null ? null : Number(data);
}

export async function dbPayBalance(businessId: string, saleId: string, kobo: number, method: Exclude<PayMethod, "pay_link">): Promise<boolean> {
  const sb = await createClient();
  const { data, error } = await sb.rpc("pay_balance", { p_business: businessId, p_sale: saleId, p_kobo: kobo, p_method: method });
  return !error && data === true;
}

export async function dbAddExpense(businessId: string, kind: ExpenseKind, kobo: number, every?: "week" | "month", day?: string): Promise<boolean> {
  const sb = await createClient();
  const { data, error } = await sb.rpc("add_expense", { p_business: businessId, p_kind: kind, p_kobo: kobo, p_every: every ?? null, p_day: day ?? null });
  return !error && data === true;
}

/** note_sale_added(): what a booked customer added on the day, already in the sale's total. */
export async function dbNoteSaleAdded(businessId: string, saleId: string, label: string, kobo: number): Promise<boolean> {
  const sb = await createClient();
  const { data, error } = await sb.rpc("note_sale_added", { p_business: businessId, p_sale: saleId, p_label: label, p_kobo: kobo });
  return !error && data === true;
}

/** remove_expense(): something spent, taken back (owners only). */
export async function dbRemoveExpense(businessId: string, expenseId: string): Promise<boolean> {
  const sb = await createClient();
  const { data, error } = await sb.rpc("remove_expense", { p_business: businessId, p_expense: expenseId });
  return !error && data === true;
}

/** edit_expense() / edit_regular_cost(): the amount, what it was for and (once) the day, changed in place (owners only). */
export async function dbEditExpense(businessId: string, kind: "once" | "regular", id: string, what: ExpenseKind, kobo: number, day?: string): Promise<boolean> {
  const sb = await createClient();
  const { data, error } = await sb.rpc(kind === "once" ? "edit_expense" : "edit_regular_cost", {
    p_business: businessId,
    ...(kind === "once" ? { p_expense: id, p_day: day ?? null } : { p_cost: id }),
    p_kind: what,
    p_kobo: kobo,
  });
  return !error && data === true;
}

/** stop_regular_cost(): a regular cost no longer counted (owners only). */
export async function dbStopRegularCost(businessId: string, costId: string): Promise<boolean> {
  const sb = await createClient();
  const { data, error } = await sb.rpc("stop_regular_cost", { p_business: businessId, p_cost: costId });
  return !error && data === true;
}

/** receipt_for(): the sale's receipt link, the same every time. */
export async function dbReceiptFor(businessId: string, saleId: string): Promise<string | null> {
  const sb = await createClient();
  const { data, error } = await sb.rpc("receipt_for", { p_business: businessId, p_sale: saleId });
  return error || !data ? null : String(data);
}

/** receipt_page(): what a receipt shows, by its link. Server only; never the number or address. */
export async function dbReceiptPage(token: string): Promise<{ businessSlug: string; n: number; sale: Sale; booking: Booking | null } | null> {
  if (!/^rc-[A-Za-z0-9_-]{12}$/.test(token)) return null;
  const { data, error } = await adminClient().rpc("receipt_page", { p_token: token });
  if (error || !data) return null;
  const r = data as Row;
  const b = r.booking as Row | null;
  return {
    businessSlug: String(r.business_slug),
    n: Number(r.n ?? 1),
    sale: saleFrom(r.sale as Row),
    booking: b
      ? {
          id: String(b.id),
          service: String(b.service),
          minutes: Number(b.minutes),
          startsAt: String(b.starts_at),
          endsAt: String(b.ends_at),
          firstName: String(b.first_name),
          source: b.source as Booking["source"],
          status: b.status as Booking["status"],
          code: String(b.code),
          moved: false,
          createdAt: String(b.created_at),
          depositPaidKobo: b.deposit_paid_kobo == null ? undefined : Number(b.deposit_paid_kobo),
          depositPaidAt: (b.deposit_paid_at as string | null) ?? undefined,
          depositMethod: (b.deposit_method as Booking["depositMethod"] | null) ?? undefined,
          laterPayments: laterFrom(b.later_payments),
          depositCounts: b.deposit_counts == null ? undefined : b.deposit_counts === true,
          priceKobo: b.price_kobo == null ? undefined : Number(b.price_kobo),
          priceKind: (b.price_kind as Booking["priceKind"]) ?? undefined,
          detail: (b.detail as string | null) ?? undefined,
        }
      : null,
  };
}

/** set_sale_total(): 'saved', or 'below_paid', 'bad_amount', 'not_found'. */
export async function dbSetSaleTotal(businessId: string, saleId: string, kobo: number): Promise<string> {
  const sb = await createClient();
  const { data, error } = await sb.rpc("set_sale_total", { p_business: businessId, p_sale: saleId, p_total_kobo: kobo });
  return error || !data ? "error" : String(data);
}

/** remove_sale(): 'removed', or 'has_payments', 'not_found'. */
export async function dbRemoveSale(businessId: string, saleId: string): Promise<string> {
  const sb = await createClient();
  const { data, error } = await sb.rpc("remove_sale", { p_business: businessId, p_sale: saleId });
  return error || !data ? "error" : String(data);
}

/** attach_sale_to_booking(): 'saved', or 'not_found', 'settled', 'other_person', 'other_day'. */
export async function dbAttachSale(businessId: string, saleId: string, bookingId: string): Promise<string> {
  const sb = await createClient();
  const { data, error } = await sb.rpc("attach_sale_to_booking", { p_business: businessId, p_sale: saleId, p_booking: bookingId });
  return error || !data ? "error" : String(data);
}

/** add_to_sale(): 'saved', or 'bad_item', 'bad_amount', 'not_found'. */
export async function dbAddToSale(businessId: string, saleId: string, item: string, kobo: number): Promise<string> {
  const sb = await createClient();
  const { data, error } = await sb.rpc("add_to_sale", { p_business: businessId, p_sale: saleId, p_item: item, p_kobo: kobo });
  return error || !data ? "error" : String(data);
}
