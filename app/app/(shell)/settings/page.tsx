import type { Metadata } from "next";
import {
CalendarClock,HandHeart,Landmark,MapPin,ChevronRight,Globe,Wallet,Palette,Store,CircleHelp,UserRound,UsersRound,type LucideIcon
} from "lucide-react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { getBusiness,getVouchers } from "@/lib/data";
import { dropsReady } from "@/lib/vouchers";
import { place } from "@/lib/format";
import { getSessionUser } from "@/lib/session";
import { inListingGrace } from "@/lib/listing";
import { FRIEND_PITCH,LIMITED_OFFERS,SEARCH_PITCH } from "@/lib/features";
import { LoadingGrid } from "@/components/ui/Loading";

export const metadata: Metadata = { title: "Settings" };

async function Hub() {
  const user = await getSessionUser();
  if (!user) redirect("/sign-in");
  const [b, vouchers] = await Promise.all([getBusiness(user), getVouchers(user)]);
  if (!b) redirect("/app/start");

  type Row = { href: string; label: string; meta: string; Icon: LucideIcon };
  const group = (title: string, rows: Row[]) => (
    <section className="grid gap-2">
      <h2 className="text-label px-1 text-ink-muted">{title}</h2>
      <ul className="overflow-hidden rounded-card border border-line bg-surface-raised">
        {rows.map(({ href, label, meta, Icon }) => (
          <li key={href} className="border-b border-line last:border-b-0">
            <Link href={href} className="flex min-h-16 items-center gap-4 px-4 py-3 active:bg-surface-sunken lg:hover:bg-surface-sunken">
              <span className="grid size-10 shrink-0 place-items-center rounded-md bg-brand-soft text-brand">
                <Icon size={20} strokeWidth={1.75} aria-hidden="true" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="text-body block font-semibold">{label}</span>
                <span className="text-caption block truncate text-ink-muted">{meta}</span>
              </span>
              <ChevronRight size={18} className="shrink-0 text-ink-muted" aria-hidden="true" />
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );

  const business: Row[] = [
    { href: "/app/page", label: "Your page", meta: "Services, photos, hours and style", Icon: Globe },
    { href: "/app/bookings?edit=1", label: "Booking settings", meta: "Hours, gaps, deposit and rules", Icon: CalendarClock },
    { href: "/app/settings/listing", label: "Your Tikka listing", meta: !b.listingTermsAt ? (inListingGrace(b.listingGraceUntil) ? "Accept the terms to stay in search" : (SEARCH_PITCH ? "Not listed yet: get listed, free for now" : "Not in Tikka\u2019s search")) : b.listed === false ? "Hidden from search" : "In Tikka's search · photos, pin, extras", Icon: MapPin },
    { href: "/app/settings/get-paid", label: "Get paid", meta: "Your ID and bank account", Icon: Landmark },
    // Frozen (lib/features.ts): out of the menus, still here for owners who use it.
    ...(FRIEND_PITCH ? [] : [{ href: "/app/friends", label: "Bring a friend", meta: "Clients send their friends to you", Icon: HandHeart }]),
    { href: "/app/settings/profile#basics", label: "Name, tagline and location", meta: `${b.name} · ${place(b.area, b.city)}`, Icon: Store },
  ];
  const drops: Row[] = [
    { href: "/app/settings/card", label: "Card look", meta: "The card clients open in offers", Icon: Palette },
  ];
  const you: Row[] = [
    { href: "/app/settings/team", label: "Team", meta: "Staff who check codes", Icon: UsersRound },
    { href: "/app/settings/payments", label: "Paid to Tikka", meta: ((n) => (LIMITED_OFFERS && n ? `${n} offer${n === 1 ? "" : "s"} ready to publish` : LIMITED_OFFERS ? "Tikka Plus, offers and your receipts" : "Tikka Plus and your receipts"))(dropsReady(vouchers, new Date())), Icon: Wallet },
    { href: "/app/settings/account", label: "Account", meta: "Alerts, daily summary, sign-in", Icon: UserRound },
  ];
  return (
    <div className="mx-auto grid max-w-3xl gap-6 px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
      <h1 className="text-heading">Settings</h1>
      {group("Your business", business)}
      {LIMITED_OFFERS && group("Limited offers", drops)}
      {group("Your account", you)}
      {group("Help", [{ href: "/help", label: "Help", meta: "Guides for every screen, and how to reach us", Icon: CircleHelp }])}
    </div>
  );
}

export default function SettingsHub() {
  return (
    <Suspense fallback={<LoadingGrid className="mx-auto max-w-3xl" />}>
      <Hub />
    </Suspense>
  );
}
