import type { Metadata } from "next";
import { ChevronLeft, ExternalLink } from "lucide-react";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { adminBioLinkAction, adminGrantDropAction, adminGiftPlusAction, adminSetBusinessAction, adminSetPaymentsAction, adminTransferTestAction } from "@/app/app/actions";
import { SaveButton } from "@/components/admin/SaveButton";
import { Logo } from "@/components/site/Logo";
import { LoadingGrid } from "@/components/ui/Loading";
import { dbAdminDayLog } from "@/lib/admin-db";
import { PaymentTries } from "@/components/admin/PaymentTries";
import { dbAdminPaymentTries } from "@/lib/payment-tries";
import { TAKEN_LABEL, type TakenHow } from "@/lib/bill";
import { timeLabel, todayKey } from "@/lib/bookings";
import { isDbId } from "@/lib/business-db";
import { adminView, getDropTiers } from "@/lib/data";
import { appointmentLine, dayTotals, eventText, moneyIn } from "@/lib/day-log";
import { count, naira, place, shortDate } from "@/lib/format";
import { dbAdminPaymentSettings, dbDirectTransfersOn, dbKycQueue } from "@/lib/payouts-db";
import { dbAdminActive } from "@/lib/pilot-db";
import { koboToNaira } from "@/lib/pricing";
import { getSessionUser } from "@/lib/session";

// One business in Tikka admin (28 Nov 2026): its day log (what happened on a day, with the money)
// and its settings (Verified, founding member, suspend, payments, free drops, link in bio).

export const metadata: Metadata = { title: "Admin · business", robots: { index: false, follow: false } };

const card = "rounded-card border border-line bg-surface-raised p-4";
const field = "min-h-11 w-full rounded-md border border-line-strong/50 bg-surface-raised px-3 text-body";
const money = (kobo: number) => naira(koboToNaira(kobo));
const isDay = (s: unknown): s is string => typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s);
const shift = (day: string, by: number) => new Date(Date.parse(`${day}T12:00:00Z`) + by * 86_400_000).toISOString().slice(0, 10);
const dayName = (day: string) => new Date(`${day}T12:00:00Z`).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

function Section({ id, title, note, children }: { id: string; title: string; note?: string; children: React.ReactNode }) {
  return (
    <section aria-labelledby={id} className="grid gap-3">
      <h2 id={id} className="text-title text-[17px]">
        {title}
      </h2>
      {note && <p className="text-caption text-ink-muted">{note}</p>}
      {children}
    </section>
  );
}

