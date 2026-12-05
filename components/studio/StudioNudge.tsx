import { ArrowUpRight } from "lucide-react";

// Tikka Studio, offered where an owner hits a gap (a missing logo, a drop to plan, posts to make).
// The packages and prices live on Tikka Studio's own business page; keep these lines in step with it.
export const STUDIO_SESSIONS = "/tikkastudio#sessions";

export const STUDIO_OFFERS = {
  logo: { text: "No logo yet? Tikka Studio designs one for ₦75,000, ready in 7 days." },
  drop: { text: "Rather we run it for you? Tikka Studio plans and launches a drop for ₦15,000." },
  ads: { text: "Want ads made for you? Tikka Studio makes feed and status designs for ₦10,000 each." },
} as const;

export function StudioNudge({ offer, className = "" }: { offer: keyof typeof STUDIO_OFFERS; className?: string }) {
  return (
    <div className={`text-caption text-ink-muted ${className}`}>
      <p>{STUDIO_OFFERS[offer].text}</p>
      <a href={STUDIO_SESSIONS} target="_blank" rel="noopener" className="flex min-h-11 w-fit items-center gap-0.5 font-semibold text-brand underline-offset-2 hover:underline">
        See Tikka Studio <ArrowUpRight size={14} aria-hidden="true" />
      </a>
    </div>
  );
}
