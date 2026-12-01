// Product analytics and error tracking with PostHog (EU), for the dashboard and setup only (1 Dec 2026).
//
// * Loaded by components/analytics/Analytics.tsx from app/app/layout.tsx, so only /app/* (dashboard,
//   setup, the counter screen). Never on the claim page, business pages, booking passes or pay pages:
//   those never import posthog-js.
// * Off until NEXT_PUBLIC_POSTHOG_KEY is set (and NEXT_PUBLIC_POSTHOG_HOST, https://eu.i.posthog.com).
// * Who: the business id only (owners identify as the business id; staff are anonymous with the
//   business id as a property). Never a phone number, email or name. Tikka admins and the demo are
//   left out.
// * No automatic click capture. Session recordings stay off until NEXT_PUBLIC_POSTHOG_RECORDINGS=on
//   (after the lawyer clears the privacy clause); when on, every text box and all page text is masked.
// * Every URL is cleaned before it leaves the browser (scrubUrl): no query strings, and customer keys
//   (phone numbers) and tokens in paths become placeholders.
//
// Pure helpers here are shared with the server (lib/analytics-server.ts).

/** Every event name, so the list in CLAUDE.md and PostHog stay the same. */
export const EVENTS = {
  // Setup
  setupStep: "setup_step",
  pageLive: "page_live",
  idSent: "id_sent",
  bankAdded: "bank_added",
  depositsOn: "deposits_on",
  // First week
  linkCopied: "link_copied",
  statusImageSaved: "status_image_saved",
  bookingReceived: "booking_received",
  depositReceived: "deposit_received",
  // Daily
  todayOpened: "today_opened",
  theyreHere: "theyre_here",
  takePayment: "take_payment",
  paymentLinkSent: "payment_link_sent",
  newSale: "new_sale",
  // Growth
  dropStarted: "drop_started",
  dropPublished: "drop_published",
  plusBought: "plus_bought",
  inviteShared: "invite_shared",
  // Problems (errors themselves are PostHog's $exception)
  problemShown: "problem_shown",
} as const;

export type EventName = (typeof EVENTS)[keyof typeof EVENTS];
export type EventProps = Record<string, string | number | boolean | null | undefined>;

export function analyticsKey(): string | undefined {
  return process.env.NEXT_PUBLIC_POSTHOG_KEY || undefined;
}
export function analyticsHost(): string {
  return process.env.NEXT_PUBLIC_POSTHOG_HOST || "https://eu.i.posthog.com";
}

/**
 * A URL or path with nothing personal in it: no query string or hash, and any path part that is a
 * customer key (+234…, name:…), a long number or a token becomes a placeholder.
 */
export function scrubUrl(value: string): string {
  let origin = "";
  let path = value;
  const m = /^(https?:\/\/[^/?#]+)(.*)$/.exec(value);
  if (m) [, origin, path] = m;
  path = path.split(/[?#]/)[0];
  const parts = path.split("/").map((seg, i, all) => {
    const s = (() => {
      try {
        return decodeURIComponent(seg);
      } catch {
        return seg;
      }
    })();
    if (!s) return seg;
    if (all[i - 1] === "leads" && all[i - 2] === "app") return ":customer";
    if (/^\+?\d[\d\s-]{6,}$/.test(s) || s.startsWith("name:") || s.includes("@")) return ":id";
    if (/^[0-9a-f]{16,}$/i.test(s) || /^[\w-]{20,}$/.test(s)) return ":token";
    return seg;
  });
  return origin + parts.join("/");
}

/** Text shown to the owner, safe to send: digits and anything after a "@" removed, at most 100 characters. */
export function scrubText(text: string): string {
  return text.replace(/\S+@\S+/g, "…").replace(/\+?\d[\d\s,.-]*/g, "#").replace(/\s+/g, " ").trim().slice(0, 100);
}

/** Every property that can hold a URL, cleaned. */
export function scrubProps<T extends Record<string, unknown>>(props: T): T {
  const out: Record<string, unknown> = { ...props };
  for (const [k, v] of Object.entries(out)) {
    if (typeof v === "string" && /url|pathname|referrer|href/i.test(k)) out[k] = scrubUrl(v);
  }
  return out as T;
}

type Ph = { capture: (event: string, props?: EventProps) => void };
let client: Ph | null = null;
const queue: [EventName, EventProps | undefined][] = [];

/** The loader hands over PostHog once it's ready; events from before then are sent. */
export function setAnalyticsClient(ph: Ph | null): void {
  client = ph;
  if (ph) for (const [e, p] of queue.splice(0)) ph.capture(e, p);
}

/**
 * Records an event from the browser. Does nothing on pages without PostHog (it never loads there),
 * before it's set up, or with no key. Never throws.
 */
export function track(event: EventName, props?: EventProps): void {
  try {
    if (typeof window === "undefined" || !analyticsKey()) return;
    if (client) client.capture(event, props);
    else if (queue.length < 50 && (window as { __tikkaAnalytics?: boolean }).__tikkaAnalytics) queue.push([event, props]);
  } catch {
    // Analytics never breaks a screen.
  }
}
