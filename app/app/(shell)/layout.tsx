import Link from "next/link";
import { Suspense } from "react";
import { signOut } from "@/app/(auth)/actions";
import { BottomBar,BottomNav,BusinessAvatar,MobileHeader,PlusBadge,SideNav,SideNavList,type AccountSummary } from "@/components/dashboard/Nav";
import { Toasts } from "@/components/ui/Toast";
import { hasPlus, planOf } from "@/lib/plus";
import { Logo } from "@/components/site/Logo";
import { getBusiness,getDrops,getVouchers } from "@/lib/data";
import { dropsReady } from "@/lib/vouchers";
import { getSessionUser } from "@/lib/session";
import { SPARK_ON } from "@/lib/features";
import { assistantName } from "@/lib/assistant-name";
import { SparkButton } from "@/components/spark/SparkButton";
import { SparkPanel } from "@/components/spark/SparkPanel";

async function getAccount(): Promise<AccountSummary | null> {
  const user = await getSessionUser();
  if (!user) return null;
  const owner = user.role === "owner";
  const [b, vouchers, drops] = await Promise.all([getBusiness(user), owner ? getVouchers(user) : [], owner ? getDrops(user).catch(() => []) : []]);
  const staff = user.role === "staff";
  if (!b) return { businessName: null, initials: (user.name[0] ?? "T").toUpperCase(), email: user.email, staff };
  return {
    businessName: b.name,
    initials: b.initials,
    logoUrl: b.logoUrl,
    brandColor: b.brandColor,
    onBrandColor: b.onBrandColor,
    email: user.email,
    rating: b.rating,
    reviewCount: b.reviewCount,
    dropsReady: dropsReady(vouchers, new Date()),
    dropLive: drops.some((x) => x.status === "live"),
    admin: !!user.isAdmin,
    staff,
    plusUntil: planOf(b) === "pro" ? b.proUntil : hasPlus(b) ? b.plusUntil : undefined,
    pro: planOf(b) === "pro",
    spark: SPARK_ON && owner,
    assistantName: assistantName(b),
  };
}

/** Spark: the panel (once) and, on wide screens, "Ask Spark" under the logo. */
async function SparkMount({ side = false }: { side?: boolean }) {
  if (!SPARK_ON) return null;
  const account = await getAccount();
  if (!account?.spark) return null;
  return side ? (
    <div className="mt-5">
      <SparkButton kind="side" name={account.assistantName} />
    </div>
  ) : (
    <SparkPanel name={account.assistantName} />
  );
}

async function SideAccount() {
  const account = await getAccount();
  return (
    <div className="flex items-center gap-3 rounded-md p-2">
      <BusinessAvatar account={account} />
      <div className="min-w-0 flex-1">
        <div className="text-label truncate text-ink">{account?.businessName ?? "Your business"}</div>
        <div className="text-caption truncate text-ink-muted">{account?.email}</div>
        {account?.plusUntil && (
          <div className="mt-1.5">
            <PlusBadge account={account} until />
          </div>
        )}
      </div>
    </div>
  );
}

async function MobileChrome() {
  const account = await getAccount();
  // Staff only use Redeem: no tab bar, just who they're redeeming for and sign out.
  if (account?.staff) return <MobileHeader account={account} staff />;
  return (
    <>
      <MobileHeader account={account} />
      <BottomNav account={account} />
    </>
  );
}

async function SideNavForRole() {
  const user = await getSessionUser();
  return <SideNav staff={user?.role === "staff"} admin={!!user?.isAdmin} />;
}

export default function ShellLayout({ children }: LayoutProps<"/app">) {
  return (
    <div className="min-h-dvh bg-surface lg:grid lg:grid-cols-[248px_1fr]">
      <aside className="sticky top-0 hidden h-dvh flex-col border-r border-line bg-surface-raised px-3 py-5 lg:flex">
        <Link href="/app" className="px-3" aria-label="Tikka dashboard home">
          <Logo height={26} priority />
        </Link>
        <Suspense fallback={null}>
          <SparkMount side />
        </Suspense>
        {/* The links scroll on short screens, so the account and Sign out always stay in view. */}
        <div className="-mx-1 mt-6 min-h-0 flex-1 overflow-y-auto px-1 pb-2">
          <Suspense fallback={<SideNavList path="" />}>
            <SideNavForRole />
          </Suspense>
        </div>
        <div className="border-t border-line pt-3">
          <Suspense fallback={<div className="h-[53px]" />}>
            <SideAccount />
          </Suspense>
          <form action={signOut}>
            <button type="submit" className="text-label mt-1 h-10 w-full rounded-md px-3 text-left text-ink-muted hover:bg-surface-sunken hover:text-ink">
              Sign out
            </button>
          </form>
        </div>
      </aside>

      {/* Phones: the account-aware top bar and tab bar stream in; until then they render without the business. */}
      <Suspense
        fallback={
          <>
            <MobileHeader account={null} />
            <BottomBar account={null} path="" />
          </>
        }
      >
        <MobileChrome />
      </Suspense>

      <Suspense fallback={null}>
        <SparkMount />
      </Suspense>

      {/* What was just tapped is happening, or happened (lib/toast.ts). */}
      <Toasts />

      <div className="min-w-0 pb-[calc(88px+env(safe-area-inset-bottom))] lg:col-start-2 lg:row-start-1 lg:pb-0">{children}</div>
    </div>
  );
}
