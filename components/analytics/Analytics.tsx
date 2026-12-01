"use client";

// Loads PostHog for the dashboard and setup (lib/analytics.ts says what it may and may not see). It's
// imported only from app/app/layout.tsx and pulls posthog-js in lazily, after the page is up, so it
// adds nothing to any public page and little to the dashboard's first load.

import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";
import { analyticsHost, analyticsKey, EVENTS, scrubProps, scrubText, scrubUrl, setAnalyticsClient } from "@/lib/analytics";

export interface AnalyticsWho {
  businessId: string | null;
  role: "owner" | "staff" | null;
}

export function Analytics({ who }: { who: AnalyticsWho }) {
  const pathname = usePathname();
  const ready = useRef<null | { capture: (e: string, p?: Record<string, unknown>) => void }>(null);

  useEffect(() => {
    const key = analyticsKey();
    if (!key) return;
    (window as { __tikkaAnalytics?: boolean }).__tikkaAnalytics = true;
    let cancelled = false;
    let observer: MutationObserver | null = null;
    void import("posthog-js").then(({ default: posthog }) => {
      if (cancelled) return;
      posthog.init(key, {
        api_host: analyticsHost(),
        person_profiles: "identified_only",
        autocapture: false,
        capture_dead_clicks: false,
        rageclick: false,
        capture_heatmaps: false,
        capture_pageview: false, // sent below with a clean URL on each route change
        capture_pageleave: false,
        disable_surveys: true,
        capture_exceptions: true,
        // Recordings only after the privacy clause is cleared; then every box and all text is masked.
        disable_session_recording: process.env.NEXT_PUBLIC_POSTHOG_RECORDINGS !== "on",
        session_recording: { maskAllInputs: true, maskTextSelector: "*" },
        mask_all_text: true,
        mask_all_element_attributes: true,
        before_send: (event) => {
          if (!event) return null;
          event.properties = scrubProps(event.properties ?? {});
          if (event.$set) event.$set = scrubProps(event.$set);
          if (event.$set_once) event.$set_once = scrubProps(event.$set_once);
          return event;
        },
      });
      // The business id only: never a phone, email or name. Staff stay anonymous.
      if (who.businessId) {
        if (who.role === "owner") posthog.identify(who.businessId, { role: "owner" });
        posthog.register({ business_id: who.businessId, role: who.role ?? "none" });
      }
      ready.current = posthog;
      setAnalyticsClient(posthog);
      posthog.capture("$pageview", { $current_url: scrubUrl(window.location.href) });

      // "That didn't work" and other messages the owner sees (role="alert"), with digits removed.
      observer = new MutationObserver((records) => {
        for (const r of records)
          for (const n of r.addedNodes) {
            if (!(n instanceof HTMLElement)) continue;
            const alerts = n.matches('[role="alert"]') ? [n] : [...n.querySelectorAll<HTMLElement>('[role="alert"]')];
            for (const a of alerts) {
              const text = scrubText(a.textContent ?? "");
              if (text) posthog.capture(EVENTS.problemShown, { text, path: scrubUrl(window.location.pathname) });
            }
          }
      });
      observer.observe(document.body, { childList: true, subtree: true });
    });
    return () => {
      cancelled = true;
      observer?.disconnect();
    };
    // Once per load: who signs in doesn't change without a full page load.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // A page view per route change, with a clean URL.
  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    ready.current?.capture("$pageview", { $current_url: scrubUrl(window.location.href) });
  }, [pathname]);

  return null;
}
