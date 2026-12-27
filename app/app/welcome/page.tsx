import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { getBusiness, isDbId } from "@/lib/data";
import { getSessionUser } from "@/lib/session";
import { dbInviteAcceptPath } from "@/lib/team-db";

export const metadata: Metadata = { title: "Welcome" };

// Where sign-up and its emails land: on to setup, the dashboard, or the business that invited them.
async function SendOn(): Promise<null> {
  const user = await getSessionUser();
  if (!user) redirect("/sign-in");
  // Invited staff who land here (an old confirmation link, or signing up on their own) join the
  // business that invited them instead of setting up one of their own.
  const invite = isDbId(user.id) ? await dbInviteAcceptPath(user.email).catch(() => null) : null;
  if (invite) redirect(invite);
  if (user.role !== "owner") redirect("/app/redeem");
  redirect((await getBusiness(user)) ? "/app" : "/app/start");
}

export default function WelcomePage() {
  return (
    <Suspense fallback={<div className="min-h-dvh bg-night" />}>
      <SendOn />
    </Suspense>
  );
}
