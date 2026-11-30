"use client";

import { useEffect } from "react";
import { visitSource } from "@/lib/page-visits";

// Counts a visit to the business's page (/api/page-view): once per page load, after it has loaded,
// with where the visitor came from. Nothing is shown and nothing waits for it.
// Sent once per page load even when React runs the effect twice (development), or the first two
// requests would race for the visitor cookie and count one person twice.
const sent = new Set<string>();

export function PageViewBeacon({ slug }: { slug: string }) {
  useEffect(() => {
    const key = `${slug}|${window.location.href}`;
    if (sent.has(key)) return;
    sent.add(key);
    const src = visitSource(document.referrer, new URLSearchParams(window.location.search), window.location.hostname);
    const body = JSON.stringify({ slug, src });
    try {
      fetch("/api/page-view", { method: "POST", headers: { "Content-Type": "application/json" }, body, keepalive: true }).catch(() => {});
    } catch {
      // A visit we couldn't count is fine.
    }
  }, [slug]);
  return null;
}
