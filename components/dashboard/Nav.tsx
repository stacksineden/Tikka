"use client";

import { SparkButton } from "@/components/spark/SparkButton";
import { Banknote,Cake,CalendarCog,CalendarDays,CalendarHeart,CalendarRange,ChartColumn,ChevronDown,CircleHelp,FileText,Globe,HandCoins,Handshake,HandHeart,Images,Landmark,Layers,LogOut,MapPin,Menu,MessageCircleHeart,MessageSquareText,Package,QrCode,ScanLine,Settings,ShieldCheck,Sparkles,Stamp,Sun,Tag,Users,UsersRound,Wallet,X,type LucideIcon } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect,useRef,useState } from "react";
import { signOut } from "@/app/(auth)/actions";
import { BEST_DAYS,FRIEND_PITCH,LIMITED_OFFERS,PREPAID_VISITS,READY_POSTS,SEARCH_PITCH,TEAM_PAY,YOUR_CIRCLE } from "@/lib/features";

type Item = { href: string; label: string; Icon: LucideIcon };

/**
 * The menus follow a beauty owner's work (27 Dec 2026, "speak their language"): her day,
 * getting booked, bringing them back, her money, her page. One list for the desktop sidebar (with the
 * group headings) and the phone's More sheet (without "Your day", which is the tab bar), so the two never
 * drift apart. `less` is what's used now and then: folded behind "See N more".
 */
type NewItem = Item & { less?: true };
export type NavGroup = { title: string; items: NewItem[] };
export const NAV_GROUPS: NavGroup[] = [
  {
    title: "Your day",
    items: [
      { href: "/app", label: "Today", Icon: Sun },
      { href: "/app/bookings", label: "Calendar", Icon: CalendarDays },
      { href: "/app/leads", label: "Clients", Icon: Users },
      { href: "/app/money", label: "Money", Icon: Wallet },
    ],
  },
  {
    title: "Get booked",
    items: [
      ...(READY_POSTS ? [{ href: "/app/posts", label: "Ready posts", Icon: Images }] : []),
      { href: "/app/quotes", label: "Quotes", Icon: FileText },
      { href: "/app/price-offers", label: "Price offers", Icon: Tag },
      ...(LIMITED_OFFERS ? [{ href: "/app/drops", label: "Limited offers", Icon: Layers }] : []),
      { href: "/app/reviews", label: "Reviews", Icon: MessageSquareText },
      ...(SEARCH_PITCH ? [{ href: "/app/settings/listing", label: "Tikka listing", Icon: MapPin }] : []),
      // The posters are for limited offers.
      { href: "/app/posters/cards", label: LIMITED_OFFERS ? "Cards & posters" : "Business cards", Icon: QrCode, less: true },
    ],
  },
  {
    title: "Bring them back",
    items: [
      { href: "/app/follow-up", label: "Who to message", Icon: MessageCircleHeart },
      { href: "/app/loyalty", label: "Loyalty card", Icon: Stamp },
      // Back in the menus since 24 Dec 2026 (lib/features.ts).
      ...(FRIEND_PITCH ? [{ href: "/app/friends", label: "Bring a friend", Icon: HandHeart }] : []),
      { href: "/app/birthdays", label: "Birthdays", Icon: Cake },
      ...(PREPAID_VISITS ? [{ href: "/app/packages", label: "Prepaid visits", Icon: Package }] : []),
    ],
  },
  {
    title: "Your money",
    items: [
      { href: "/app/settings/get-paid", label: "Get paid", Icon: Banknote },
      { href: "/app/report", label: "Monthly report", Icon: ChartColumn },
      ...(BEST_DAYS ? [{ href: "/app/best-days", label: "Best days", Icon: CalendarRange, less: true as const }] : []),
      { href: "/app/statement", label: "Business statement", Icon: Landmark, less: true },
      ...(TEAM_PAY ? [{ href: "/app/team-pay", label: "Team pay", Icon: HandCoins, less: true as const }] : []),
    ],
  },
  {
    title: "Your page and team",
    items: [
      { href: "/app/page", label: "Your page", Icon: Globe },
      { href: "/app/gallery", label: "Gallery", Icon: Images },
      { href: "/app/bookings?edit=1", label: "Booking settings", Icon: CalendarCog },
      { href: "/app/settings/team", label: "Team", Icon: UsersRound },
      ...(YOUR_CIRCLE ? [{ href: "/app/circle", label: "Your circle", Icon: Handshake, less: true as const }] : []),
      // Staff's screen; owners check codes on Today.
      { href: "/app/redeem", label: "Check a code", Icon: ScanLine, less: true },
    ],
  },
  {
    title: "Account",
    items: [
      { href: "/app/plus", label: "Your plan", Icon: Sparkles },
      { href: "/app/settings", label: "Settings", Icon: Settings },
      { href: "/help", label: "Help", Icon: CircleHelp },
      { href: "/app/year", label: "Your year on Tikka", Icon: CalendarHeart, less: true },
    ],
  },
];
export const NAV: Item[] = NAV_GROUPS.flatMap((g) => g.items);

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
  /** On Tikka Plus until then (only while it lasts): the Plus badge by the business's name. */
  plusUntil?: string;
  /** They're on Tikka Pro (plusUntil is then when Pro ends). */
  pro?: boolean;
  /** Not read any more (everyone has the same menus since 27 Dec 2026); the picture pages in app/dev still pass it. */
  newDirection?: boolean;
  /** Spark (lib/features.ts SPARK_ON): owners of new-setup businesses. */
  spark?: boolean;
  /** The assistant's name (lib/assistant-name.ts): Spark unless the owner named it. */
  assistantName?: string;
}

