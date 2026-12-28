"use client";

// NEW DIRECTION: the services screen in setup (one service at a time, one price each, since 14 Dec 2026). Every ticked service needs a price (deposits are
// worked out from it): always an exact price; prices that move are choices, per hour or per item.
// Each service, and each of its choices, has its own price and how long it takes.

import { Check, Plus, Trash2, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { GroupField } from "@/components/page/GroupField";
import { LastPriceField, lastToSave, type LastTyped } from "@/components/page/LastPriceField";
import { QuoteSwitch } from "@/components/page/QuoteSwitch";
import { ServicePhotoField } from "@/components/page/ServicePhoto";
import { UnitFields } from "@/components/page/UnitFields";
import { groupNames, OTHER_GROUP, PAGE_LIMITS } from "@/lib/page";
import { durationLabel, TRADES, type PresetService } from "@/lib/presets";
import type { PortfolioPhoto, ServiceItem } from "@/lib/types";
import { perText } from "@/lib/units";

export const LENGTHS = [15, 30, 45, 60, 75, 90, 105, 120, 150, 180, 210, 240, 300, 360, 420, 480, 600, 720];
const naira = (n: number) => "₦" + Math.round(n).toLocaleString("en-NG");

/** A ticked service with a missing price can't take a deposit, so setup asks for one. */
export function serviceProblem(s: ServiceItem): string | null {
  if (!s.name.trim()) return "Name this service.";
  // A quote service needs no price: it's sent in a quote.
  if (s.quote) return null;
  if (s.unit === "item" && !s.unitLabel?.trim()) return "Say what one is, like photo or look.";
  if (s.options?.length) {
    if (s.options.some((o) => !o.label.trim())) return "Name each choice.";
    if (s.options.some((o) => !(o.price > 0))) return "Add a price for each choice.";
    return null;
  }
  return (s.price ?? 0) > 0 ? null : "Add a price.";
}

export function priceSummary(s: ServiceItem): string {
  if (s.quote) return s.minutes ? `Price by quote · ${durationLabel(s.minutes)}` : "Price by quote";
  if (s.options?.length) {
    const prices = s.options.map((o) => o.price || 0);
    const low = Math.min(...prices);
    const high = Math.max(...prices);
    return `${s.options.length} ${s.perPerson ? "prices" : "choices"} · ${low === high ? naira(low) : `${naira(low)} – ${naira(high)}`}`;
  }
  const price = (s.price ?? 0) > 0 ? `${naira(s.price!)}${s.unit ? ` ${perText(s)}` : ""}` : "No price yet";
  return s.minutes ? `${price} · ${durationLabel(s.minutes)}` : price;
}

/**
 * Setup's services screen, the same way as "Services and prices" on Your page (14 Dec 2026: the
 * old screen started with a long list of guessed services, some already ticked, and owners found it
 * confusing). It starts empty; Add a service opens one service in its own sheet (name, price, how
 * long, group), and nothing joins the list until it's added. Ideas for their trade sit in the sheet
 * as chips that fill it in, never as ticked rows. Groups are optional and always said out loud:
 * the group picker explains them, the list shows each group's heading, and adding one says where
 * it went ("Knotless braids added to Hair.").
 */
export function ServicesEditor({
  services,
  onChange,
  ideas,
  groupIdeas,
  work = [],
  budgets = false,
}: {
  services: PresetService[];
  /** They said yes to clients' budgets: each service can have a last price. */
  budgets?: boolean;
  onChange: (next: PresetService[]) => void;
  /** Usual services for their trades, priced for their state: tap one to fill the sheet. */
  ideas: PresetService[];
  /** Group names to offer before they have any (their trades: "Hair", "Makeup"). */
  groupIdeas: string[];
  /** Their work photos so far (none on a first pass: work comes after services), to tap as a service's photo. */
  work?: PortfolioPhoto[];
}) {
  const [editing, setEditing] = useState<{ at: number; item: ServiceItem } | null>(null);
  const [said, setSaid] = useState("");
  const [flash, setFlash] = useState<number | null>(null);
  const list = services.map((s) => s.item);
  const groups = groupNames(list);
  const sections = [...groups, ""]
    .map((name) => ({ name, rows: list.map((item, at) => ({ item, at })).filter(({ item }) => (item.group?.trim() ?? "") === name) }))
    .filter((g) => g.rows.length);
  const trade = ideas[0]?.trade ?? services[0]?.trade ?? "hair";

  useEffect(() => {
    if (flash === null) return;
    document.getElementById(`setup-svc-${flash}`)?.scrollIntoView({ block: "center", behavior: "smooth" });
    const t = setTimeout(() => setFlash(null), 2500);
    return () => clearTimeout(t);
  }, [flash]);

  const add = (group?: string) => {
    setSaid("");
    setEditing({ at: -1, item: { name: "", group, price: 0, priceKind: "fixed", minutes: 60, duration: durationLabel(60) } });
  };

  return (
    <div className="grid gap-3">
      {said && (
        <p role="status" className="text-label flex items-center gap-1.5 rounded-md bg-success-soft px-3 py-2.5 text-success">
          <Check size={16} aria-hidden="true" /> {said}
        </p>
      )}

      {list.length === 0 ? (
        <div className="grid justify-items-center gap-1 rounded-card border border-dashed border-line-strong px-4 py-6 text-center">
          <b>No services yet</b>
          <span className="text-caption text-ink-muted">Add your main ones now. You can add more any time.</span>
        </div>
      ) : (
        sections.map(({ name, rows }) => (
          <section key={name || "all"} className="grid gap-2" aria-label={name || "Services"}>
            {sections.length > 1 && (
              <h3 className="text-label mt-1 flex items-baseline justify-between gap-2">
                <span className="min-w-0 flex-1 truncate [contain:inline-size]">{name || OTHER_GROUP}</span>
                <span className="text-caption font-normal text-ink-muted">{rows.length}</span>
              </h3>
            )}
            <ul className="grid gap-2">
              {rows.map(({ item, at }) => {
                const problem = serviceProblem(item);
                return (
                  <li key={at} id={`setup-svc-${at}`} className={`rounded-md border bg-surface-raised transition-colors duration-700 ${flash === at ? "border-brand bg-brand-soft" : problem ? "border-danger" : "border-line"}`}>
                    <button type="button" onClick={() => (setSaid(""), setEditing({ at, item: { ...item } }))} className="flex min-h-14 w-full items-center gap-3 px-3 py-2 text-left">
                      {item.imageUrl && (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={item.imageUrl} alt="" className="size-10 shrink-0 rounded-sm object-cover" />
                      )}
                      <span className="min-w-0 flex-1 [contain:inline-size]">
                        <span className="text-body block truncate font-semibold">{item.name}</span>
                        <span className={`text-caption block ${problem ? "font-semibold text-danger" : "text-ink-muted"}`}>
                          {problem ?? priceSummary(item)}
                          {!problem && sections.length < 2 && item.group ? ` · ${item.group}` : ""}
                        </span>
                      </span>
                      <span className="text-label shrink-0 text-brand">Edit</span>
                    </button>
                  </li>
                );
              })}
            </ul>
            {sections.length > 1 && name && list.length < PAGE_LIMITS.services && (
              <button type="button" className="text-label inline-flex min-h-11 items-center gap-1.5 justify-self-start text-brand" onClick={() => add(name)}>
                <Plus size={16} aria-hidden="true" /> Add another service to {name}
              </button>
            )}
          </section>
        ))
      )}

      {list.length < PAGE_LIMITS.services && (
        <button type="button" className={`btn min-h-12 w-full rounded-pill ${list.length ? "btn-secondary" : ""}`} onClick={() => add(undefined)}>
          <Plus aria-hidden="true" /> {list.length ? "Add another service" : "Add a service"}
        </button>
      )}
      {list.length > 0 && groups.length === 0 && (
        <p className="text-caption text-ink-muted">
          Want them in groups, like {groupIdeas.slice(0, 2).join(" and ") || "Hair and Makeup"}? Tap a service and pick a group. Each group shows as its own tab on your page. You can skip this.
        </p>
      )}

      {editing && (
        <SetupServiceSheet
          key={editing.at}
          initial={editing.item}
          initialLast={services[editing.at]?.last}
          budgets={budgets}
          isNew={editing.at < 0}
          groups={[...new Set([...groups, ...groupIdeas])]}
          work={work}
          ideas={editing.at < 0 ? ideas.filter((i) => !list.some((s) => s.name.trim().toLowerCase() === i.item.name.toLowerCase())) : []}
          onClose={() => setEditing(null)}
          onSave={(item, last) => {
            const at = editing.at;
            const next = at >= 0 ? services.map((s, j) => (j === at ? { ...s, item, last } : s)) : [...services, { trade, on: true, item, last }];
            onChange(next);
            setEditing(null);
            const where = item.group ? ` ${at >= 0 ? "in" : "to"} ${item.group}` : "";
            // Groups are always said out loud: where it went, or that it's under Other.
            const other = !item.group && groups.length > 0 ? ` It's under "${OTHER_GROUP}". Tap it to put it in a group.` : "";
            setSaid(`${item.name} ${at >= 0 ? "saved" : "added"}${where}.${other}`);
            setFlash(at >= 0 ? at : next.length - 1);
          }}
          onRemove={() => {
            onChange(services.filter((_, j) => j !== editing.at));
            setSaid(`${editing.item.name || "The service"} removed.`);
            setEditing(null);
          }}
        />
      )}
    </div>
  );
}

/**
 * An idea as one service with one price and one time, like Your page (14 Dec 2026: choices made the
 * sheet a wall of boxes). An idea with choices takes its first one ("Short", "Bride"); the owner
 * changes the price if theirs is different.
 */
function oneIdea(item: ServiceItem, group: string | undefined): ServiceItem {
  const first = item.options?.[0];
  const minutes = first?.minutes ?? item.minutes ?? 60;
  return { ...item, group, options: undefined, perPerson: undefined, price: first?.price ?? item.price ?? 0, minutes, duration: durationLabel(minutes) };
}

/** One service in its own sheet: name, price, how long, group; the rest under More options. */
function SetupServiceSheet({
  initial,
  initialLast,
  budgets,
  isNew,
  groups,
  ideas,
  work,
  onClose,
  onSave,
  onRemove,
}: {
  budgets: boolean;
  initial: ServiceItem;
  initialLast?: LastTyped;
  isNew: boolean;
  groups: string[];
  ideas: PresetService[];
  work: PortfolioPhoto[];
  onClose: () => void;
  onSave: (item: ServiceItem, last?: LastTyped) => void;
  onRemove: () => void;
}) {
  const [x, setX] = useState<ServiceItem>(initial);
  const [last, setLast] = useState<LastTyped | undefined>(initialLast);
  const [error, setError] = useState("");
  const dialogRef = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = dialogRef.current;
    if (d && !d.open) d.showModal();
  }, []);
  // The page went into the background (another tab, the phone's lock): close quietly, so a sheet
  // left open never blocks taps when they come back.
  useEffect(() => {
    const hide = () => document.visibilityState === "hidden" && dialogRef.current?.close();
    document.addEventListener("visibilitychange", hide);
    return () => document.removeEventListener("visibilitychange", hide);
  }, []);
  const patch = (p: Partial<ServiceItem>) => (setError(""), setX((v) => ({ ...v, ...p })));
  const save = () => {
    const item: ServiceItem = { ...x, name: x.name.trim(), group: x.group?.trim() || undefined };
    const problem = serviceProblem(item);
    if (problem) return setError(problem);
    const wrong = budgets && last && lastToSave(item, last).error;
    if (wrong) return setError(wrong);
    onSave(item, last);
  };
  const showIdeas = isNew && ideas.length > 0 && !x.name.trim();

  return (
    <dialog
      ref={dialogRef}
      onClose={onClose}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      aria-label={isNew ? "Add a service" : initial.name || "Your service"}
      className="sheet m-0 mt-auto w-full max-w-none bg-transparent p-0 sm:mx-auto sm:max-w-[520px]"
    >
      <div className="flex max-h-[92dvh] flex-col overflow-hidden rounded-t-[24px] bg-surface text-ink">
        <div className="flex shrink-0 items-center justify-between gap-3 border-b border-line px-4 pt-3 pb-3">
          <h2 className="text-title min-w-0 flex-1 truncate [contain:inline-size]">{isNew ? "Add a service" : initial.name || "Your service"}</h2>
          <button type="button" onClick={onClose} className="grid size-11 shrink-0 place-items-center rounded-pill bg-surface-sunken text-ink" aria-label="Close">
            <X size={20} aria-hidden="true" />
          </button>
        </div>

        <div className="grid min-h-0 flex-1 auto-rows-max content-start gap-5 overflow-y-auto overscroll-contain px-4 py-4">
          {showIdeas && (
            <div className="grid gap-2">
              <span className="text-label">Tap one to fill it in, or type your own below</span>
              {[...new Set(ideas.map((i) => i.trade))].map((t) => {
                const mine = ideas.filter((i) => i.trade === t).slice(0, 8);
                const many = new Set(ideas.map((i) => i.trade)).size > 1;
                return (
                  <div key={t} className="grid gap-1.5">
                    {many && <span className="text-caption text-ink-muted">{TRADES.find((x) => x.id === t)?.name}</span>}
                    <div className="flex flex-wrap gap-2">
                      {mine.map((i) => (
                        <button
                          key={i.item.name}
                          type="button"
                          className="inline-flex min-h-11 items-center rounded-pill border border-line-strong bg-surface-raised px-4 text-[15px]"
                          onClick={() => (setError(""), setX(oneIdea(i.item, x.group)))}
                        >
                          {i.item.name}
                        </button>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          <Labelled id="setup-sv-name" label="Name">
            <input
              id="setup-sv-name"
              className="input"
              value={x.name}
              maxLength={PAGE_LIMITS.serviceName}
              placeholder="e.g. Knotless braids"
              enterKeyHint="next"
              autoComplete="off"
              onChange={(e) => patch({ name: e.target.value })}
            />
          </Labelled>

          <ServicePhotoField url={x.imageUrl} focal={x.focal} work={work} onChange={patch} />

          <div className="grid grid-cols-2 gap-2">
            {!x.quote && <Naira label="Price" value={x.price ?? 0} onChange={(v) => patch({ price: v })} />}
            <TimeSelect label="Takes about" value={x.minutes ?? 60} onChange={(v) => patch({ minutes: v, duration: durationLabel(v) })} />
          </div>

          {budgets && <LastPriceField service={x} value={last ?? {}} onChange={(v) => (setError(""), setLast(v))} />}

          <QuoteSwitch on={!!x.quote} onChange={(v) => patch({ quote: v || undefined })} />

          <GroupField id="setup-sv-group" value={x.group ?? ""} groups={groups} onChange={(v) => patch({ group: v || undefined })} />

          <details className="group rounded-md border border-line">
            <summary className="text-label flex min-h-12 cursor-pointer list-none items-center justify-between gap-2 px-3">
              More options <span className="text-caption font-normal text-ink-muted">Per hour, per item, whole day</span>
            </summary>
            <div className="grid gap-4 border-t border-line p-3">
              {!x.quote && <UnitFields x={x} patch={patch} />}
              <label className="flex min-h-11 items-center gap-3">
                <Tick on={!!x.eventDay} label="Booked as a whole day" onClick={() => patch({ eventDay: !x.eventDay || undefined })} />
                <span>
                  <b className="block text-[15px]">Booked as a whole day</b>
                  <span className="text-caption text-ink-muted">Weddings and shoots: clients pick a date and start time.</span>
                </span>
              </label>
            </div>
          </details>
        </div>

        <div className="grid shrink-0 gap-2 border-t border-line px-4 pt-3 pb-[calc(12px+env(safe-area-inset-bottom))]">
          {error && (
            <p role="alert" className="text-caption font-semibold text-danger">
              {error}
            </p>
          )}
          <button type="button" className="btn btn-lg w-full rounded-pill" onClick={save}>
            <Check aria-hidden="true" /> {isNew ? "Add this service" : "Save"}
          </button>
          {!isNew && (
            <button type="button" className="btn btn-ghost min-h-11 text-label text-danger" onClick={onRemove}>
              <Trash2 aria-hidden="true" /> Remove service
            </button>
          )}
        </div>
      </div>
    </dialog>
  );
}

function Labelled({ id, label, children }: { id: string; label: string; children: React.ReactNode }) {
  return (
    <div>
      <label htmlFor={id} className="text-label mb-1.5 block">
        {label}
      </label>
      {children}
    </div>
  );
}

function Naira({ label, value, onChange }: { label: string; value: number; onChange: (v: number) => void }) {
  return (
    <label className="grid min-w-0 gap-1">
      <span className="text-caption text-ink-muted">{label}</span>
      <span className="flex h-12 items-center rounded-md border border-line-strong bg-surface-raised pl-3 focus-within:outline-2 focus-within:outline-brand">
        <span className="text-ink-muted">₦</span>
        <input inputMode="numeric" className="h-full min-w-0 flex-1 bg-transparent pr-2 pl-1 outline-none" value={value ? value.toLocaleString("en-NG") : ""} placeholder="0" onChange={(e) => onChange(Number(e.target.value.replace(/\D/g, "")) || 0)} />
      </span>
    </label>
  );
}

function TimeSelect({ label, value, onChange }: { label: string; value: number; onChange: (v: number) => void }) {
  const list = LENGTHS.includes(value) ? LENGTHS : [...LENGTHS, value].sort((a, b) => a - b);
  return (
    <label className="grid min-w-0 gap-1">
      <span className="text-caption text-ink-muted">{label}</span>
      <select className="input h-12 min-w-0 px-3" value={value} onChange={(e) => onChange(Number(e.target.value))}>
        {list.map((m) => (
          <option key={m} value={m}>
            {durationLabel(m)}
          </option>
        ))}
      </select>
    </label>
  );
}

function Tick({ on, onClick, label }: { on: boolean; onClick: () => void; label: string }) {
  return (
    <button type="button" role="checkbox" aria-checked={on} aria-label={label} onClick={onClick} className={`grid size-7 shrink-0 place-items-center rounded-lg border-2 ${on ? "border-brand bg-brand text-on-brand" : "border-line-strong bg-surface-raised text-transparent"}`}>
      <Check size={16} aria-hidden="true" />
    </button>
  );
}
