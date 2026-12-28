import "server-only";

import webpush from "web-push";
import { answerAlertText, JOINED_ALERT_URL, joinedAlertText, TEAM_ALERT_URL } from "./circle";
import { passAlertText, passHref, type PassState } from "./pass-job";
import { whenLabel } from "./bookings";
import { CHECK_PAYMENTS_URL, transferAlertText, transferNudgeText } from "./transfers";
import { dbTransferAlert } from "./transfers-db";
import { BOOKING_ALERT_URL, bookingAlertText, DEPOSITS_LIVE_URL, depositsLiveText, depositText, LEAD_ALERT_URL, leadAlertText, PAY_ALERT_URL, payAlertText, testAlertText } from "./lead-alert";
import { START_ALERT_URL, startAlertText } from "./booking-starts";
import { staffAlertText, timeOffText, type StaffAlertKind } from "./staff-alert";
import { offerAlertText, PRICE_OFFERS_URL } from "./price-offers";
import { QUOTE_REQUEST_URL, requestAlertText } from "./quote-requests";
import { endingAlert } from "./client-files";
import { adminClient } from "./supabase/admin";
import { createClient } from "./supabase/server";

// New lead alerts by web push (the owner's phone). The keys (VAPID) live in the environment:
// NEXT_PUBLIC_VAPID_PUBLIC_KEY (the browser needs it), VAPID_PRIVATE_KEY and VAPID_SUBJECT (a
// mailto: or https: contact). Without them, alerts are off and the dashboard hides the card.
// Sending never blocks or fails a claim: callers run it after the response, and errors are swallowed.

type Sub = { endpoint: string; p256dh: string; auth: string };

export function pushConfigured(): boolean {
  return !!(process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY && process.env.VAPID_SUBJECT);
}

let ready = false;
function setup(): boolean {
  if (!pushConfigured()) return false;
  if (!ready) {
    webpush.setVapidDetails(process.env.VAPID_SUBJECT!, process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY!, process.env.VAPID_PRIVATE_KEY!);
    ready = true;
  }
  return true;
}

/** Sends to each phone; a phone that's gone (404/410) is forgotten. Returns how many accepted it. */
/** For jobs kept in their own file. Nothing goes without the VAPID keys. */
export const sendToPhones = async (subs: Sub[], payload: Record<string, unknown>) => (setup() ? sendAll(subs, payload) : 0);

async function sendAll(subs: Sub[], payload: Record<string, unknown>): Promise<number> {
  const body = JSON.stringify(payload);
  const results = await Promise.all(
    subs.map(async (s) => {
      try {
        // TTL: a lead alert older than a day isn't worth showing. Urgency high: it's what they asked for.
        await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, body, { TTL: 86_400, urgency: "high" });
        return 1;
      } catch (e) {
        const status = (e as { statusCode?: number }).statusCode;
        if (status === 404 || status === 410) await adminClient().rpc("forget_push_endpoint", { p_endpoint: s.endpoint });
        return 0;
      }
    }),
  );
  return results.reduce<number>((a, b) => a + b, 0);
}

/** After a claim: tell the business's owner(s). Never throws. */
export async function sendLeadAlert(viewToken: string): Promise<void> {
  try {
    if (!setup()) return;
    const { data } = await adminClient().rpc("lead_alert", { p_view_token: viewToken });
    const a = data as { business_name: string; drop_id: string; first_name: string; tier: string; reward: string; recent: number; subscriptions: Sub[] } | null;
    if (!a || !a.subscriptions?.length) return;
    const text = leadAlertText({ businessName: a.business_name, firstName: a.first_name, tier: a.tier, reward: a.reward, recent: Number(a.recent) || 1 });
    // One notification per drop: the phone replaces the last one with the same tag.
    await sendAll(a.subscriptions, { ...text, tag: `lead-${a.drop_id}`, url: LEAD_ALERT_URL });
  } catch {
    // Alerts are a nice-to-have; a claim never depends on them.
  }
}

