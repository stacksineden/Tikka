import { CalendarRange, ArrowDownRight, ArrowUpRight, Bell, ChartColumn, ChevronDown, ChevronRight, CircleAlert, Download, HandCoins, Landmark, Moon } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { StayFresh } from "@/components/payments/StayFresh";
import { PayLinksOff } from "@/components/payments/PayLinksOff";
import { AddExpenseButton, HowWeCount } from "@/components/today/MoneyActions";
import { DayByDay } from "@/components/today/DayByDay";
import { MoneyAlerts } from "@/components/today/MoneyAlerts";
import { PayLinkList, waitingFirst } from "@/components/today/PayLinkList";
import { SpentList } from "@/components/today/SpentList";
import { todayKey, watInstant } from "@/lib/bookings";
import { getBusiness, isDbId } from "@/lib/data";
import { depositsOf, owedList, type Ledger } from "@/lib/ledger";
import { loadMoney } from "@/lib/money-data";
import { compareLine, type Earner, type MoneyReport, type Period } from "@/lib/money-report";
import { ownerPayLinks, payLinkLimit } from "@/lib/paylinks-data";
import type { SessionUser } from "@/lib/types";
import { visitsOwed, visitsWord } from "@/lib/packages";
import { getPackages } from "@/lib/packages-data";
import { teamOwed } from "@/lib/circle";
import { passOwed } from "@/lib/pass-job";
import { getPasses } from "@/lib/pass-job-data";
import { getQuotes } from "@/lib/quotes-data";
import { weekRecap, type WeekRecap } from "@/lib/week-recap";
import { KeptLine } from "./KeptLine";
import { WeekRecapCard } from "./WeekRecapCard";
import { PlusGate } from "@/components/plus/PlusGate";
import { plusUnlocked } from "@/lib/plus";
import { BEST_DAYS, TEAM_PAY } from "@/lib/features";

// Money, kept simple for owners who aren't tech-savvy (18 Dec 2026, replacing MoneyWeek): what you
// kept, big; one line showing it go up and down through the period (like a share price), with the
// period switch under it; money in and spent; one button to add what you spent; day by day, where
// each cost can be changed; who owes you and payment links. Everything else (by how, by kind, best
// earners, regular costs, the download, phone alerts) is folded into "More". Wide screens put the
// follow-ups in a side column.

const naira = (kobo: number) => (kobo < 0 ? "−" : "") + "₦" + Math.round(Math.abs(kobo) / 100).toLocaleString("en-NG");

export async function MoneyScreen({ user, period, top }: { user: SessionUser; period: Period; top?: ReactNode }) {
  const now = new Date();
  const [{ report, ledger, bookings }, links, b, limit] = await Promise.all([loadMoney(user, period, now), ownerPayLinks(user), getBusiness(user), payLinkLimit(user)]);
  const packages = b ? await getPackages(user, b).catch(() => null) : null;
  const team = b ? teamOwed(await getQuotes(user, b).catch(() => [])) : undefined;
  const passed = b ? passOwed(await getPasses(user, b).catch(() => [])) : undefined;
  const today = todayKey(now);
  const paidIds = new Set(ledger.sales.map((s) => s.bookingId).filter(Boolean));
  const unpaid = bookings.filter((x) => x.status !== "cancelled" && x.status !== "no_show" && new Date(x.startsAt) >= new Date(watInstant(today, 0)) && new Date(x.startsAt) < now && !paidIds.has(x.id)).length;
  return (
    <MoneyView
      r={report}
      period={period}
      today={today}
      top={top}
      owed={owedList(ledger)}
      regular={ledger.regular.filter((x) => !x.until)}
      links={links}
      limit={limit}
      businessName={b?.name ?? ""}
      unpaid={unpaid}
      real={isDbId(user.id)}
      plus={!b || plusUnlocked(b)}
      week={weekRecap(ledger, depositsOf(bookings), now)}
      team={team}
      passed={passed}
      visits={packages ? visitsOwed(packages.sold, today) : undefined}
    />
  );
}

