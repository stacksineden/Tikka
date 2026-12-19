import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { BottomBar, SideNavList, type AccountSummary } from "@/components/dashboard/Nav";

// DEV ONLY: the new-setup menus in the order of the owner's day, for checking without a new-setup
// account. Wide screens: the sidebar as it shows on /app/follow-up. Phones: the tab bar; tap More
// for the sheet. ?path= picks which page is "here".

const ACCOUNT: AccountSummary = {
  businessName: "Glow Studio",
  initials: "GS",
  email: "owner@glowstudio.ng",
  rating: 4.8,
  dropLive: true,
  newDirection: true,
  plusUntil: "2027-01-18T00:00:00Z",
};

export default function Page({ searchParams }: { searchParams: Promise<{ path?: string }> }) {
  if (process.env.NODE_ENV === "production") notFound();
  return (
    <Suspense>
      <Menus searchParams={searchParams} />
    </Suspense>
  );
}

async function Menus({ searchParams }: { searchParams: Promise<{ path?: string }> }) {
  await connection();
  const path = (await searchParams).path ?? "/app/follow-up";
  return (
    <div className="min-h-dvh bg-surface">
      <aside className="hidden w-64 border-r border-line bg-surface-raised p-4 lg:block">
        <SideNavList path={path} newDirection />
      </aside>
      <p className="text-body p-4 lg:hidden">Tap More below to see the sheet.</p>
      <BottomBar account={ACCOUNT} path={path} />
    </div>
  );
}