/** After a booking: tell the business's owner(s). Never throws, never shows the customer's number. */
export async function sendBookingAlert(bookingId: string): Promise<void> {
  // The customer chose who does it: that person hears too, once it's really booked.
  await sendStaffAlert("given", { bookingId });
  try {
    if (!setup()) return;
    const { data } = await adminClient().rpc("booking_alert", { p_booking: bookingId });
    const a = data as { business_id: string; business_name: string; first_name: string; service: string; starts_at: string; subscriptions: Sub[] } | null;
    if (!a || !a.subscriptions?.length) return;
    const text = bookingAlertText({ businessName: a.business_name, firstName: a.first_name, service: a.service, when: whenLabel(a.starts_at) });
    await sendAll(a.subscriptions, { ...text, tag: `booking-${bookingId}`, url: BOOKING_ALERT_URL });
  } catch {
    // A booking never depends on its alert.
  }
}

/** A bride asked for a quote: tell the business's owner(s). First name, service and day, never the number. Never throws. */
export async function sendQuoteRequestAlert(requestId: string): Promise<void> {
  try {
    if (!setup()) return;
    const { data } = await adminClient().rpc("quote_request_alert", { p_request: requestId });
    const a = data as { business_name: string; first_name: string; service: string; day: string | null; subscriptions: Sub[] } | null;
    if (!a || !a.subscriptions?.length) return;
    const text = requestAlertText({ businessName: a.business_name, firstName: a.first_name, service: a.service, day: a.day });
    await sendAll(a.subscriptions, { ...text, tag: `quote-request-${requestId}`, url: QUOTE_REQUEST_URL });
  } catch {
    // Asking never depends on its alert.
  }
}

/** A client's budget for the owner to answer (lib/price-offers.ts): first name and amounts, never the number. Never throws. */
export async function sendPriceOfferAlert(offerId: string): Promise<void> {
  try {
    if (!setup()) return;
    const { data } = await adminClient().rpc("price_offer_alert", { p_offer: offerId });
    const a = data as { first_name: string; service: string; asked_kobo: number; list_kobo: number; day: string | null; subscriptions: Sub[] } | null;
    if (!a || !a.subscriptions?.length) return;
    const text = offerAlertText({ firstName: a.first_name, service: a.service, askedKobo: a.asked_kobo, listKobo: a.list_kobo, day: a.day });
    await sendAll(a.subscriptions, { ...text, tag: `price-offer-${offerId}`, url: PRICE_OFFERS_URL });
  } catch {
    // Asking never depends on its alert.
  }
}

/** Someone on a team job said yes or no (lib/circle.ts): tell the lead. Never throws. */
export async function sendTeamAnswerAlert(rowId: string): Promise<void> {
  try {
    if (!setup()) return;
    const { data } = await adminClient().rpc("team_answer_alert", { p_row: rowId });
    const a = data as { business_name: string; name: string; does: string; answer: "in" | "out"; quote_id: string; starts_at: string; subscriptions: Sub[] } | null;
    if (!a || !a.subscriptions?.length) return;
    const text = answerAlertText({ businessName: a.business_name, name: a.name, does: a.does, answer: a.answer, startsAt: a.starts_at });
    await sendAll(a.subscriptions, { ...text, tag: `team-${rowId}`, url: `${TEAM_ALERT_URL}/${a.quote_id}/team` });
  } catch {
    // Answering never depends on its alert.
  }
}

/** Someone joined the circle from its link (lib/circle.ts): tell the owner, never the number. Never throws. */
export async function sendCircleJoinedAlert(memberId: string): Promise<void> {
  try {
    if (!setup()) return;
    const { data } = await adminClient().rpc("circle_joined_alert", { p_member: memberId });
    const a = data as { business_name: string; name: string; does: string; subscriptions: Sub[] } | null;
    if (!a || !a.subscriptions?.length) return;
    await sendAll(a.subscriptions, { ...joinedAlertText({ businessName: a.business_name, name: a.name, does: a.does }), tag: `circle-${memberId}`, url: JOINED_ALERT_URL });
  } catch {
    // Joining never depends on its alert.
  }
}

