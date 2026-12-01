"use client";

// Records one event when a screen opens (Today, a drop just published, Tikka Plus just paid). Does
// nothing without PostHog (lib/analytics.ts).

import { useEffect } from "react";
import { track, type EventName, type EventProps } from "@/lib/analytics";

export function TrackOnce({ event, props }: { event: EventName; props?: EventProps }) {
  useEffect(() => {
    track(event, props);
    // Once per mount.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return null;
}
