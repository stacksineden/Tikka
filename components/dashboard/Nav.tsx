"use client";

import {
  Banknote,
  CalendarDays,
  CircleHelp,
  Globe,
  QrCode,
  ShieldCheck,
  Wallet,
  House,
  Landmark,
  Layers,
  LogOut,
  Menu,
  HandHeart,
  MessageCircleHeart,
  MessageSquareText,
  ScanLine,
  Settings,
  Sun,
  Users,
  UsersRound,
  X,
  type LucideIcon,
  MapPin,
  Sparkles,
  Stamp,
} from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { signOut } from "@/app/(auth)/actions";
import { FRIEND_PITCH, SEARCH_PITCH } from "@/lib/features";

type Item = { href: string; label: string; Icon: LucideIcon };

export const NAV: Item[] = [
  { href: "/app", label: "Home", Icon: House },
  { href: "/app/drops", label: "Drops", Icon: Layers },
  { href: "/app/bookings", label: "Bookings", Icon: CalendarDays },
  { href: "/app/leads", label: "Customers", Icon: Users },
  { href: "/app/money", label: "Money", Icon: Banknote },
  { href: "/app/reviews", label: "Reviews", Icon: MessageSquareText },
  { href: "/app/page", label: "Your page", Icon: Globe },
  { href: "/app/posters/cards", label: "Cards & posters", Icon: QrCode },
  { href: "/app/redeem", label: "Redeem", Icon: ScanLine },
  { href: "/app/settings", label: "Settings", Icon: Settings },
  { href: "/help", label: "Help", Icon: CircleHelp },
];

/** NEW DIRECTION, stage 2: the new tabs for businesses from the new setup (demo only for now). */
export const NAV_NEW: Item[] = [
  { href: "/app", label: "Today", Icon: Sun },
  { href: "/app/bookings", label: "Calendar", Icon: CalendarDays },
  { href: "/app/leads", label: "Customers", Icon: Users },
  { href: "/app/follow-up", label: "Follow up", Icon: MessageCircleHeart },
  { href: "/app/money", label: "Money", Icon: Wallet },
  { href: "/app/check-payments", label: "Check payments", Icon: Landmark },
  { href: "/app/loyalty", label: "Loyalty card", Icon: Stamp },
  // Frozen (lib/features.ts): in Settings while it isn't pitched.
  ...(FRIEND_PITCH ? [{ href: "/app/friends", label: "Bring a friend", Icon: HandHeart }] : []),
  { href: "/app/page", label: "Your page", Icon: Globe },
  { href: "/app/redeem", label: "Check a code", Icon: ScanLine },
  { href: "/app/drops", label: "Drops", Icon: Layers },
  { href: "/app/reviews", label: "Reviews", Icon: MessageSquareText },
  { href: "/app/posters/cards", label: "Cards & posters", Icon: QrCode },
  { href: "/app/plus", label: "Tikka Plus", Icon: Sparkles },
  { href: "/app/settings", label: "Settings", Icon: Settings },
  { href: "/help", label: "Help", Icon: CircleHelp },
];

/** What the account areas show. Comes from the server; null while it streams in. */
export interface AccountSummary {
  businessName: string | null;
  initials: string;
  logoUrl?: string;
  brandColor?: string;
  onBrandColor?: string;
  email: string;
  rating?: number;
  reviewCount?: number;
  /** Drops the business can publish without paying (never called vouchers in the UI). */
  dropsReady?: number;
  /** A drop is running now: "Live" on Drops in the More sheet. */
  dropLive?: boolean;
  staff?: boolean;
  /** DEMO: profiles.is_admin; shows the Admin link. */
  admin?: boolean;
  /** NEW DIRECTION: set up with the new setup, so the new tabs show. */
  newDirection?: boolean;
  /** On Tikka Plus until then (only while it lasts): the Plus badge by the business's name. */
  plusUntil?: string;
}

/** "Plus" by the business's name while Tikka Plus lasts, like a plan badge; it opens the Plus page. */
export function PlusBadge({ account, until = false }: { account: AccountSummary | null; until?: boolean }) {
  if (!account?.plusUntil || account.staff) return null;
  const end = new Intl.DateTimeFormat("en-NG", { timeZone: "Africa/Lagos", day: "numeric", month: "short" }).format(new Date(account.plusUntil));
  return (
    <Link
      href="/app/plus"
      className="inline-flex min-h-7 shrink-0 items-center gap-1 rounded-pill bg-brand px-2.5 text-[12px] leading-none font-semibold text-on-brand"
      aria-label={`On Tikka Plus until ${end}`}
    >
      <Sparkles size={13} aria-hidden="true" /> Plus{until ? ` · until ${end}` : ""}
    </Link>
  );
}