/** Someone answered about a job being passed on (lib/pass-job.ts): tell the owner passing it. First names only. Never throws. */
export async function sendPassAlert(passId: string): Promise<void> {
  try {
    if (!setup()) return;
    const { data } = await adminClient().rpc("pass_alert", { p_pass: passId });
    const a = data as { business_name: string; name: string; customer: string; service: string; starts_at: string; booking_id: string; state: PassState; subscriptions: Sub[] } | null;
    if (!a || !a.subscriptions?.length) return;
    const text = passAlertText({ businessName: a.business_name, name: a.name, customer: a.customer, service: a.service, startsAt: a.starts_at, state: a.state });
    if (text) await sendAll(a.subscriptions, { ...text, tag: `pass-${passId}`, url: passHref(a.booking_id) });
  } catch {
    // Answering never depends on its alert.
  }
}

/** After a pay link is paid (the first time only): tell the business's owner(s). Never throws. */
export async function sendPayLinkAlert(linkId: string): Promise<void> {
  try {
    if (!setup()) return;
    const { data } = await adminClient().rpc("pay_link_alert", { p_link: linkId });
    const a = data as { business_name: string; first_name: string; amount_kobo: number; note: string; subscriptions: Sub[] } | null;
    if (!a || !a.subscriptions?.length) return;
    const text = payAlertText({ businessName: a.business_name, firstName: a.first_name, amountKobo: Number(a.amount_kobo) || 0, note: a.note });
    await sendAll(a.subscriptions, { ...text, tag: `paid-${linkId}`, url: PAY_ALERT_URL });
  } catch {
    // A payment never depends on its alert.
  }
}

/**
 * A customer tapped "I've sent it" (the first time, or again after Not received), or the reminder
 * for one still unanswered: tell the business's owner(s) to check their bank app. Never throws.
 */
export async function sendTransferAlert(kind: "booking" | "link", id: string, reminder = false): Promise<void> {
  try {
    if (!setup()) return;
    const a = await dbTransferAlert(kind, id);
    if (!a || !a.subscriptions?.length) return;
    const text = transferAlertText({ businessName: a.business_name, firstName: a.first_name, kobo: Number(a.kobo) || 0, what: a.for, reminder });
    await sendAll(a.subscriptions, { ...text, tag: `transfer-${id}`, url: CHECK_PAYMENTS_URL });
  } catch {
    // The customer's step never depends on its alert.
  }
}

/** They copied the account number 10 minutes ago and didn't tap "I've sent it": ask the owner to look. Never throws. */
export async function sendTransferNudge(kind: "booking" | "link", id: string): Promise<void> {
  try {
    if (!setup()) return;
    const a = await dbTransferAlert(kind, id);
    if (!a || !a.subscriptions?.length) return;
    const text = transferNudgeText({ firstName: a.first_name, kobo: Number(a.kobo) || 0 });
    await sendAll(a.subscriptions, { ...text, tag: `transfer-${id}`, url: CHECK_PAYMENTS_URL });
  } catch {
    // The customer's payment never depends on the owner's alert.
  }
}

/** They gave their details 30 minutes ago and never finished booking: tell the owner once. Never throws. */
export async function sendBookingStartAlert(id: string): Promise<void> {
  try {
    if (!setup()) return;
    const { data } = await adminClient().rpc("booking_start_alert", { p_id: id });
    const a = data as { business_name: string; first_name: string; service: string; starts_at: string; subscriptions: Sub[] } | null;
    if (!a || !a.subscriptions?.length) return;
    const text = startAlertText({ businessName: a.business_name, firstName: a.first_name, service: a.service, startsAt: a.starts_at });
    await sendAll(a.subscriptions, { ...text, tag: `start-${id}`, url: START_ALERT_URL });
  } catch {
    // Booking never depends on its alert.
  }
}