/** The screen itself, from data already loaded (also drawn with sample data in development). */
export function MoneyView({
  r, period, today, top, owed, regular, links, limit, businessName, unpaid, real, href = "/app/money", plus = true, visits, team, passed, week,
}: {
  /** The last finished week, as in Sunday's alert (lib/week-recap.ts); Tikka Plus only. */
  week?: WeekRecap | null;
  /** Money in to send to whoever took a job the owner passed (lib/pass-job.ts). */
  passed?: ReturnType<typeof passOwed>;
  /** Money in that belongs to people the owner brought on a job (lib/circle.ts). */
  team?: ReturnType<typeof teamOwed>;
  r: MoneyReport;
  period: Period;
  today: string;
  top?: ReactNode;
  owed: ReturnType<typeof owedList>;
  regular: Ledger["regular"];
  links: Awaited<ReturnType<typeof ownerPayLinks>>;
  limit: Awaited<ReturnType<typeof payLinkLimit>>;
  businessName: string;
  unpaid: number;
  real: boolean;
  /** Where the period switch points (the development preview passes its own page). */
  href?: string;
  /** Tikka Plus (docs/PLUS_PHASES.md): what they kept, the line, comparisons, the report and alerts. */
  plus?: boolean;
  /** Package visits customers paid for and haven't used (lib/packages.ts): already in Money, never counted again. */
  visits?: { visits: number; kobo: number; people: number };
}) {
  const waiting = links.filter((l) => l.status === "open");
  const owedKobo = owed.reduce((n, o) => n + o.owedKobo, 0);
  const cmp = compareLine(r);
  const lost = r.keptKobo < 0;
  const periodWords = period === "week" ? "this week" : period === "month" ? "this month" : r.range.label;

  return (
    <div className="grid gap-5">
      <h1 className="text-heading">Money</h1>
      {top}
      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_360px] lg:items-start">
        <div className="grid gap-5">
          {plus ? (
          <section aria-labelledby="m-kept" className="overflow-hidden rounded-card border border-line bg-surface-raised">
            <div className="grid gap-1 px-4 pt-4 sm:px-5 sm:pt-5">
              <h2 id="m-kept" className="text-label text-ink-muted">
                {lost ? "You spent more than came in" : "You kept"} {r.range.phrase}
              </h2>
              <p className={`text-[40px] leading-none font-extrabold tabular-nums ${lost ? "text-danger" : ""}`}>{naira(r.keptKobo)}</p>
              {cmp && (
                <p className={`text-label mt-1 flex items-center gap-1 ${cmp.up ? "text-success" : "text-danger"}`}>
                  {cmp.up ? <ArrowUpRight size={16} aria-hidden="true" /> : <ArrowDownRight size={16} aria-hidden="true" />}
                  {cmp.text}
                </p>
              )}
            </div>
            <div className="px-2 pt-2 pb-2 sm:px-3">
              <KeptLine days={r.chart} today={today} period={period} href={href} />
            </div>
            <div className="grid grid-cols-2 border-t border-line">
              <div className="p-4 sm:px-5">
                <span className="text-caption block text-ink-muted">Money in</span>
                <b className="text-code block text-[18px] text-success">{naira(r.inKobo)}</b>
              </div>
              <div className="border-l border-line p-4 sm:px-5">
                <span className="text-caption block text-ink-muted">Spent</span>
                <b className="text-code block text-[18px]">{naira(r.spentKobo)}</b>
              </div>
            </div>
          </section>
          ) : (
            <section aria-label="This week" className="overflow-hidden rounded-card border border-line bg-surface-raised">
              <div className="grid grid-cols-2">
                <div className="p-4 sm:px-5">
                  <span className="text-caption block text-ink-muted">Money in {r.range.phrase}</span>
                  <b className="text-code block text-[22px] text-success">{naira(r.inKobo)}</b>
                </div>
                <div className="border-l border-line p-4 sm:px-5">
                  <span className="text-caption block text-ink-muted">Spent {r.range.phrase}</span>
                  <b className="text-code block text-[22px]">{naira(r.spentKobo)}</b>
                </div>
              </div>
            </section>
          )}
          {plus && week && <WeekRecapCard w={week} />}
          {unpaid > 0 && period !== "last-month" && (
            <Link href="/app" className="flex items-start gap-3 rounded-md bg-gold-soft px-4 py-3.5">
              <CircleAlert size={22} className="shrink-0 text-gold-text" aria-hidden="true" />
              <span className="text-body">
                <b>
                  {unpaid} {unpaid === 1 ? "client" : "clients"} today not marked paid.
                </b>{" "}
                Their money isn&apos;t counted yet. Tap to mark them on Today.
              </span>
            </Link>
          )}
          {!!team?.kobo && (
            <Link href={team.quoteId ? `/app/quotes/${team.quoteId}/team` : "/app/quotes"} className="flex items-center gap-3 rounded-md bg-gold-soft px-4 py-3.5">
              <span className="min-w-0 flex-1">
                <b className="text-body block font-bold">{naira(team.kobo)} of your money is for your circle</b>
                <span className="text-caption block">Your client paid it to you for {team.people === 1 ? "1 person" : `${team.people} people`} from your circle. Pay them, then mark it.</span>
              </span>
              <ChevronRight size={18} className="shrink-0" aria-hidden="true" />
            </Link>
          )}
          {!!passed?.kobo && (
            <Link href={passed.href ?? "/app/circle"} className="flex items-center gap-3 rounded-md bg-gold-soft px-4 py-3.5">
              <span className="min-w-0 flex-1">
                <b className="text-body block font-bold">{naira(passed.kobo)} of your money is for {passed.people === 1 ? "someone" : "people"} you passed a job to</b>
                <span className="text-caption block">Your client paid it to you before you passed the job. Send it on, then mark it.</span>
              </span>
              <ChevronRight size={18} className="shrink-0" aria-hidden="true" />
            </Link>
          )}
          {!!visits?.visits && (
            <Link href="/app/packages" className="flex items-center gap-3 rounded-card border border-line bg-surface-raised px-4 py-3.5">
              <span className="min-w-0 flex-1">
                <b className="text-body block">{visitsWord(visits.visits)} still to give</b>
                <span className="text-caption block text-ink-muted">Paid for already, worth {naira(visits.kobo)}. That money is already counted on the day they paid.</span>
              </span>
              <ChevronRight size={18} className="shrink-0 text-ink-muted" aria-hidden="true" />
            </Link>
          )}
          <AddExpenseButton />
          <DayByDay days={r.days} today={today} />
          <Link href="/app/report" className="flex min-h-14 items-center gap-3 rounded-card border border-line bg-surface-raised px-4 py-3">
            <ChartColumn size={20} className="shrink-0 text-brand" aria-hidden="true" />
            <span className="min-w-0 flex-1">
              <b className="block">Monthly report</b>
              <span className="text-caption block text-ink-muted">Your month in plain words, and a PDF for your accountant.</span>
            </span>
            <ChevronRight size={20} className="shrink-0 text-ink-muted" aria-hidden="true" />
          </Link>
          {BEST_DAYS && (
            <Link href="/app/best-days" className="flex min-h-14 items-center gap-3 rounded-card border border-line bg-surface-raised px-4 py-3">
              <CalendarRange size={20} className="shrink-0 text-brand" aria-hidden="true" />
              <span className="min-w-0 flex-1">
                <b className="block">Best days</b>
                <span className="text-caption block text-ink-muted">Which days and services bring in the most.</span>
              </span>
              <ChevronRight size={20} className="shrink-0 text-ink-muted" aria-hidden="true" />
            </Link>
          )}
          <Link href="/app/statement" className="flex min-h-14 items-center gap-3 rounded-card border border-line bg-surface-raised px-4 py-3">
            <Landmark size={20} className="shrink-0 text-brand" aria-hidden="true" />
            <span className="min-w-0 flex-1">
              <b className="block">Business statement</b>
              <span className="text-caption block text-ink-muted">Every payment day by day, for your accountant or bank.</span>
            </span>
            <ChevronRight size={20} className="shrink-0 text-ink-muted" aria-hidden="true" />
          </Link>
          {TEAM_PAY && (
            <Link href="/app/team-pay" className="flex min-h-14 items-center gap-3 rounded-card border border-line bg-surface-raised px-4 py-3">
              <HandCoins size={20} className="shrink-0 text-brand" aria-hidden="true" />
              <span className="min-w-0 flex-1">
                <b className="block">Team pay</b>
                <span className="text-caption block text-ink-muted">What each person has earned, and who you&apos;ve paid.</span>
              </span>
              <ChevronRight size={20} className="shrink-0 text-ink-muted" aria-hidden="true" />
            </Link>
          )}
        </div>

        <aside className="grid gap-5" aria-label="More about your money">
          <Owed owed={owed.slice(0, 5)} totalKobo={owedKobo} count={owed.length} />
          <section className="grid gap-2.5" aria-labelledby="m-links">
            <div className="flex items-baseline justify-between gap-2">
              <h2 id="m-links" className="text-title">
                Payment links
              </h2>
              {links.length > 0 && (
                <Link href="/app/money/links" className="text-label inline-flex min-h-11 items-center gap-1 text-brand">
                  See all {links.length} <ChevronRight size={16} aria-hidden="true" />
                </Link>
              )}
            </div>
            <StayFresh waiting={waiting.length > 0} />
            {waiting.length > 0 && (
              <p className="text-caption -mt-1.5 text-ink-muted">
                {waiting.length} waiting · {naira(waiting.reduce((n, l) => n + l.amountKobo, 0))}. They turn to Paid as soon as the client pays.
              </p>
            )}
            <PayLinkList businessName={businessName} links={waitingFirst(links).slice(0, 3)} empty="Links you send show here as Waiting, then Paid." />
            {/* Links start from the booking, Today or the customer, so they land on the right bill (14 Dec 2026). */}
            {limit.ready ? (
              <p className="text-caption text-ink-muted">To send one, open their booking on Calendar, tap Take payment on Today, or open the client&apos;s page.</p>
            ) : (
              <PayLinksOff why={limit.why} />
            )}
          </section>
          {plus ? (
            <More r={r} regular={regular} period={period} periodWords={periodWords} real={real} />
          ) : (
            <PlusGate
              title="See what you really kept"
              lines={[
                "What you kept after spending, and how it compares with before",
                "This week, this month and last month, with your best services and clients",
                "The report for Excel or your accountant, and money alerts at 8pm and on Sunday",
              ]}
            />
          )}
        </aside>
      </div>
    </div>
  );
}