function isActive(path: string, href: string) {
  return href === "/app" ? path === "/app" : path.startsWith(href);
}

export function BusinessAvatar({ account, size = 36 }: { account: AccountSummary | null; size?: number }) {
  const branded = account?.businessName && account.brandColor;
  return (
    <span
      className={`grid shrink-0 place-items-center rounded-pill font-extrabold ${branded ? "" : "bg-brand-soft text-brand"}`}
      style={{
        width: size,
        height: size,
        fontSize: size * 0.36,
        ...(branded ? { background: account.brandColor, color: account.onBrandColor } : {}),
      }}
      aria-hidden="true"
    >
      {account?.logoUrl ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={account.logoUrl} alt="" className="size-full rounded-pill object-cover" />
      ) : (
        (account?.initials ?? "")
      )}
    </span>
  );
}

/* ------------------------------------------------------------ desktop */

export function SideNav({ staff = false, admin = false, newDirection = false }: { staff?: boolean; admin?: boolean; newDirection?: boolean }) {
  return <SideNavList path={usePathname()} staff={staff} admin={admin} newDirection={newDirection} />;
}

/** The sidebar links for a given path. With path="" it's the plain version shown while the page loads.
 *  Staff only ever see Redeem (and Help). */
export function SideNavList({ path, staff = false, admin = false, newDirection = false }: { path: string; staff?: boolean; admin?: boolean; newDirection?: boolean }) {
  const links = (newDirection ? NAV_NEW : NAV).filter((n) => !staff || n.href === "/app/redeem" || n.href === "/help");
  return (
    <nav aria-label="Dashboard" className="grid gap-0.5">
      {(admin && !staff ? [...links, { href: "/admin", label: "Admin", Icon: ShieldCheck }] : links).map(({ href, label, Icon }) => {
        const active = isActive(path, href);
        return (
          <Link
            key={href}
            href={href}
            aria-current={active ? "page" : undefined}
            className={`text-body flex h-10 items-center gap-3 rounded-md px-3 font-medium transition-colors ${
              active ? "bg-brand-soft text-brand" : "text-ink-muted hover:bg-surface-sunken hover:text-ink"
            }`}
          >
            <Icon size={20} strokeWidth={1.75} aria-hidden="true" />
            {label}
          </Link>
        );
      })}
    </nav>
  );
}

/* ------------------------------------------------------------- mobile */

/** Top bar on phones: which business you're in, and a quick way to the More sheet. */
export function MobileHeader({ account, staff = false }: { account: AccountSummary | null; staff?: boolean }) {
  return (
    <header className="sticky top-0 z-20 flex h-14 items-center gap-3 border-b border-line bg-surface-raised px-4 lg:hidden">
      <Link href={staff ? "/app/redeem" : "/app"} className="flex min-w-0 flex-1 items-center gap-2.5" aria-label={staff ? "Redeem" : "Dashboard home"}>
        <BusinessAvatar account={account} size={32} />
        <span className="text-label min-w-0 truncate text-[15px] text-ink">
          {account ? (account.businessName ?? "Your business") : ""}
        </span>
      </Link>
      <PlusBadge account={account} />
      {staff && (
        <form action={signOut}>
          <button type="submit" className="text-label inline-flex min-h-11 items-center gap-1.5 rounded-md px-2 text-ink-muted">
            <LogOut size={18} aria-hidden="true" />
            Sign out
          </button>
        </form>
      )}
    </header>
  );
}

const MORE_PATHS_NEW = ["/app/drops", "/app/redeem", "/app/reviews", "/app/page", "/app/posters", "/app/settings"];
const MORE_PATHS = ["/app/drops", "/app/money", "/app/reviews", "/app/page", "/app/posters", "/app/settings"];

/** Bottom tab bar on phones. Redeem sits in the middle: it's what gets used at the counter. */
export function BottomNav({ account }: { account: AccountSummary | null }) {
  return <BottomBar account={account} path={usePathname()} />;
}