/** Deposits just went live (ID approved and bank account in, whichever came last): tell the owner(s). Never throws. */
export async function sendDepositsLiveAlert(businessId: string): Promise<void> {
  try {
    if (!setup()) return;
    const { data } = await adminClient().rpc("deposits_live_alert", { p_business: businessId });
    const a = data as { business_name: string; mode: string; percent: number | null; fixed_kobo: number | null; subscriptions: Sub[] } | null;
    if (!a || !a.subscriptions?.length || a.mode === "off") return;
    const text = depositsLiveText({ businessName: a.business_name, deposit: depositText({ mode: a.mode, percent: a.percent, fixedKobo: a.fixed_kobo }) });
    await sendAll(a.subscriptions, { ...text, tag: `deposits-${businessId}`, url: DEPOSITS_LIVE_URL });
  } catch {
    // Approval never depends on its alert.
  }
}

/** "Send a test notification": the signed-in owner's own phones for this business. */
export async function sendTestAlert(businessId: string, businessName: string): Promise<number> {
  if (!setup()) return 0;
  const sb = await createClient();
  const { data, error } = await sb.rpc("my_push_subscriptions", { p_business: businessId });
  if (error) return 0;
  return sendAll((data ?? []) as Sub[], { ...testAlertText(businessName), tag: "lead-test", url: LEAD_ALERT_URL });
}

/**
 * "Test a payment alert" on Money: a sample "₦5,000 paid" to the signed-in owner's own phones for this
 * business, through the same server path as a real payment, so it proves the phone is connected.
 */
export async function sendTestPayAlert(businessId: string, businessName: string): Promise<number> {
  if (!setup()) return 0;
  const sb = await createClient();
  const { data, error } = await sb.rpc("my_push_subscriptions", { p_business: businessId });
  if (error) return 0;
  const text = payAlertText({ businessName, firstName: "Test", amountKobo: 500_000, note: "this is a test, no money moved" });
  return sendAll((data ?? []) as Sub[], { ...text, tag: "pay-test", url: PAY_ALERT_URL });
}

/* ------------------------------------------------- the owner's phone, from the dashboard */

/** Turn alerts on for this phone (owner only, checked in SQL). */
export async function dbSavePush(businessId: string, sub: Sub, userAgent: string | null): Promise<boolean> {
  const sb = await createClient();
  const { data, error } = await sb.rpc("save_push_subscription", {
    p_business: businessId,
    p_endpoint: sub.endpoint,
    p_p256dh: sub.p256dh,
    p_auth: sub.auth,
    p_user_agent: userAgent,
  });
  return !error && data === true;
}

/** Turn alerts off for this phone (only the caller's own). */
export async function dbRemovePush(endpoint: string): Promise<boolean> {
  const sb = await createClient();
  const { error } = await sb.rpc("remove_push_subscription", { p_endpoint: endpoint });
  return !error;
}

/** Whether this phone has alerts on for this business. */
export async function dbPushSubscribed(businessId: string, endpoint: string): Promise<boolean> {
  const sb = await createClient();
  const { data } = await sb.rpc("push_subscribed", { p_business: businessId, p_endpoint: endpoint });
  return data === true;
}

/**
 * Monday's "Your page had X visits this week" to each owner with alerts on (page_visit_digest()),
 * so they remember the page works and keep sharing it. Returns how many businesses got one. Never throws.
 */
export async function sendVisitDigests(): Promise<number> {
  try {
    if (!setup()) return 0;
    const { dbVisitDigest } = await import("./page-visits-db");
    const { VISIT_ALERT_URL, visitAlertText } = await import("./page-visits");
    let sent = 0;
    for (const r of await dbVisitDigest()) {
      if (!r.subscriptions.length) continue;
      const text = visitAlertText({ businessName: r.businessName, week: r.week, prevWeek: r.prevWeek });
      if ((await sendAll(r.subscriptions, { ...text, tag: "page-visits", url: VISIT_ALERT_URL })) > 0) sent++;
    }
    return sent;
  } catch {
    return 0;
  }
}