/** "Plus" or "Pro" by the business's name while Tikka Plus lasts, like a plan badge; it opens the Plus page. */
export function PlusBadge({ account, until = false }: { account: AccountSummary | null; until?: boolean }) {
  if (!account?.plusUntil || account.staff) return null;
  const end = new Intl.DateTimeFormat("en-NG", { timeZone: "Africa/Lagos", day: "numeric", month: "short" }).format(new Date(account.plusUntil));
  return (
    <Link
      href="/app/plus"
      className="inline-flex min-h-7 shrink-0 items-center gap-1 rounded-pill bg-brand px-2.5 text-[12px] leading-none font-semibold text-on-brand"
      aria-label={`On Tikka ${account.pro ? "Pro" : "Plus"} until ${end}`}
    >
      <Sparkles size={13} aria-hidden="true" /> {account.pro ? "Pro" : "Plus"}{until ? ` · until ${end}` : ""}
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

export function SideNav({ staff = false, admin = false }: { staff?: boolean; admin?: boolean }) {
  return <SideNavList path={usePathname()} staff={staff} admin={admin} />;
}

/** The sidebar links for a given path. With path="" it's the plain version shown while the page loads.
 *  Staff only ever see Redeem (and Help). */
export function SideNavList({ path, staff = false, admin = false }: { path: string; staff?: boolean; admin?: boolean }) {
  const adminRow: Item[] = admin && !staff ? [{ href: "/admin", label: "Admin", Icon: ShieldCheck }] : [];
  const [all, setAll] = useState(false);
  const groups: { title?: string; items: NewItem[] }[] = staff
    ? [{ items: NAV.filter((n) => n.href === "/app/redeem" || n.href === "/help") }]
    : NAV_GROUPS.map((g, i, all) => (i === all.length - 1 ? { ...g, items: [...g.items, ...adminRow] } : g));
  // One link is "here": the longest match (so Booking settings doesn't also light up Calendar's).
  const here = groups
    .flatMap((g) => g.items)
    .filter((n) => isActive(path, n.href.split("?")[0]))
    .sort((a, b) => b.href.length - a.href.length)[0]?.href;
  const less = groups.flatMap((g) => g.items).filter((n) => n.less);
  const shown = all || less.some((n) => n.href === here);
  return (
    <nav aria-label="Dashboard" className="grid gap-4">
      {groups.map((g, i) => (
        <div key={g.title ?? i} className="grid gap-0.5">
          {g.title && <h2 className="text-caption px-3 pb-1 font-semibold text-ink-muted">{g.title}</h2>}
          {g.items.filter((n) => shown || !n.less).map(({ href, label, Icon }) => {
            const active = href === here && !href.includes("?");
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
        </div>
      ))}
      {less.length > 0 && !shown && (
        <button type="button" onClick={() => setAll(true)} className="text-body flex h-10 items-center gap-3 rounded-md px-3 font-medium text-ink-muted hover:bg-surface-sunken hover:text-ink">
          <ChevronDown size={20} strokeWidth={1.75} aria-hidden="true" /> See {less.length} more
        </button>
      )}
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
      {account?.spark && !staff && <SparkButton kind="header" name={account.assistantName} />}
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

// Everything that isn't one of the four tabs lights up More.
const MORE_PATHS = NAV_GROUPS.slice(1).flatMap((g) => g.items.map((n) => n.href.split("?")[0])).filter((h) => h.startsWith("/app/") && h !== "/app/bookings");

/** Bottom tab bar on phones. */
export function BottomNav({ account }: { account: AccountSummary | null }) {
  return <BottomBar account={account} path={usePathname()} />;
}

/** The phone tab bar for a given path. With path="" it's the plain version shown while the page loads. */
export function BottomBar({ account, path }: { account: AccountSummary | null; path: string }) {
  const [open, setOpen] = useState(false);
  const moreActive = MORE_PATHS.some((p) => path.startsWith(p));
  // Today · Calendar · Clients · Money · More; checking a code is on Today.
  const tabs = ["/app", "/app/bookings", "/app/leads", "/app/money"].map((href) => NAV.find((n) => n.href === href)!);

  return (
    <>
      <nav
        aria-label="Dashboard"
        className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-surface-raised pb-[env(safe-area-inset-bottom)] lg:hidden"
      >
        <ul className="grid grid-cols-5">
          {tabs.map(({ href, label, Icon }) => {
            const active = isActive(path, href);
            return (
              <li key={href}>
                <Link
                  href={href}
                  aria-current={active ? "page" : undefined}
                  className={`flex h-16 flex-col items-center justify-center gap-0.5 text-[11px] font-semibold ${
                    active ? "text-brand" : "text-ink-muted"
                  }`}
                >
                  <span className="grid size-10 place-items-center">
                    <Icon size={22} strokeWidth={1.75} aria-hidden="true" />
                  </span>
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
  const [all, setAll] = useState(false);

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

  type Row = { href: string; label: string; Icon: LucideIcon; badge?: string; less?: true };
  type Group = { title?: string; rows: Row[] };
  const rating = account?.rating ? `★ ${account.rating}` : undefined;
  const admin: Row[] = account?.admin ? [{ href: "/admin", label: "Admin", Icon: ShieldCheck }] : [];
  // Short labels on big tiles in three groups, so the whole sheet fits on a phone
  // without scrolling and the close button never leaves the screen.
  // The same groups as the sidebar, without "Your day" (the tab bar), with this business's badges.
  const badges: Record<string, string | undefined> = {
    "/app/drops": account?.dropLive ? "Live" : undefined,
    "/app/reviews": rating,
    "/app/plus": account?.plusUntil ? "On" : undefined,
  };
  const groups: Group[] = NAV_GROUPS.slice(1).map((g, i, all) => ({
    title: g.title,
    rows: [...g.items.map((n) => ({ ...n, badge: badges[n.href] })), ...(i === all.length - 1 ? admin : [])],
  }));

  const less = groups.flatMap((g) => g.rows).filter((r) => r.less);
  const shown = all || less.some((r) => path.startsWith(r.href));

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
                {g.rows.filter((r) => shown || !r.less).map(({ href, label, Icon, badge }) => {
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

          {less.length > 0 && !shown && (
            <button type="button" onClick={() => setAll(true)} className="text-label mt-3 flex min-h-12 w-full items-center justify-center gap-2 rounded-card bg-surface-sunken text-ink">
              See {less.length} more <ChevronDown size={18} aria-hidden="true" />
            </button>
          )}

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
