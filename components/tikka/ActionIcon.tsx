import { isSocial, socialHref } from "@/lib/social";
import type { ActionKind } from "@/lib/types";

// The card's action buttons: icons (inline SVG, as in design/card-reference), short labels and links.
// Shared by the claim page, the setup preview and the business page; safe on the server.

const stroke = {
  viewBox: "0 0 24 24",
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 1.9,
  strokeLinecap: "round" as const,
  strokeLinejoin: "round" as const,
  "aria-hidden": true,
};

export function ActionIcon({ kind }: { kind: ActionKind }) {
  switch (kind) {
    case "whatsapp":
      return (
        // WhatsApp's own logo, so people know it at a glance (in the button's colour, never WhatsApp green).
        <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
          <path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413Z" />
        </svg>
      );
    case "call":
      return (
        <svg {...stroke}>
          <path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2" />
        </svg>
      );
    case "directions":
      return (
        <svg {...stroke}>
          <path d="M12 21s-7-6.2-7-11.5a7 7 0 0 1 14 0C19 14.8 12 21 12 21z" />
          <circle cx="12" cy="9.5" r="2.5" />
        </svg>
      );
    case "book":
      return (
        <svg {...stroke}>
          <rect x="4" y="5" width="16" height="15" rx="2" />
          <path d="M8 3v4M16 3v4M4 10h16" />
        </svg>
      );
    case "instagram":
      return (
        <svg {...stroke}>
          <rect x="4" y="4" width="16" height="16" rx="5" />
          <circle cx="12" cy="12" r="3.5" />
          <path d="M16.5 7.5h.01" />
        </svg>
      );
    case "tiktok":
      return (
        <svg {...stroke}>
          <path d="M14 4v10.5a3.5 3.5 0 1 1-3.5-3.5" />
          <path d="M14 4c.4 2.6 2.2 4.2 5 4.4" />
        </svg>
      );
    case "facebook":
      return (
        <svg {...stroke}>
          <path d="M16 3.5h-2.5A3.5 3.5 0 0 0 10 7v3H7.5v3.5H10v7h3.5v-7H16l.5-3.5h-3V7.5a1 1 0 0 1 1-1H16z" />
        </svg>
      );
    case "x":
      return (
        <svg {...stroke}>
          <path d="M4.5 4h4l11 16h-4z" />
          <path d="M19.5 4l-6.2 7M10.7 13l-6.2 7" />
        </svg>
      );
    case "youtube":
      return (
        <svg {...stroke}>
          <rect x="3" y="6" width="18" height="12" rx="4" />
          <path d="M10.5 9.5v5l4-2.5z" />
        </svg>
      );
    case "services":
      return (
        <svg {...stroke}>
          <path d="M9 6h11M9 12h11M9 18h11" />
          <path d="M4.5 6h.01M4.5 12h.01M4.5 18h.01" />
        </svg>
      );
  }
}

export const ACTION_LABEL: Record<ActionKind, string> = {
  whatsapp: "Chat",
  call: "Call",
  directions: "Directions",
  book: "Book",
  instagram: "Instagram",
  tiktok: "TikTok",
  facebook: "Facebook",
  x: "X",
  youtube: "YouTube",
  services: "Services",
};

export function actionHref(kind: ActionKind, value: string): string | undefined {
  switch (kind) {
    case "whatsapp":
      return `https://wa.me/${value.replace(/\D/g, "")}`;
    case "call":
      return `tel:${value}`;
    case "directions":
      return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(value)}`;
    case "instagram":
    case "tiktok":
    case "facebook":
    case "x":
    case "youtube":
      return isSocial(kind) ? socialHref(kind, value) : undefined;
    case "book":
      return value;
    case "services":
      return undefined;
  }
}
