import { TEAM_PAY } from "@/lib/features";
import type { Metadata } from "next";
import { ShieldCheck } from "lucide-react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { cancelInviteAction } from "@/app/app/actions";
import { SettingsPage } from "@/components/settings/SettingsPage";
import { InviteStaffForm, RemoveStaffButton } from "@/components/team/TeamForms";
import { PeopleEditor } from "@/components/team/PeopleEditor";
import { PlusGate } from "@/components/plus/PlusGate";
import { getBookingPeople, getChooseState } from "@/lib/bookings-data";
import { getBusiness, getTeam, isDbId } from "@/lib/data";
import { planOf, plusUnlocked } from "@/lib/plus";
import { shortDate } from "@/lib/format";
import { getOwnerUser } from "@/lib/session";
import { LoadingGrid } from "@/components/ui/Loading";

export const metadata: Metadata = { title: "Team" };

async function Team() {
  const user = await getOwnerUser();
  if (!user) redirect("/app/redeem");
  const team = await getTeam(user);
  if (!team) redirect("/app/redeem");
  const [people, b, choose] = await Promise.all([getBookingPeople(user), getBusiness(user), getChooseState(user)]);
  const locked = !b || !plusUnlocked(b);
  // Tikka Plus has room for one other person; anyone already here stays (lib/plus.ts).
  const full = !locked && isDbId(b.id) && planOf(b) !== "pro" && (people.filter((p) => !p.owner).length >= 1 || team.staff.length >= 1);
  const myName = user.name && user.name !== "there" ? user.name.trim().split(/\s+/)[0].slice(0, 30) : "";

  return (
    <>
      <p className="text-label flex items-start gap-2 rounded-md bg-brand-soft px-3 py-2.5 font-medium text-ink">
        <ShieldCheck size={18} className="mt-0.5 shrink-0 text-brand" aria-hidden="true" />
        Staff check codes and mark who came. They never see your leads, phone numbers, offers or settings.
      </p>

      {/* Who does the work (docs/STAFF_CALENDARS.md): a name is enough; a sign-in shows them their own day. */}
      <div id="work" className="scroll-mt-20">
        {locked && !people.length ? null : (
          <section className="rounded-card border border-line bg-surface-raised p-4 sm:p-6" aria-labelledby="work-h">
            <h2 id="work-h" className="text-title text-[17px] leading-6">
              Who does the work
            </h2>
            <p className="text-body mt-1 text-ink-muted">{people.length < 2 ? "Every booking is yours. If other people work with you, add their names and give them the ones they're doing." : "Bookings are yours unless you give them to someone else, on Today or Calendar."}</p>
            <PeopleEditor people={people} choose={choose} services={(b?.services ?? []).filter((s) => !s.eventDay && !s.quote).map((s) => s.name)} business={b?.name ?? "us"} signIns={team.staff.map((m) => ({ userId: m.userId, name: m.name }))} me={{ userId: user.id, name: myName.length >= 2 ? myName : "Me" }} locked={locked} />
            {TEAM_PAY && people.length > 1 && (
              <Link href="/app/team-pay" className="text-label mt-3 inline-flex min-h-11 items-center text-brand underline underline-offset-4">
                What each person has earned
              </Link>
            )}
          </section>
        )}
        {locked && people.length < 2 && (
          <div className={people.length ? "mt-4" : ""}>
            <PlusGate title="See who's doing each booking" lines={["Bisi has the 2pm, Tola is free: you see it before you say yes.", "Each person signs in and sees their own day, never your clients' numbers."]} />
          </div>
        )}
      </div>

      {full && (
        <PlusGate
          part="Part of Tikka Pro"
          title="Room for your whole team"
          lines={["Your plan has room for one other person.", "On Tikka Pro everyone signs in and sees their own day."]}
          cta="See Tikka Pro"
          href="/app/plus#pro"
        />
      )}

      <section className="rounded-card border border-line bg-surface-raised p-4 sm:p-6" aria-labelledby="invite-h">
        <h2 id="invite-h" className="text-title text-[17px] leading-6">
          Invite staff
        </h2>
        <p className="text-body mt-1 text-ink-muted">For someone who only checks codes at the counter. To invite someone who does the work, tap Invite next to their name above.</p>
        <div className="mt-4">
          <InviteStaffForm />
        </div>
      </section>

      <section aria-labelledby="people-h" className="grid gap-2">
        <h2 id="people-h" className="text-label px-1 text-ink-muted">
          People
        </h2>
        <ul className="overflow-hidden rounded-card border border-line bg-surface-raised">
          <li className="flex min-h-16 items-center gap-3 border-b border-line px-4 py-3 last:border-b-0">
            <span className="min-w-0 flex-1">
              <span className="text-body block font-semibold">{user.name} (you)</span>
              <span className="text-caption block truncate text-ink-muted">{user.email}</span>
            </span>
            <span className="text-caption rounded-pill bg-brand-soft px-2 py-0.5 font-semibold text-brand">Owner</span>
          </li>
          {team.staff.map((m) => (
            <li key={m.userId} className="flex min-h-16 flex-wrap items-center gap-x-3 gap-y-1 border-b border-line px-4 py-3 last:border-b-0">
              <span className="min-w-0 flex-1">
                <span className="text-body block font-semibold">{m.name}</span>
                <span className="text-caption block truncate text-ink-muted">
                  {m.email} · Staff since {shortDate(m.addedAt)}
                </span>
              </span>
              <RemoveStaffButton userId={m.userId} name={m.name} />
            </li>
          ))}
          {team.invites.map((i) => (
            <li key={i.token} className="flex min-h-16 flex-wrap items-center gap-x-3 gap-y-1 border-b border-line px-4 py-3 last:border-b-0">
              <span className="min-w-0 flex-1">
                <span className="text-body block truncate font-semibold">{i.email}</span>
                <span className="text-caption block text-ink-muted">Invited · link works till {shortDate(i.expiresAt)}</span>
              </span>
              <form action={cancelInviteAction}>
                <input type="hidden" name="token" value={i.token} />
                <button type="submit" className="text-label min-h-11 rounded-md px-2 text-ink-muted">
                  Cancel invite
                </button>
              </form>
            </li>
          ))}
        </ul>
        {team.staff.length === 0 && team.invites.length === 0 && <p className="text-caption px-1 text-ink-muted">No staff yet. Invite whoever works your counter.</p>}
      </section>
    </>
  );
}

export default function Page() {
  return (
    <SettingsPage title="Team" intro="The people who check codes and mark who came. They never see your clients' numbers or your money.">
      <Suspense fallback={<LoadingGrid />}>
        <Team />
      </Suspense>
    </SettingsPage>
  );
}
