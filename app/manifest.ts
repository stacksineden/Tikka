import type { MetadataRoute } from "next";

// Makes the dashboard installable ("Add to Home Screen"), which iPhones need for new lead alerts.
// Opens straight into the dashboard, full screen. Colour is the Tikka token (night).
const SHORTCUT_ICON = { src: "/brand/tikka-app-icon-192.png", sizes: "192x192", type: "image/png" };

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Tikka",
    short_name: "Tikka",
    description: "Your Tikka dashboard: today, bookings, customers and money.",
    // The logo page (scripts/make-splash.mjs), which goes on to /app: never a white screen while the
    // dashboard loads. `id` stays what it was, so phones know it's the same app.
    id: "/app",
    start_url: "/open.html",
    scope: "/",
    display: "standalone",
    background_color: "#1B1440",
    theme_color: "#1B1440",
    icons: [
      { src: "/brand/tikka-app-icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/brand/tikka-app-icon-512.png", sizes: "512x512", type: "image/png" },
      { src: "/brand/tikka-app-icon-1024.png", sizes: "1024x1024", type: "image/png" },
    ],
    // Long-press the Tikka icon (Android, and Chrome and Edge on computers; iPhones don't show them):
    // straight to what owners do most (22 Dec 2026, docs/PLUS_PHASES.md).
    shortcuts: [
      { name: "Today", short_name: "Today", url: "/app", icons: [SHORTCUT_ICON] },
      { name: "Add a booking", short_name: "Add booking", url: "/app/bookings?add=1", icons: [SHORTCUT_ICON] },
      { name: "They're here now", short_name: "Walk-in", url: "/app?here=1", icons: [SHORTCUT_ICON] },
      { name: "Check a code", short_name: "Check code", url: "/app/redeem", icons: [SHORTCUT_ICON] },
    ],
  };
}
