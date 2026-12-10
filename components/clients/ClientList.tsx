"use client";

// Customers in stages (9 Dec 2026): one list for everyone who booked, bought or claimed a Tikka,
// sorted into stages by lib/client-stages.ts. On the phone: search, the stage tabs (pinned), then
// names straight away, each with why they're there and the one next thing to do. On a wide screen,
// a board with a column per stage, or the same list.

import { ChevronRight, Columns3, List, MessageCircle, MoreHorizontal, Search } from "lucide-react";
import Link from "next/link";
import { useMemo, useState } from "react";
import { byStage, clientStage, STAGES, stageAction, stageWhy, type ClientStage, type StageAction } from "@/lib/client-stages";
import { formatPhone, JOIN_ROUTES, joinLabel, matchesSearch, type Client, type JoinRoute } from "@/lib/clients";
import { AddClientButton } from "./AddClient";
import { waLink } from "@/lib/ledger";

const naira = (kobo: number) => "₦" + Math.round(kobo / 100).toLocaleString("en-NG");
/** In the Everyone list, each stage shows this many before "See all". */
const PREVIEW = 5;

export interface MoreLink {
  href: string;
  label: string;
  hint: string;
  /** Something waiting there ("3 to message today"): a dot on the More button. */
  waiting?: boolean;
}

