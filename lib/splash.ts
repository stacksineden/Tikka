import type { Metadata } from "next";
import sizes from "./splash-sizes.json";

// iPhones draw nothing (white) while an app on the home screen opens, unless the page it was added from
// names a picture of the phone's exact size. Made by scripts/make-splash.mjs. Only the dashboard and
// sign-in carry these, never public pages. Android makes its own from app/manifest.ts.
export const APP_METADATA: Metadata = {
  appleWebApp: {
    capable: true,
    title: "Tikka",
    statusBarStyle: "default",
    startupImage: sizes.map(([w, h, r]) => ({
      url: `/brand/splash/${w}x${h}@${r}.png`,
      media: `(device-width: ${w}px) and (device-height: ${h}px) and (-webkit-device-pixel-ratio: ${r}) and (orientation: portrait)`,
    })),
  },
  // Older iPhones only use the pictures with Apple's own tag.
  other: { "apple-mobile-web-app-capable": "yes" },
};