/** The phone tab bar for a given path. With path="" it's the plain version shown while the page loads. */
export function BottomBar({ account, path }: { account: AccountSummary | null; path: string }) {
  const [open, setOpen] = useState(false);
  const fresh = !!account?.newDirection;
  const moreActive = (fresh ? MORE_PATHS_NEW : MORE_PATHS).some((p) => path.startsWith(p));
  // Bookings is checked every day; Drops (set up now and then) lives in More.
  // NEW DIRECTION: Today · Calendar · Customers · Money · More; checking a code is on Today.
  const tabs = fresh
    ? ["/app", "/app/bookings", "/app/leads", "/app/money"].map((href) => NAV_NEW.find((n) => n.href === href)!)
    : ["/app", "/app/bookings", "/app/redeem", "/app/leads"].map((href) => NAV.find((n) => n.href === href)!);

  return (
    <>
      <nav
        aria-label="Dashboard"
        className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-surface-raised pb-[env(safe-area-inset-bottom)] lg:hidden"
      >
        <ul className="grid grid-cols-5">
          {tabs.map(({ href, label, Icon }) => {
            const active = isActive(path, href);
            const redeem = href === "/app/redeem";
            return (
              <li key={href}>
                <Link
                  href={href}
                  aria-current={active ? "page" : undefined}
                  className={`flex h-16 flex-col items-center justify-center gap-0.5 text-[11px] font-semibold ${
                    active ? "text-brand" : "text-ink-muted"
                  }`}
                >
                  {redeem ? (
                    <span className="grid size-10 place-items-center rounded-pill bg-brand text-on-brand shadow-raised">
                      <Icon size={20} aria-hidden="true" />
                    </span>
                  ) : (
                    <span className="grid size-10 place-items-center">
                      <Icon size={22} strokeWidth={1.75} aria-hidden="true" />
                    </span>
                  )}
                  {label}
                </Link>
              </li>
            );
          })}
          <li>
            <button
              type="button"
              onClick={() => setOpen(true)}
              aria-haspopup="dialog"
              aria-expanded={open}
              className={`flex h-16 w-full flex-col items-center justify-center gap-0.5 text-[11px] font-semibold ${
                moreActive ? "text-brand" : "text-ink-muted"
              }`}
            >
              <span className="grid size-10 place-items-center">
                <Menu size={22} strokeWidth={1.75} aria-hidden="true" />
              </span>
              More
            </button>
          </li>
        </ul>
      </nav>
      <MoreSheet open={open} onClose={() => setOpen(false)} account={account} path={path} />
    </>
  );
}