export function ClientList({ clients, now, business, link, more = [] }: { clients: Client[]; now: string; business: string; link?: string; more?: MoreLink[] }) {
  const [q, setQ] = useState("");
  const [tab, setTab] = useState<ClientStage | "all">("all");
  const [view, setView] = useState<"board" | "list">("board");
  // "How they joined": added by you, booked online, a Tikka, … (every customer has one).
  const [joined, setJoined] = useState<JoinRoute | "all">("all");
  const at = useMemo(() => new Date(now), [now]);
  const routes = useMemo(() => JOIN_ROUTES.filter((r) => clients.some((c) => c.joined === r.id)), [clients]);
  const stages = useMemo(() => byStage(joined === "all" ? clients : clients.filter((c) => c.joined === joined), at), [clients, at, joined]);
  const known = useMemo(() => clients.filter((c) => c.phone).map((c) => ({ key: c.key, name: c.name, phone: c.phone! })), [clients]);
  const shown = useMemo(() => {
    const t = q.trim().toLowerCase();
    if (!t) return stages;
    const out = {} as Record<ClientStage, Client[]>;
    for (const s of STAGES) out[s.id] = stages[s.id].filter((c) => matchesSearch(c, t));
    return out;
  }, [stages, q]);
  const owed = stages.owes.reduce((n, c) => n + c.owedKobo, 0);
  const found = STAGES.reduce((n, s) => n + shown[s.id].length, 0);
  const row = (c: Client) => <Row key={c.key} c={c} at={at} business={business} link={link} />;

  return (
    <div className="grid grid-cols-1 gap-3">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h1 className="text-heading">Customers</h1>
          <p className="text-caption text-ink-muted">
            {clients.length} {clients.length === 1 ? "customer" : "customers"}, sorted for you by what to do next.
          </p>
        </div>
        {more.length > 0 && <More links={more} />}
      </div>
      <div className="flex">
        <AddClientButton known={known} />
      </div>

      <label className="flex h-12 items-center gap-2 rounded-md border border-line-strong bg-surface-raised px-3 focus-within:outline-2 focus-within:outline-brand">
        <Search size={18} className="text-ink-muted" aria-hidden="true" />
        <input aria-label="Search customers" className="h-full min-w-0 flex-1 bg-transparent outline-none" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search by name or number" />
      </label>

      {routes.length > 1 && (
        <label className="flex items-center gap-2">
          <span className="text-label shrink-0">How they joined</span>
          <select className="input h-11 min-w-0 flex-1 sm:max-w-64" value={joined} onChange={(e) => setJoined(e.target.value as JoinRoute | "all")}>
            <option value="all">Everyone</option>
            {routes.map((r) => (
              <option key={r.id} value={r.id}>
                {r.label} ({clients.filter((c) => c.joined === r.id).length})
              </option>
            ))}
          </select>
        </label>
      )}

      {/* The stages, pinned under the phone's top bar while the list scrolls. */}
      <div className="sticky top-14 z-10 -mx-4 flex items-center gap-2 bg-surface px-4 py-2 sm:-mx-6 sm:px-6 lg:top-0 lg:-mx-8 lg:px-8">
        <div className="flex min-w-0 flex-1 gap-2 overflow-x-auto pb-0.5" role="tablist" aria-label="Stages">
          <Tab on={tab === "all"} onClick={() => setTab("all")} count={found}>
            Everyone
          </Tab>
          {STAGES.map((s) => (
            <Tab key={s.id} on={tab === s.id} onClick={() => setTab(s.id)} count={shown[s.id].length} alert={s.id === "owes" && shown.owes.length > 0}>
              {s.title}
            </Tab>
          ))}
        </div>
        {tab === "all" && (
          <div className="hidden shrink-0 rounded-pill border border-line-strong bg-surface-raised p-0.5 lg:flex" role="group" aria-label="View">
            <ViewButton on={view === "board"} onClick={() => setView("board")} label="Board">
              <Columns3 size={16} aria-hidden="true" />
            </ViewButton>
            <ViewButton on={view === "list"} onClick={() => setView("list")} label="List">
              <List size={16} aria-hidden="true" />
            </ViewButton>
          </div>
        )}
      </div>

      {clients.length === 0 ? (
        <Empty>No customers yet. Everyone who books, buys or claims a Tikka shows up here. Had customers before Tikka? Tap Add a customer.</Empty>
      ) : found === 0 ? (
        <Empty>Nobody matches that.</Empty>
      ) : tab !== "all" ? (
        <StageSection id={tab} people={shown[tab]} owed={owed} row={row} full />
      ) : (
        <>
          {/* Wide screens: the board, a column per stage. */}
          {view === "board" && (
            <div className="hidden gap-3 lg:grid lg:grid-cols-3">
              {STAGES.map((s) => (
                <BoardColumn key={s.id} id={s.id} people={shown[s.id]} owed={owed} at={at} onAll={() => setTab(s.id)} />
              ))}
            </div>
          )}
          <div className={`grid grid-cols-1 gap-5 ${view === "board" ? "lg:hidden" : ""}`}>
            {STAGES.filter((s) => shown[s.id].length > 0).map((s) => (
              <StageSection key={s.id} id={s.id} people={shown[s.id]} owed={owed} row={row} onAll={() => setTab(s.id)} />
            ))}
          </div>
        </>
      )}
    </div>
  );
}

function StageSection({ id, people, owed, row, full, onAll }: { id: ClientStage; people: Client[]; owed: number; row: (c: Client) => React.ReactNode; full?: boolean; onAll?: () => void }) {
  const s = STAGES.find((x) => x.id === id)!;
  const list = full ? people : people.slice(0, PREVIEW);
  return (
    <section className="grid grid-cols-1 gap-2" aria-labelledby={`stage-${id}`}>
      <div>
        <h2 id={`stage-${id}`} className="flex items-center gap-2 text-[19px] font-bold">
          <Dot id={id} /> {s.title}
          <span className="font-semibold text-ink-muted">
            · {people.length}
            {id === "owes" && owed > 0 ? ` · ${naira(owed)}` : ""}
          </span>
        </h2>
        <p className="text-caption text-ink-muted">{s.todo}</p>
      </div>
      {people.length === 0 ? (
        <Empty>{s.empty}</Empty>
      ) : (
        <ul className="divide-y divide-line overflow-hidden rounded-card border border-line bg-surface-raised">{list.map(row)}</ul>
      )}
      {!full && people.length > PREVIEW && (
        <button type="button" onClick={onAll} className="inline-flex min-h-11 items-center gap-1 justify-self-start font-semibold text-brand">
          See all {people.length} <ChevronRight size={16} aria-hidden="true" />
        </button>
      )}
    </section>
  );
}

