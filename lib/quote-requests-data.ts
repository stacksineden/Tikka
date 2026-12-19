import "server-only";

// Get a quote's data (lib/quote-requests.ts has the rules). The bride asks from the business page
// (request_quote(), server only, through /api/quote/request); the owner sees her request on Quotes
// (my_quote_requests(), owner only, with her number) and answers it with a quote or Done
// (close_quote_request(), reopen_quote_request()). The demo keeps requests in memory.

import { randomBytes } from "node:crypto";
import { connection } from "next/server";
import { getBusinessBySlug, isDbId } from "./data";
import { demoAllowed } from "./session";
import { requestProblem, type QuoteRequest, type QuoteRequestInput, type QuoteRequestProblem } from "./quote-requests";
import { adminClient } from "./supabase/admin";
import { createClient } from "./supabase/server";
import type { Business, SessionUser } from "./types";

type Owner = Pick<SessionUser, "id" | "role">;

interface DemoRequest extends QuoteRequest {
  ownerId: string;
  closedAt?: string;
  quoteId?: string;
}

const demo: Map<string, DemoRequest> = ((globalThis as { __tikkaQuoteRequests?: Map<string, DemoRequest> }).__tikkaQuoteRequests ??= new Map());

export type RequestResult = { kind: "sent"; id: string; again: boolean; live: boolean } | { kind: QuoteRequestProblem | "error" };

/** The bride asks. The number is already +234… (the route checks it). */
export async function requestQuote(slug: string, input: QuoteRequestInput): Promise<RequestResult> {
  const problem = requestProblem(input, new Date());
  if (problem) return { kind: problem };
  const found = await getBusinessBySlug(slug);
  if (!found) return { kind: "not_found" };
  const service = found.business.services.find((s) => s.quote && s.name === input.service);
  if (!service) return { kind: "not_found" };
  if (!isDbId(found.ownerId)) {
    if (!demoAllowed) return { kind: "not_found" };
    const open = [...demo.values()].filter((r) => r.ownerId === found.ownerId && r.phone === input.phone && !r.closedAt);
    const same = open.find((r) => r.service === service.name);
    const fields = { firstName: input.firstName.trim(), day: input.day || undefined, place: input.place?.trim() || undefined, people: input.people, note: input.note?.trim() || undefined, createdAt: new Date().toISOString() };
    if (same) {
      Object.assign(same, fields);
      return { kind: "sent", id: same.id, again: true, live: false };
    }
    if (open.length >= 3) return { kind: "too_many" };
    const id = `qr_${randomBytes(6).toString("hex")}`;
    demo.set(id, { id, ownerId: found.ownerId, service: service.name, phone: input.phone, ...fields });
    return { kind: "sent", id, again: false, live: false };
  }
  const { data, error } = await adminClient().rpc("request_quote", {
    p_business: found.business.id,
    p_data: {
      service: service.name, first_name: input.firstName, phone: input.phone, day: input.day ?? "", place: input.place ?? "",
      people: input.people ?? "", note: input.note ?? "",
    },
  });
  if (error || !data) return { kind: "error" };
  const r = data as { ok?: boolean; id?: string; again?: boolean; problem?: QuoteRequestProblem };
  if (!r.ok || !r.id) return { kind: r.problem ?? "error" };
  return { kind: "sent", id: r.id, again: !!r.again, live: true };
}

interface RequestRow {
  id: string;
  service: string;
  first_name: string;
  phone: string;
  day: string | null;
  place: string | null;
  people: number | null;
  note: string | null;
  created_at: string;
}

/** The owner's open requests, newest first. Owners only. */
export async function getQuoteRequests(user: Owner, b: Pick<Business, "id">): Promise<QuoteRequest[]> {
  if (user.role !== "owner") return [];
  if (!isDbId(b.id)) {
    await connection();
    const since = Date.now() - 60 * 86_400_000;
    return [...demo.values()]
      .filter((r) => r.ownerId === user.id && !r.closedAt && Date.parse(r.createdAt) > since)
      .sort((x, y) => y.createdAt.localeCompare(x.createdAt))
      .map((r) => ({ id: r.id, service: r.service, firstName: r.firstName, phone: r.phone, day: r.day, place: r.place, people: r.people, note: r.note, createdAt: r.createdAt }));
  }
  const sb = await createClient();
  const { data, error } = await sb.rpc("my_quote_requests", { p_business: b.id });
  if (error || !Array.isArray(data)) return [];
  return (data as RequestRow[]).map((r) => ({
    id: r.id, service: r.service, firstName: r.first_name, phone: r.phone, day: r.day ?? undefined, place: r.place ?? undefined,
    people: r.people ?? undefined, note: r.note ?? undefined, createdAt: r.created_at,
  }));
}

export async function getQuoteRequest(user: Owner, b: Pick<Business, "id">, id: string): Promise<QuoteRequest | null> {
  return (await getQuoteRequests(user, b)).find((r) => r.id === id) ?? null;
}

/** Done (no quote), or answered with the quote just saved. */
export async function closeQuoteRequest(user: Owner, b: Pick<Business, "id">, id: string, quoteId?: string): Promise<boolean> {
  if (user.role !== "owner") return false;
  if (!isDbId(b.id)) {
    const r = demo.get(id);
    if (!r || r.ownerId !== user.id) return false;
    r.closedAt = new Date().toISOString();
    if (quoteId) r.quoteId = quoteId;
    return true;
  }
  const sb = await createClient();
  const { error } = await sb.rpc("close_quote_request", { p_request: id, p_quote: quoteId ?? null });
  return !error;
}

/** Undo Done. */
export async function reopenQuoteRequest(user: Owner, b: Pick<Business, "id">, id: string): Promise<boolean> {
  if (user.role !== "owner") return false;
  if (!isDbId(b.id)) {
    const r = demo.get(id);
    if (!r || r.ownerId !== user.id || r.quoteId) return false;
    r.closedAt = undefined;
    return true;
  }
  const sb = await createClient();
  const { data, error } = await sb.rpc("reopen_quote_request", { p_request: id });
  return !error && data === true;
}