function Card({ children }: { children: ReactNode }) {
  return <div className="overflow-hidden rounded-card border border-line bg-surface-raised">{children}</div>;
}

function Rows({ rows }: { rows: { label: string; kobo: number }[] }) {
  return (
    <ul className="divide-y divide-line">
      {rows.map((x) => (
        <li key={x.label} className="flex min-h-12 items-center justify-between gap-3 px-4 py-2">
          <span className="min-w-0 truncate">{x.label}</span>
          <b className="text-code shrink-0">{naira(x.kobo)}</b>
        </li>
      ))}
    </ul>
  );
}

function Fold({ title, children, open }: { title: string; children: ReactNode; open?: boolean }) {
  return (
    <details className="group border-t border-line first:border-t-0" open={open}>
      <summary className="flex min-h-13 cursor-pointer list-none items-center justify-between gap-3 px-4 [&::-webkit-details-marker]:hidden">
        <b>{title}</b>
        <ChevronDown size={18} className="text-ink-muted transition-transform group-open:rotate-180" aria-hidden="true" />
      </summary>
      <div className="pb-2">{children}</div>
    </details>
  );
}

function More({ r, regular, period, periodWords, real }: { r: MoneyReport; regular: Ledger["regular"]; period: Period; periodWords: string; real: boolean }) {
  const byHow = [
    { label: "Paid online (deposits and payment links)", kobo: r.income.online },
    { label: "Transfers", kobo: r.income.transfer },
    { label: "Cash", kobo: r.income.cash },
    { label: "Card", kobo: r.income.card },
  ].filter((x) => x.kobo > 0);
  const earners = (rows: Earner[]) => rows.map((e) => ({ label: e.name, kobo: e.kobo }));
  return (
    <section className="grid gap-2.5" aria-labelledby="m-more">
      <h2 id="m-more" className="text-title">
        More
      </h2>
      <Card>
        <Fold title="How the money came in">
          {byHow.length ? <Rows rows={byHow} /> : <p className="text-body px-4 py-2 text-ink-muted">Nothing came in yet.</p>}
        </Fold>
        <Fold title="What you spent on">
          {r.spending.length ? (
            <Rows rows={r.spending.map((g) => ({ label: g.what, kobo: g.kobo }))} />
          ) : (
            <p className="text-body px-4 py-2 text-ink-muted">Nothing added yet.</p>
          )}
        </Fold>
        {r.services.length > 0 && (
          <Fold title="Your best services">
            <Rows rows={earners(r.services)} />
          </Fold>
        )}
        {r.customers.length > 0 && (
          <Fold title="Your best clients">
            <Rows rows={earners(r.customers)} />
          </Fold>
        )}
        <Fold title="Regular costs">
          <div className="grid gap-2.5 px-4 pt-1">
            <p className="text-caption text-ink-muted">Rent, a helper, a shop fee: add them once and they&apos;re counted for you every week or month.</p>
            {regular.length > 0 && (
              <SpentList
                items={regular.map((x) => ({
                  id: x.id,
                  kind: "regular" as const,
                  label: x.kind,
                  sub: x.every === "week" ? "Every week" : "Every month",
                  amount: naira(x.kobo),
                  what: x.kind,
                  naira: Math.round(x.kobo / 100),
                }))}
                empty=""
              />
            )}
            <AddExpenseButton regular />
          </div>
        </Fold>
        <Fold title="Download for Excel or your accountant">
          <div className="grid gap-2 px-4 pt-1">
            <p className="text-caption text-ink-muted">Every payment and cost {periodWords}, with the totals.</p>
            <a href={`/api/money/report?p=${period}`} download className="btn btn-secondary rounded-pill">
              <Download aria-hidden="true" /> Download {periodWords}
            </a>
            <HowWeCount />
          </div>
        </Fold>
        <Fold title="Reminders on your phone">
          <div className="grid gap-2 px-4 pt-1">
            <p className="text-caption flex items-start gap-2 text-ink-muted">
              <Moon size={16} className="mt-0.5 shrink-0" aria-hidden="true" /> Every evening at 8pm: &quot;Anything you spent today?&quot;
            </p>
            <p className="text-caption flex items-start gap-2 text-ink-muted">
              <Bell size={16} className="mt-0.5 shrink-0" aria-hidden="true" /> Every Sunday evening: the week&apos;s money in, spent and kept.
            </p>
            <MoneyAlerts vapidKey={process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY} real={real} />
          </div>
        </Fold>
      </Card>
    </section>
  );
}