function Row({ c, at, business, link }: { c: Client; at: Date; business: string; link?: string }) {
  const stage = clientStage(c, at);
  const action = stageAction(c, stage, { business, link }, at);
  return (
    <li className="flex items-center gap-3 py-2.5 pr-3 pl-4">
      <Link href={`/app/leads/${encodeURIComponent(c.key)}`} className="flex min-h-14 min-w-0 flex-1 items-center gap-3 active:opacity-70">
        <span className="grid size-10 shrink-0 place-items-center rounded-pill bg-brand-soft text-sm font-bold text-brand" aria-hidden="true">
          {initials(c.name)}
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate font-semibold">{c.name}</span>
          <span className={`text-caption line-clamp-2 block ${stage === "owes" ? "font-semibold text-danger" : "text-ink-muted"}`}>{stageWhy(c, stage, at)}</span>
          {/* The number is who they are: two customers can share a name, never a number. */}
          <span className="text-caption block text-ink-muted">
            <span className="font-mono">{c.phone ? formatPhone(c.phone) : "No number"}</span> · {joinLabel(c.joined)}
          </span>
        </span>
      </Link>
      {action && <ActionButton action={action} phone={c.phone} />}
    </li>
  );
}

export function ActionButton({ action, phone }: { action: StageAction; phone?: string }) {
  const cls = "inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-pill border-2 border-ink px-3.5 text-sm font-bold whitespace-nowrap active:bg-surface-sunken";
  if (action.kind === "link")
    return (
      <Link href={action.href} className={cls}>
        {action.label}
      </Link>
    );
  const href = waLink(phone, action.text);
  if (!href) return null;
  return (
    <a href={href} target="_blank" rel="noreferrer" className={cls}>
      <MessageCircle size={16} aria-hidden="true" /> {action.label}
    </a>
  );
}

/** Wide screens: one stage as a column of small cards, the first few, then "See all". */
function BoardColumn({ id, people, owed, at, onAll }: { id: ClientStage; people: Client[]; owed: number; at: Date; onAll: () => void }) {
  const s = STAGES.find((x) => x.id === id)!;
  return (
    <section className="grid content-start gap-2 rounded-card bg-surface-sunken p-2.5" aria-labelledby={`col-${id}`}>
      <div className="px-1">
        <h2 id={`col-${id}`} className="flex items-center gap-2 font-bold">
          <Dot id={id} /> {s.title}
          <span className="ml-auto rounded-pill bg-surface-raised px-2 text-sm text-ink-muted">{people.length}</span>
        </h2>
        <p className="text-caption mt-0.5 text-ink-muted">{id === "owes" && owed > 0 ? `${naira(owed)} in all. ${s.todo}` : s.todo}</p>
      </div>
      {people.length === 0 ? (
        <p className="text-caption px-1 py-3 text-ink-muted">{s.empty}</p>
      ) : (
        people.slice(0, 8).map((c) => (
          <Link key={c.key} href={`/app/leads/${encodeURIComponent(c.key)}`} className="grid gap-0.5 rounded-md border border-line bg-surface-raised p-3 hover:border-line-strong">
            <span className="flex items-center gap-2">
              <span className="grid size-7 shrink-0 place-items-center rounded-pill bg-brand-soft text-xs font-bold text-brand" aria-hidden="true">
                {initials(c.name)}
              </span>
              <b className="truncate">{c.name}</b>
            </span>
            <span className={`text-caption ${id === "owes" ? "font-semibold text-danger" : "text-ink-muted"}`}>{stageWhy(c, id, at)}</span>
          </Link>
        ))
      )}
      {people.length > 8 && (
        <button type="button" onClick={onAll} className="min-h-11 rounded-md text-sm font-semibold text-brand">
          See all {people.length}
        </button>
      )}
    </section>
  );
}