async function Business({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await connection();
  const user = await getSessionUser();
  if (!user) redirect("/sign-in?next=/admin");
  if (!user.isAdmin) notFound();
  const [{ slug }, sp] = await Promise.all([params, searchParams]);
  const real = isDbId(user.id);
  const { businesses } = await adminView(user, slug);
  const b = businesses.find((x) => x.slug === slug);
  if (!b) notFound();
  const today = todayKey(new Date());
  const day = isDay(sp.day) && sp.day <= today ? sp.day : today;
  const live = real && isDbId(b.id) && !b.isDemo;
  const [tiers, pay, kycRows, activeRows, log, tries, transfersOn] = await Promise.all([
    getDropTiers(),
    live ? dbAdminPaymentSettings() : Promise.resolve({} as Awaited<ReturnType<typeof dbAdminPaymentSettings>>),
    live ? dbKycQueue() : Promise.resolve([]),
    live ? dbAdminActive() : Promise.resolve([]),
    live ? dbAdminDayLog(b.id, day) : Promise.resolve(null),
    live ? dbAdminPaymentTries(b.id, 30) : Promise.resolve([]),
    live ? dbDirectTransfersOn() : Promise.resolve(false),
  ]);
  const ps = pay[b.id];
  const kyc = kycRows.find((r) => r.businessId === b.id)?.kyc;
  const act = activeRows.find((x) => x.id === b.id);
  const grantable = tiers.filter((t) => t.active !== false && t.id !== "free");
  const totals = log ? dayTotals(log) : null;

  return (
    <div className="grid gap-6">
      <div className="grid gap-2">
        <Link href="/admin?tab=businesses" className="text-label inline-flex min-h-11 items-center gap-1 justify-self-start text-ink-muted">
          <ChevronLeft size={18} aria-hidden="true" /> Businesses
        </Link>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <h1 className="text-heading">
              {b.name}
              {b.suspended && <span className="tag ml-2 align-middle bg-danger-soft text-danger">Suspended</span>}
              {b.isDemo && <span className="tag ml-2 align-middle bg-surface-sunken text-ink-muted">Demo</span>}
            </h1>
            <p className="text-caption text-ink-muted">
              {place(b.area, b.city)} · {b.category} · {b.verified ? "Verified" : "Not verified"} · ID {kyc?.status === "approved" ? "approved" : kyc?.status === "submitted" ? "waiting for review" : kyc?.status === "again" ? "asked again" : "not sent"}
              {act ? ` · ${act.active ? "active" : "not active yet"}` : ""}
            </p>
          </div>
          <Link href={`/${b.slug}`} target="_blank" className="btn btn-secondary min-h-11 px-4">
            <ExternalLink size={16} aria-hidden="true" /> Their page
          </Link>
        </div>
      </div>

      {/* The day log: what happened on one day, with the money counted once. */}
      <Section id="day-h" title="Day log" note="Built from what Tikka saved: bookings, sales, payments, deposits and payment links. Changes to a sale's total and removed sales aren't recorded yet. Numbers show their last 4 digits.">
        <div className="flex flex-wrap items-center gap-2">
          <Link href={`/admin/b/${b.slug}?day=${shift(day, -1)}`} className="btn btn-secondary min-h-11 px-3" aria-label="The day before">
            ←
          </Link>
          <form className="flex items-center gap-2">
            <label className="sr-only" htmlFor="day">
              Day
            </label>
            <input id="day" type="date" name="day" defaultValue={day} max={today} className={`${field} w-auto`} />
            <button type="submit" className="btn btn-secondary min-h-11 px-4">
              Show
            </button>
          </form>
          {day < today && (
            <Link href={`/admin/b/${b.slug}?day=${shift(day, 1)}`} className="btn btn-secondary min-h-11 px-3" aria-label="The day after">
              →
            </Link>
          )}
          <span className="text-label text-ink-muted">{day === today ? `Today · ${dayName(day)}` : dayName(day)}</span>
        </div>

        {!log || !totals ? (
          <p className={`${card} text-body text-ink-muted`}>{live ? "That didn't load. Try again." : "The day log works for real businesses only."}</p>
        ) : (
          <>
            <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <div className={card}>
                <dt className="text-caption text-ink-muted">Came in that day</dt>
                <dd className="text-title tabular-nums">{naira(totals.inKobo / 100)}</dd>
              </div>
              {(Object.entries(totals.by) as [TakenHow, number][]).map(([how, kobo]) => (
                <div key={how} className={card}>
                  <dt className="text-caption text-ink-muted">{TAKEN_LABEL[how]}</dt>
                  <dd className="text-title tabular-nums">{naira(kobo / 100)}</dd>
                </div>
              ))}
              <div className={card}>
                <dt className="text-caption text-ink-muted">Still owed now (all days)</dt>
                <dd className={`text-title tabular-nums ${totals.owedKobo ? "text-gold-text" : ""}`}>{naira(totals.owedKobo / 100)}</dd>
              </div>
            </dl>

            <div className="grid gap-2">
              <h3 className="text-label">Appointments that day · {count(log.appointments.length)}</h3>
              {log.appointments.length === 0 ? (
                <p className="text-body text-ink-muted">None.</p>
              ) : (
                <ul className="divide-y divide-line rounded-card border border-line bg-surface-raised">
                  {log.appointments.map((a) => (
                    <li key={a.id} className="flex flex-wrap items-start justify-between gap-x-3 gap-y-1 px-4 py-3">
                      <span className="min-w-0">
                        <b className="font-mono">{timeLabel(a.starts_at)}</b> <b>{a.name}</b>
                        {a.phone ? <span className="text-caption text-ink-muted"> …{a.phone}</span> : null}
                        <span className="text-caption block text-ink-muted">
                          {a.service}
                          {a.detail ? `, ${a.detail}` : ""} · {a.status === "arrived" ? "came in" : a.status === "no_show" ? "didn't come" : a.status} · {a.source === "owner" ? "added by owner" : a.source === "page" ? "booked online" : "Tikka"}
                        </span>
                      </span>
                      <span className="text-caption font-semibold">{appointmentLine(a)}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div className="grid gap-2">
              <h3 className="text-label">What happened · {count(log.events.length)}</h3>
              {log.events.length === 0 ? (
                <p className="text-body text-ink-muted">Nothing that day.</p>
              ) : (
                <ol className="divide-y divide-line rounded-card border border-line bg-surface-raised">
                  {log.events.map((e, i) => (
                    <li key={i} className="flex items-start gap-3 px-4 py-2.5">
                      <span className="w-16 shrink-0 font-mono text-[13px] text-ink-muted tabular-nums">{timeLabel(e.at)}</span>
                      <span className="text-body min-w-0 flex-1">{eventText(e)}</span>
                      {moneyIn(e) > 0 && <span className="tag shrink-0 bg-success-soft text-success">+{naira(moneyIn(e) / 100)}</span>}
                    </li>
                  ))}
                </ol>
              )}
            </div>

            {log.owed.length > 0 && (
              <div className="grid gap-2">
                <h3 className="text-label">Still owed now</h3>
                <ul className="divide-y divide-line rounded-card border border-line bg-surface-raised">
                  {log.owed.map((o, i) => (
                    <li key={i} className="flex items-start justify-between gap-3 px-4 py-2.5">
                      <span className="min-w-0">
                        <b>{o.name}</b>
                        <span className="text-caption block text-ink-muted">
                          {o.what} · since {shortDate(o.at)}
                        </span>
                      </span>
                      <b className="font-mono text-gold-text">{naira(o.owed_kobo / 100)}</b>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </>
        )}
      </Section>

      {live && (
        <Section id="tries-h" title="Payment tries · last 30 days" note="Every payment Tikka sent to Paystack for this business, and what happened to it.">
          <PaymentTries tries={tries} showBusiness={false} />
        </Section>
      )}

      <Section id="set-h" title="Settings">
        <div className={`${card} grid gap-3`}>
          <p className="text-caption text-ink-muted">
            {count(b.drops)} offer{b.drops === 1 ? "" : "s"} · {count(b.dropsReady)} free offer{b.dropsReady === 1 ? "" : "s"} ready · paid Tikka {money(b.paidKobo)}
            {b.guaranteeUsed ? " · guarantee used" : ""}
          </p>
          <div className="grid grid-cols-1 gap-2 sm:flex sm:flex-wrap">
            <form action={adminSetBusinessAction.bind(null, b.id, { verified: !b.verified })}>
              <SaveButton className={`btn min-h-11 w-full px-3 text-label ${b.verified ? "" : "btn-secondary"}`} pressed={b.verified}>
                {b.verified ? "Verified" : "Give Verified badge"}
              </SaveButton>
            </form>
            <form action={adminSetBusinessAction.bind(null, b.id, { foundingMember: !b.foundingMember })}>
              <SaveButton className={`btn min-h-11 w-full px-3 text-label ${b.foundingMember ? "" : "btn-secondary"}`} pressed={b.foundingMember}>
                {b.foundingMember ? "Founding member" : "Make founding member"}
              </SaveButton>
            </form>
            {act && (
              <form action={adminBioLinkAction.bind(null, b.id, !act.bio)}>
                <SaveButton className="btn btn-secondary min-h-11 w-full px-3 text-label">{act.bio ? "Untick link in bio" : "Link is in their bio"}</SaveButton>
              </form>
            )}
            {!b.isDemo && (
              <form action={adminSetBusinessAction.bind(null, b.id, { suspended: !b.suspended })}>
                <SaveButton className="btn btn-secondary min-h-11 w-full px-3 text-label text-danger" pressed={b.suspended}>
                  {b.suspended ? "Lift suspension" : "Suspend"}
                </SaveButton>
              </form>
            )}
          </div>
        </div>

        {live && (
          <form action={adminSetPaymentsAction.bind(null, b.id)} className={`${card} grid gap-2 sm:grid-cols-[auto_1fr_auto] sm:items-end`}>
            <p className="text-label sm:col-span-3">Client payments</p>
            <label className="flex min-h-11 items-center gap-2">
              <input type="checkbox" name="enabled" defaultChecked={ps?.enabled ?? false} className="size-5" />
              <span className="text-label">Payments on</span>
            </label>
            <label className="grid gap-1">
              <span className="text-caption text-ink-muted">Most per payment (₦)</span>
              <input name="max" inputMode="numeric" defaultValue={String((ps?.maxKobo ?? 2_000_000) / 100)} className={field} />
            </label>
            <SaveButton className="btn btn-secondary min-h-11 px-4 text-label">Save</SaveButton>
            <p className="text-caption text-ink-muted sm:col-span-3">
              {ps?.last4 ? `Paid to ${ps.accountName} · ${ps.bankName} ••••${ps.last4}${ps.mode === "test" ? " (added in test mode)" : ""}` : "No bank account added yet."}
              {!b.verified ? " Needs the Verified badge first." : ""} Payments also need an approved ID (To review → ID checks).
            </p>
          </form>
        )}

        {live && !transfersOn && (
          <form action={adminTransferTestAction.bind(null, b.id, !ps?.transferTest)} className={`${card} grid gap-2`}>
            <p className="text-label">Direct transfers test · this business only</p>
            <p className="text-caption text-ink-muted">
              {ps?.transferTest
                ? "On. Clients of this business pay deposits and payment links by bank transfer to its account, and the owner confirms on Check payments. Every other business stays on Paystack."
                : "Off. Turn it on to test direct transfers with real money on this business only, while the main switch in Money stays off for everyone else. Use it for Tikka's own business."}
              {!ps?.hasNumber ? " Its full account number isn't in yet, so clients keep paying through Paystack until it is." : ""}
            </p>
            <SaveButton className={`btn min-h-11 px-4 text-label justify-self-start ${ps?.transferTest ? "btn-secondary" : ""}`} pressed={ps?.transferTest}>
              {ps?.transferTest ? "Turn the test off" : "Turn the test on"}
            </SaveButton>
          </form>
        )}

        <form action={adminGrantDropAction.bind(null, b.id)} className={`${card} grid gap-2 sm:grid-cols-[1fr_1fr_auto] sm:items-end`}>
          <label className="grid gap-1">
            <span className="text-caption text-ink-muted">Give a free offer</span>
            <select name="tier" className={field} defaultValue={grantable[0]?.id}>
              {grantable.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.label}
                </option>
              ))}
            </select>
          </label>
          <label className="grid gap-1">
            <span className="text-caption text-ink-muted">Use by (optional)</span>
            <input type="date" name="expiresOn" className={field} />
          </label>
          <SaveButton className="btn btn-secondary min-h-11 px-4 text-label">Give offer</SaveButton>
        </form>

        <form action={adminGiftPlusAction.bind(null, b.id)} className={`${card} grid gap-2 sm:grid-cols-[auto_auto_1fr_auto] sm:items-end`}>
          <label className="grid gap-1">
            <span className="text-caption text-ink-muted">Gift a plan</span>
            <select name="plan" defaultValue="plus" className={field}>
              <option value="plus">Tikka Plus</option>
              <option value="pro">Tikka Pro</option>
            </select>
          </label>
          <label className="grid gap-1">
            <span className="text-caption text-ink-muted">Days</span>
            <input name="days" inputMode="numeric" defaultValue="30" className={`${field} w-24`} />
          </label>
          <label className="grid gap-1">
            <span className="text-caption text-ink-muted">Why (e.g. which partner)</span>
            <input name="note" maxLength={200} className={field} />
          </label>
          <SaveButton className="btn btn-secondary min-h-11 px-4 text-label">Gift it</SaveButton>
          <p className="text-caption text-ink-muted sm:col-span-4">Adds the days to what they have. Tikka Pro starts today, and any Tikka Plus days follow it.</p>
        </form>
      </Section>
    </div>
  );
}

export default function AdminBusinessPage(props: PageProps<"/admin/b/[slug]">) {
  return (
    <div className="min-h-dvh bg-surface">
      <header className="border-b border-line bg-surface-raised">
        <div className="mx-auto flex max-w-4xl items-center gap-3 px-4 py-3 sm:px-6">
          <Link href="/admin" aria-label="Back to admin" className="grid size-11 place-items-center rounded-md text-ink">
            <ChevronLeft size={20} aria-hidden="true" />
          </Link>
          <Logo />
          <span className="text-label rounded-pill bg-surface-sunken px-2.5 py-1 text-ink-muted">Admin</span>
        </div>
      </header>
      <main className="mx-auto max-w-4xl px-4 py-6 sm:px-6">
        <Suspense fallback={<LoadingGrid />}>
          <Business params={props.params} searchParams={props.searchParams} />
        </Suspense>
      </main>
    </div>
  );
}