function Owed({ owed, totalKobo, count }: { owed: ReturnType<typeof owedList>; totalKobo: number; count: number }) {
  return (
    <section className="grid gap-2.5" aria-labelledby="m-owed">
      <div className="flex items-baseline justify-between gap-2">
        <h2 id="m-owed" className="text-title">
          Still owed to you
        </h2>
        <b className="text-code">{naira(totalKobo)}</b>
      </div>
      <Card>
        {count === 0 ? (
          <p className="text-body px-4 py-3 text-ink-muted">Nobody owes you right now.</p>
        ) : (
          <ul className="divide-y divide-line">
            {owed.map((o) => (
              <li key={o.sale.id} className="flex min-h-14 items-center justify-between gap-3 px-4 py-2.5">
                <span className="min-w-0">
                  <span className="block truncate">{o.sale.name}</span>
                  <span className="text-caption block truncate text-ink-muted">{o.sale.item}</span>
                </span>
                <b className="text-code shrink-0">{naira(o.owedKobo)}</b>
              </li>
            ))}
          </ul>
        )}
        {count > 0 && (
          <Link href="/app#t-owed" className="text-label flex min-h-12 items-center justify-between gap-2 border-t border-line px-4 text-brand">
            {count > owed.length ? `See all ${count} on Today` : "Collect on Today"} <ChevronRight size={16} aria-hidden="true" />
          </Link>
        )}
      </Card>
    </section>
  );
}
