import { Suspense } from "react";
import { Analytics } from "@/components/analytics/Analytics";
import { getBusiness, isDbId } from "@/lib/data";
import { getSessionUser } from "@/lib/session";
import { APP_METADATA } from "@/lib/splash";

export const metadata = APP_METADATA;

// Everything under /app (the dashboard, setup, the counter screen) loads analytics; nothing public
// does (lib/analytics.ts). Off without NEXT_PUBLIC_POSTHOG_KEY. Tikka admins and the demo are left out.

async function AnalyticsGate() {
  if (!process.env.NEXT_PUBLIC_POSTHOG_KEY) return null;
  const user = await getSessionUser();
  if (user?.isAdmin) return null;
  const b = user ? await getBusiness(user).catch(() => null) : null;
  if (user && (!isDbId(user.id) || (b && !isDbId(b.id)))) return null;
  return <Analytics who={{ businessId: b?.id ?? null, role: user?.role === "staff" ? "staff" : user ? "owner" : null }} />;
}

export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      {children}
      <Suspense fallback={null}>
        <AnalyticsGate />
      </Suspense>
    </>
  );
}