const DOT: Record<ClientStage, string> = { owes: "bg-danger", coming: "bg-brand", new: "bg-gold", came: "bg-success", regular: "bg-success", away: "bg-ink-muted" };
export const Dot = ({ id }: { id: ClientStage }) => <span className={`size-2.5 shrink-0 rounded-pill ${DOT[id]}`} aria-hidden="true" />;

function Tab({ on, onClick, count, alert, children }: { on: boolean; onClick: () => void; count: number; alert?: boolean; children: React.ReactNode }) {
  return (
    <button
      type="button"
      role="tab"
      aria-selected={on}
      onClick={onClick}
      className={`inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-pill border px-3.5 text-sm font-semibold whitespace-nowrap ${on ? "border-ink bg-ink text-surface" : "border-line-strong bg-surface-raised"}`}
    >
      {children}
      <span className={`rounded-pill px-1.5 text-xs ${on ? "bg-surface/20" : alert ? "bg-danger text-surface" : "bg-surface-sunken text-ink-muted"}`}>{count}</span>
    </button>
  );
}

function ViewButton({ on, onClick, label, children }: { on: boolean; onClick: () => void; label: string; children: React.ReactNode }) {
  return (
    <button type="button" aria-pressed={on} onClick={onClick} className={`inline-flex min-h-10 items-center gap-1.5 rounded-pill px-3 text-sm font-semibold ${on ? "bg-ink text-surface" : "text-ink-muted"}`}>
      {children} {label}
    </button>
  );
}

/** Drop leads, the loyalty card and Bring them back: one tap away, out of the way of the names. */
function More({ links }: { links: MoreLink[] }) {
  const waiting = links.some((l) => l.waiting);
  return (
    <details className="relative shrink-0">
      <summary className="relative inline-flex min-h-11 cursor-pointer list-none items-center gap-1.5 rounded-pill border border-line-strong bg-surface-raised px-3.5 text-sm font-semibold [&::-webkit-details-marker]:hidden">
        <MoreHorizontal size={18} aria-hidden="true" /> More
        {waiting && <span className="absolute -top-0.5 -right-0.5 size-3 rounded-pill border-2 border-surface bg-gold" aria-label="Something waiting" />}
      </summary>
      <div className="absolute right-0 z-30 mt-2 grid w-72 overflow-hidden rounded-card border border-line bg-surface-raised shadow-lg">
        {links.map((l) => (
          <Link key={l.href} href={l.href} className="flex items-center gap-3 border-b border-line px-4 py-3 last:border-0 active:bg-surface-sunken">
            <span className="min-w-0 flex-1">
              <b className="flex items-center gap-2">
                {l.label} {l.waiting && <span className="size-2 rounded-pill bg-gold" aria-hidden="true" />}
              </b>
              <span className="text-caption block text-ink-muted">{l.hint}</span>
            </span>
            <ChevronRight size={18} className="shrink-0 text-ink-muted" aria-hidden="true" />
          </Link>
        ))}
      </div>
    </details>
  );
}

function Empty({ children }: { children: React.ReactNode }) {
  return <p className="text-body rounded-card border border-dashed border-line-strong bg-surface-raised p-4 text-ink-muted">{children}</p>;
}

export function initials(name: string) {
  const w = name.trim().split(/\s+/).filter(Boolean);
  return ((w[0]?.[0] ?? "") + (w[1]?.[0] ?? "")).toUpperCase() || "?";
}

export function Tag({ tone, children }: { tone: "ok" | "bad" | "gold" | "plain" | "info"; children: React.ReactNode }) {
  const cls = { ok: "bg-success-soft text-success", bad: "bg-danger-soft text-danger", gold: "bg-gold-soft text-gold-text", plain: "bg-surface-sunken text-ink-muted", info: "bg-brand-soft text-brand" }[tone];
  return <span className={`text-caption inline-flex items-center gap-1 rounded-pill px-2 py-0.5 font-semibold ${cls}`}>{children}</span>;
}