/* ------------------------------------------------- staff: their own bookings (docs/STAFF_CALENDARS.md) */

/**
 * Tell the person doing a booking what happened to it, on their own phone. `personId` when it isn't
 * whoever is on it now (it was just taken off them). Nothing for people without a staff sign-in. Never throws.
 */
export async function sendStaffAlert(kind: StaffAlertKind, at: { bookingId: string } | { token: string }, personId?: string): Promise<void> {
  try {
    if (!setup()) return;
    const { data } = await adminClient().rpc("staff_booking_alert", { p_booking: "bookingId" in at ? at.bookingId : null, p_token: "token" in at ? at.token : null, p_person: personId ?? null });
    const a = data as { booking_id: string; business_name: string; first_name: string; service: string; starts_at: string; subscriptions: Sub[] } | null;
    if (!a?.subscriptions?.length) return;
    const text = staffAlertText(kind, { businessName: a.business_name, firstName: a.first_name, service: a.service, when: whenLabel(a.starts_at) });
    await sendAll(a.subscriptions, { ...text, tag: `mine-${a.booking_id}`, url: "/app/redeem" });
  } catch {
    // The booking never depends on its alert.
  }
}

/** Someone on the team said they're off: tell the owner. Never throws. */
export async function sendTimeOffAlert(offId: string): Promise<void> {
  try {
    if (!setup()) return;
    const { data } = await adminClient().rpc("time_off_alert", { p_off: offId });
    const a = data as { name: string; business_name: string; starts_at: string; ends_at: string; bookings: number; subscriptions: Sub[] } | null;
    if (!a?.subscriptions?.length) return;
    await sendAll(a.subscriptions, { ...timeOffText({ name: a.name, businessName: a.business_name, startsAt: a.starts_at, endsAt: a.ends_at, bookings: Number(a.bookings) }), tag: `off-${offId}`, url: "/app/bookings" });
  } catch {
    // Their day off is saved either way.
  }
}

export async function dbSaveStaffPush(businessId: string, sub: Sub): Promise<boolean> {
  const sb = await createClient();
  const { data, error } = await sb.rpc("save_staff_push", { p_business: businessId, p_endpoint: sub.endpoint, p_p256dh: sub.p256dh, p_auth: sub.auth });
  return !error && data === true;
}

export async function dbRemoveStaffPush(endpoint: string): Promise<boolean> {
  const sb = await createClient();
  const { data, error } = await sb.rpc("remove_staff_push", { p_endpoint: endpoint });
  return !error && data === true;
}

export async function dbStaffPushOn(businessId: string, endpoint: string): Promise<boolean> {
  const sb = await createClient();
  const { data, error } = await sb.rpc("staff_push_on", { p_business: businessId, p_endpoint: endpoint });
  return !error && data === true;
}

/** Files about to be deleted that the customer hasn't saved (docs/FILE_DELIVERY.md): one alert each, from the daily job. Never throws. */
export async function sendFilesEnding(now = new Date()): Promise<number> {
  let n = 0;
  try {
    if (!setup()) return 0;
    const admin = adminClient();
    const { data } = await admin.rpc("delivery_warnings");
    for (const a of (data ?? []) as { id: string; name: string; business_name: string; sent_at: string; subscriptions: Sub[] | null }[]) {
      if (!a.subscriptions?.length) continue;
      const { data: fresh } = await admin.rpc("delivery_warned", { p_delivery: a.id });
      if (fresh !== true) continue;
      if (await sendAll(a.subscriptions, { ...endingAlert({ name: a.name, business: a.business_name, sentAt: a.sent_at, now }), tag: `files-${a.id}`, url: "/app/bookings" })) n++;
    }
  } catch {
    // An alert never breaks the daily job.
  }
  return n;
}