function MoreSheet({ open, onClose, account, path }: { open: boolean; onClose: () => void; account: AccountSummary | null; path: string }) {
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);

  // Close after navigating to another page.
  const lastPath = useRef(path);
  useEffect(() => {
    if (lastPath.current !== path) onClose();
    lastPath.current = path;
  }, [path, onClose]);

  type Row = { href: string; label: string; Icon: LucideIcon; badge?: string };
  type Group = { title?: string; rows: Row[] };
  const rating = account?.rating ? `★ ${account.rating}` : undefined;
  const admin: Row[] = account?.admin ? [{ href: "/admin", label: "Admin", Icon: ShieldCheck }] : [];
  // Short labels on big tiles in three groups, so the whole sheet fits on a phone
  // without scrolling and the close button never leaves the screen.
  const groups: Group[] = account?.newDirection ? [
    {
      // Drops first: the way to bring in new customers (with Tikka Plus), live or not.
      title: "Get more customers",
      rows: [
        { href: "/app/drops", label: "Drops", Icon: Layers, badge: account?.dropLive ? "Live" : undefined },
        { href: "/app/follow-up", label: "Follow up", Icon: MessageCircleHeart },
        { href: "/app/loyalty", label: "Loyalty card", Icon: Stamp },
        ...(FRIEND_PITCH ? [{ href: "/app/friends", label: "Bring a friend", Icon: HandHeart }] : []),
        { href: "/app/posters/cards", label: "Cards & posters", Icon: QrCode },
        ...(SEARCH_PITCH ? [{ href: "/app/settings/listing", label: "Tikka listing", Icon: MapPin }] : []),
      ],
    },
    {
      title: "Your business",
      rows: [
        { href: "/app/page", label: "Your page", Icon: Globe },
        { href: "/app/bookings?edit=1", label: "Booking settings", Icon: CalendarDays },
        { href: "/app/settings/get-paid", label: "Get paid", Icon: Banknote },
        { href: "/app/redeem", label: "Check a code", Icon: ScanLine },
        { href: "/app/settings/team", label: "Team", Icon: UsersRound },
        { href: "/app/reviews", label: "Reviews", Icon: MessageSquareText, badge: rating },
      ],
    },
    {
      title: "Account",
      rows: [
        { href: "/app/plus", label: "Tikka Plus", Icon: Sparkles, badge: account?.plusUntil ? "On" : undefined },
        { href: "/app/settings", label: "Settings", Icon: Settings },
        { href: "/help", label: "Help", Icon: CircleHelp },
        ...admin,
      ],
    },
  ] : [
    {
      rows: [
        { href: "/app/drops", label: "Drops", Icon: Layers, badge: account?.dropLive ? "Live" : undefined },
        { href: "/app/money", label: "Money", Icon: Banknote },
        { href: "/app/reviews", label: "Reviews", Icon: MessageSquareText, badge: rating },
        {
          href: "/app/settings/payments",
          label: "Paid to Tikka",
          Icon: Wallet,
          badge: account?.dropsReady ? `${account.dropsReady} ready` : undefined,
        },
        { href: "/app/page", label: "Your page", Icon: Globe },
        { href: "/app/posters/cards", label: "Cards & posters", Icon: QrCode },
        { href: "/app/settings/team", label: "Team", Icon: UsersRound },
        { href: "/app/settings", label: "Settings", Icon: Settings },
        { href: "/help", label: "Help", Icon: CircleHelp },
        ...admin,
      ],
    },
  ];

  return (
    <dialog
      ref={ref}
      onClose={onClose}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose(); // tap on the backdrop
      }}
      aria-label="More"
      className="sheet m-0 mt-auto w-full max-w-none bg-transparent p-0 lg:hidden"
    >
      <div className="flex max-h-[92dvh] flex-col rounded-t-[24px] bg-surface-raised text-ink">
        {/* The header stays put while the list scrolls, so Close is always in sight. */}
        <div className="shrink-0 px-4 pt-3">
          <div className="mx-auto mb-3 h-1 w-10 rounded-pill bg-line-strong/40" aria-hidden="true" />
          <div className="flex items-center gap-3 px-1 pb-3">
            <BusinessAvatar account={account} size={40} />
            <div className="min-w-0 flex-1">
              <div className="text-title truncate text-[17px] leading-6">{account?.businessName ?? "Your business"}</div>
              <div className="text-caption truncate text-ink-muted">{account?.email}</div>
              {account?.plusUntil && (
                <div className="mt-1.5">
                  <PlusBadge account={account} until />
                </div>
              )}
            </div>
            <button
              type="button"
              onClick={onClose}
              className="grid size-11 shrink-0 place-items-center rounded-pill bg-surface-sunken text-ink"
              aria-label="Close"
            >
              <X size={22} aria-hidden="true" />
            </button>
          </div>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pb-[calc(16px+env(safe-area-inset-bottom))]">
          {groups.map((g, i) => (
            <section key={g.title ?? i} className={i ? "mt-4" : ""}>
              {g.title && <h2 className="text-caption mb-2 px-1 font-semibold text-ink-muted">{g.title}</h2>}
              <ul className="grid grid-cols-3 gap-2">
                {g.rows.map(({ href, label, Icon, badge }) => {
                  const base = href.split("?")[0];
                  const active = path === base || (base !== "/app/settings" && path.startsWith(base));
                  return (
                    <li key={href}>
                      <Link
                        href={href}
                        onClick={onClose}
                        aria-current={active ? "page" : undefined}
                        className={`flex min-h-[76px] flex-col items-center justify-center gap-1.5 rounded-card border px-1.5 py-2 text-center ${
                          active ? "border-brand bg-brand-soft" : "border-line active:bg-surface-sunken"
                        }`}
                      >
                        <Icon size={22} strokeWidth={1.75} className={active ? "text-brand" : "text-ink-muted"} aria-hidden="true" />
                        <span className="text-[13px] font-semibold leading-tight">{label}</span>
                        {badge === "Live" ? (
                          <span className="inline-flex items-center gap-1 text-[11px] leading-none font-semibold text-success">
                            <span className="size-1.5 rounded-pill bg-success" aria-hidden="true" />
                            Live
                          </span>
                        ) : (
                          badge && <span className="text-[11px] leading-none text-ink-muted">{badge}</span>
                        )}
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </section>
          ))}

          <form action={signOut} className="mt-4">
            <button
              type="submit"
              className="text-body flex min-h-12 w-full items-center justify-center gap-2 rounded-card border border-line px-4 font-semibold text-danger active:bg-surface-sunken"
            >
              <LogOut size={20} strokeWidth={1.75} aria-hidden="true" />
              Sign out
            </button>
          </form>
        </div>
      </div>
    </dialog>
  );
}
