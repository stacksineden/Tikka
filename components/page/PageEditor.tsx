"use client";

import { Check, ChevronDown, ImagePlus, Loader2, Plus, Trash2, X } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState, useTransition } from "react";
import { savePageAction, saveServicesAction } from "@/app/app/actions";
import { StylePreview } from "@/components/page/StylePreview";
import { UnitFields } from "@/components/page/UnitFields";
import { PortfolioEditor } from "@/components/setup/PortfolioEditor";
import { prepareAbout, prepareCropped, prepareHero, prepareService, uploadPhoto, type MediaKind, type Prepared } from "@/lib/media-client";
import { focalPosition, heroHeadline, heroLine, needsPrice, OTHER_GROUP, QUOTE_PRICE, PAGE_LIMITS, PAGE_STYLES, priceText, validateServices } from "@/lib/page";
import { GroupField } from "./GroupField";
import { QuoteSwitch } from "./QuoteSwitch";
import type { PortfolioPlan } from "@/lib/portfolio";
import type { Business, BusinessPage, FaqItem, PageStyle, ServeMode, ServiceItem, TeamMember } from "@/lib/types";

type Errors = Record<string, string | undefined>;

const tmpId = (p: string) => `${p}_${Math.random().toString(36).slice(2, 8)}`;

/* ------------------------------------------------------------ shared bits */

function Card({ title, status, children, open = false, id }: { title: string; status: string; children: React.ReactNode; open?: boolean; id?: string }) {
  return (
    <details id={id} open={open} className="group min-w-0 scroll-mt-20 rounded-card border border-line bg-surface-raised">
      <summary className="flex min-h-16 cursor-pointer list-none items-center gap-3 px-4 py-3 sm:px-5 [&::-webkit-details-marker]:hidden">
        <span className="min-w-0 flex-1">
          <span className="text-title block text-[17px] leading-6">{title}</span>
          <span className="text-caption block text-ink-muted">{status}</span>
        </span>
        <ChevronDown size={20} className="shrink-0 text-ink-muted transition-transform group-open:rotate-180" aria-hidden="true" />
      </summary>
      <div className="grid gap-4 border-t border-line p-4 sm:p-5">{children}</div>
    </details>
  );
}

function Field({ label, hint, error, children }: { label: string; hint?: string; error?: string; children: React.ReactNode }) {
  return (
    <label className="grid gap-1.5">
      <span className="text-label">{label}</span>
      {children}
      {error ? (
        <span role="alert" className="text-caption font-semibold text-danger">
          {error}
        </span>
      ) : (
        hint && <span className="text-caption text-ink-muted">{hint}</span>
      )}
    </label>
  );
}

function Toggle({ on, onChange, label, note }: { on: boolean; onChange: (v: boolean) => void; label: string; note: string }) {
  return (
    <label className="flex min-h-12 cursor-pointer items-center justify-between gap-3">
      <span>
        <span className="text-body block font-semibold">{label}</span>
        <span className="text-caption block text-ink-muted">{note}</span>
      </span>
      <input type="checkbox" role="switch" checked={on} onChange={(e) => onChange(e.target.checked)} className="peer sr-only" />
      <span
        className="relative h-7 w-12 shrink-0 rounded-pill bg-line-strong/50 transition-colors peer-checked:bg-success peer-focus-visible:outline peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-brand after:absolute after:left-1 after:top-1 after:size-5 after:rounded-pill after:bg-surface-raised after:transition-transform peer-checked:after:translate-x-5"
        aria-hidden="true"
      />
    </label>
  );
}

/** One save button per section, with "Saved" and the server's error. */
function useSave() {
  const [pending, start] = useTransition();
  const [errors, setErrors] = useState<Errors>({});
  const [saved, setSaved] = useState(false);
  const [unsaved, setUnsaved] = useState(false);
  const run = (fn: () => Promise<{ ok: true } | { ok: false; errors: Errors }>) =>
    start(async () => {
      setSaved(false);
      const r = await fn();
      if (r.ok) {
        setErrors({});
        setSaved(true);
        setUnsaved(false);
      } else setErrors(r.errors);
    });
  return { pending, errors, saved, unsaved, run, dirty: () => (setSaved(false), setUnsaved(true)) };
}

function SaveRow({ s, label = "Save" }: { s: ReturnType<typeof useSave>; label?: string }) {
  return (
    <div className="flex flex-wrap items-center gap-3">
      <button type="submit" className="btn min-h-11 px-5" disabled={s.pending}>
        {s.pending && <Loader2 className="animate-spin" />}
        {label}
      </button>
      {s.saved && !s.pending && (
        <span className="text-label flex items-center gap-1 text-success" role="status">
          <Check size={16} aria-hidden="true" /> Saved. It&apos;s live on your page.
        </span>
      )}
      {s.unsaved && !s.pending && !s.saved && <span className="text-label text-gold-text">Not live yet: tap {label} to publish your changes.</span>}
      {s.errors.form && (
        <span role="alert" className="text-caption font-semibold text-danger">
          {s.errors.form}
        </span>
      )}
    </div>
  );
}

/** Pick a photo, compress it in the browser, hand back a data URL. */
function PhotoPick({
  label,
  kind,
  onPick,
  prepare,
  busyLabel = "Uploading…",
}: {
  label: string;
  kind: MediaKind;
  onPick: (url: string) => void;
  prepare: (f: File) => Promise<Prepared>;
  busyLabel?: string;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string>();
  return (
    <span className="grid gap-1">
      <button type="button" className="btn btn-secondary min-h-11 justify-self-start px-4 text-label" disabled={busy} onClick={() => input.current?.click()}>
        {busy ? <Loader2 className="animate-spin" /> : <ImagePlus />}
        {busy ? busyLabel : label}
      </button>
      {problem && (
        <span role="alert" className="text-caption font-semibold text-danger">
          {problem}
        </span>
      )}
      <input
        ref={input}
        type="file"
        accept="image/png,image/jpeg,image/webp"
        hidden
        onChange={async (e) => {
          const f = e.target.files?.[0];
          if (!f) return;
          setBusy(true);
          setProblem(undefined);
          try {
            // Compressed here, uploaded to storage, and only the link is saved.
            onPick(await uploadPhoto(await prepare(f), kind));
          } catch (err) {
            setProblem((err as Error).message);
          } finally {
            setBusy(false);
            e.target.value = "";
          }
        }}
      />
    </span>
  );
}

/* ---------------------------------------------------------------- hero */

/** Where a service card crops a photo when the owner hasn't chosen: the upper third. */
const SERVICE_FOCAL = { x: 0.5, y: 0.3 };

/** Tap the part of a service photo that matters; the card (4:5) crops around it. */
function ServiceFocus({ url, focal, onChange }: { url: string; focal: { x: number; y: number }; onChange: (f: { x: number; y: number }) => void }) {
  return (
    <div className="grid gap-2">
      <span className="text-label">Tap the part of the photo that matters most</span>
      <div className="flex items-end gap-3">
        <button
          type="button"
          className="relative min-w-0 max-w-[220px] flex-1 overflow-hidden rounded-md"
          aria-label="Set the focus point"
          onClick={(e) => {
            const r = e.currentTarget.getBoundingClientRect();
            onChange({ x: (e.clientX - r.left) / r.width, y: (e.clientY - r.top) / r.height });
          }}
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={url} alt="Your service photo" className="block w-full" />
          <span
            className="pointer-events-none absolute size-7 -translate-x-1/2 -translate-y-1/2 rounded-pill border-[3px] border-surface-raised shadow-raised"
            style={{ left: `${focal.x * 100}%`, top: `${focal.y * 100}%` }}
            aria-hidden="true"
          />
        </button>
        <div className="grid shrink-0 gap-1">
          <span className="text-caption text-ink-muted">On your page</span>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={url} alt="" className="aspect-[4/5] w-20 rounded-sm object-cover" style={{ objectPosition: focalPosition(focal) }} />
        </div>
      </div>
    </div>
  );
}

function HeroCard({ b }: { b: Business }) {
  const s = useSave();
  const [img, setImg] = useState(b.page?.heroImageUrl);
  const [focal, setFocal] = useState(b.page?.heroFocal ?? { x: 0.5, y: 0.5 });
  const [headline, setHeadline] = useState(b.page?.headline ?? "");
  const [subline, setSubline] = useState(b.page?.subline ?? "");
  const suggested = { headline: heroHeadline({ ...b, page: {} }), line: heroLine({ ...b, page: {} }) };
  // A new or removed photo goes live straight away: an upload that waits for Save looks done but isn't.
  const setHero = (url: string | undefined) => {
    const centre = { x: 0.5, y: 0.5 };
    setImg(url);
    setFocal(centre);
    s.run(() => savePageAction({ heroImageUrl: url ?? "", heroFocal: centre }));
  };

  return (
    <Card id="page-hero" title="Hero" status={img ? "Photo added" : "Add a photo of your space or your work"} open={!img}>
      <form
        className="grid gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          s.run(() => savePageAction({ heroImageUrl: img, heroFocal: focal, headline, subline }));
        }}
      >
        {img ? (
          <div className="grid gap-2">
            <span className="text-label">Tap the part of the photo that matters most</span>
            {/* The whole photo: tapping sets the focal point phones crop around. */}
            <button
              type="button"
              className="relative overflow-hidden rounded-md"
              aria-label="Set the focus point"
              onClick={(e) => {
                const r = e.currentTarget.getBoundingClientRect();
                const next = { x: (e.clientX - r.left) / r.width, y: (e.clientY - r.top) / r.height };
                setFocal(next);
                s.run(() => savePageAction({ heroImageUrl: img, heroFocal: next }));
              }}
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={img} alt="Your hero photo" className="block w-full" />
              <span
                className="pointer-events-none absolute size-8 -translate-x-1/2 -translate-y-1/2 rounded-pill border-[3px] border-surface-raised shadow-raised"
                style={{ left: `${focal.x * 100}%`, top: `${focal.y * 100}%` }}
                aria-hidden="true"
              />
            </button>
            <div className="flex items-end gap-3">
              <div className="grid gap-1">
                <span className="text-caption text-ink-muted">On phones</span>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={img} alt="" className="h-36 w-20 rounded-sm object-cover" style={{ objectPosition: focalPosition(focal) }} />
              </div>
              <div className="grid gap-1">
                <span className="text-caption text-ink-muted">On computers</span>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={img} alt="" className="h-20 w-36 rounded-sm object-cover" style={{ objectPosition: focalPosition(focal) }} />
              </div>
            </div>
            <div className="flex flex-wrap gap-2">
              <PhotoPick label="Change photo" kind="hero" prepare={prepareHero} onPick={(u) => setHero(u)} />
              <button type="button" className="btn btn-ghost min-h-11 px-3 text-label text-danger" onClick={() => setHero(undefined)}>
                <Trash2 /> Remove
              </button>
            </div>
          </div>
        ) : (
          <div className="grid gap-2">
            <p className="text-body text-ink-muted">A wide, bright photo of your space or your best work. Your brand colour shows until you add one.</p>
            <PhotoPick label="Add a hero photo" kind="hero" prepare={prepareHero} onPick={(u) => setHero(u)} />
          </div>
        )}
        <Field label="Headline" hint={`Leave empty to use: "${suggested.headline}"`} error={s.errors.headline}>
          <input className="input" value={headline} maxLength={PAGE_LIMITS.headline} placeholder={suggested.headline} onChange={(e) => (setHeadline(e.target.value), s.dirty())} />
        </Field>
        <Field label="Short line under it" hint={`Leave empty to use: "${suggested.line}"`} error={s.errors.subline}>
          <input className="input" value={subline} maxLength={PAGE_LIMITS.subline} placeholder={suggested.line} onChange={(e) => (setSubline(e.target.value), s.dirty())} />
        </Field>
        <SaveRow s={s} />
      </form>
    </Card>
  );
}

/* ----------------------------------------------------- how they use it */

const MODES: { id: ServeMode; label: string; note: string }[] = [
  { id: "in_store", label: "They come to us", note: "Your page shows your hours, address and Directions." },
  { id: "online", label: "Online, anywhere in Nigeria", note: "No address on your page. It says “Serves all of Nigeria”." },
  { id: "come_to_you", label: "We come to them", note: "No address on your page. It says “We come to you”." },
];

function ModeCard({ b }: { b: Business }) {
  const s = useSave();
  const [mode, setMode] = useState<ServeMode>(b.serveMode ?? "in_store");
  return (
    <Card title="How do customers use their Tikka?" status={MODES.find((m) => m.id === mode)!.label}>
      <div className="grid gap-2" role="radiogroup" aria-label="How do customers use their Tikka?">
        {MODES.map((m) => (
          <button
            key={m.id}
            type="button"
            role="radio"
            aria-checked={mode === m.id}
            onClick={() => {
              setMode(m.id);
              s.run(() => savePageAction({ serveMode: m.id }));
            }}
            className={`rounded-md border p-3 text-left ${mode === m.id ? "border-brand bg-brand-soft" : "border-line"}`}
          >
            <span className="text-body block font-semibold">{m.label}</span>
            <span className="text-caption block text-ink-muted">{m.note}</span>
          </button>
        ))}
      </div>
      {s.saved && <span className="text-label flex items-center gap-1 text-success">
          <Check size={16} aria-hidden="true" /> Saved
        </span>}
    </Card>
  );
}

/* ---------------------------------------------------------------- style */

/**
 * The page's look: every style, the ones made for their category first. Only the look changes.
 * The gallery's dark or light background applies to the Gallery style.
 */
function StyleCard({ b }: { b: Business }) {
  const s = useSave();
  const [choice, setChoice] = useState<"auto" | PageStyle>(b.page?.style ?? "auto");
  const [tone, setTone] = useState<"dark" | "light">(b.page?.galleryTone ?? "dark");
  const mine = b.category === "Photography" ? "photography" : "beauty";
  const current = choice === "auto" ? (mine === "photography" ? "photography" : "beauty") : choice;
  const groups: [string, typeof PAGE_STYLES][] = [
    [mine === "photography" ? "Made for photographers" : "Made for beauty businesses", PAGE_STYLES.filter((x) => x.for === mine)],
    [mine === "photography" ? "Also available" : "Made for photographers", PAGE_STYLES.filter((x) => x.for !== mine)],
  ];
  // Tapping a style opens it full screen on the owner's own page; "Use this style" applies it.
  const [trying, setTrying] = useState<PageStyle | null>(null);
  const pick = (id: PageStyle) => {
    setChoice(id);
    setTrying(null);
    s.run(() => savePageAction({ styleChoice: id }));
  };
  return (
    <Card title="Page style" status={PAGE_STYLES.find((x) => x.id === current)?.name ?? ""}>
      <p className="text-caption text-ink-muted">Your services, photos and booking stay the same; only the look changes. Tap a style to see your page in it before you use it.</p>
      {groups.map(([title, list]) => (
        <div key={title} className="grid gap-2">
          <p className="text-label">{title}</p>
          <div className="grid gap-2" role="radiogroup" aria-label={title}>
            {list.map((m) => (
              <button
                key={m.id}
                type="button"
                role="radio"
                aria-checked={current === m.id}
                onClick={() => setTrying(m.id)}
                className={`flex min-h-14 items-center gap-3 rounded-md border p-3 text-left ${current === m.id ? "border-brand bg-brand-soft" : "border-line"}`}
              >
                <span className="min-w-0 flex-1">
                  <span className="text-body block font-semibold">{m.name}</span>
                  <span className="text-caption block text-ink-muted">{m.line}</span>
                </span>
                <span className={`text-label shrink-0 ${current === m.id ? "text-brand" : "text-ink-muted"}`}>{current === m.id ? "In use" : "Preview"}</span>
              </button>
            ))}
          </div>
        </div>
      ))}
      {trying && <StylePreview slug={b.slug} start={trying} current={current} pending={s.pending} onUse={pick} onClose={() => setTrying(null)} />}
      {current === "photography" && (
        <div className="grid gap-2">
          <p className="text-label">Gallery background</p>
          <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="Gallery background">
            {(
              [
                ["dark", "Dark", "Studio black"],
                ["light", "Light", "Soft white"],
              ] as const
            ).map(([id, label, note]) => (
              <button
                key={id}
                type="button"
                role="radio"
                aria-checked={tone === id}
                onClick={() => {
                  setTone(id);
                  s.run(() => savePageAction({ galleryTone: id }));
                }}
                className={`min-h-11 rounded-md border p-3 text-left ${tone === id ? "border-brand bg-brand-soft" : "border-line"}`}
              >
                <span className="text-body block font-semibold">{label}</span>
                <span className="text-caption block text-ink-muted">{note}</span>
              </button>
            ))}
          </div>
        </div>
      )}
      {s.saved && (
        <span className="text-label flex items-center gap-1 text-success">
          <Check size={16} aria-hidden="true" /> Saved
        </span>
      )}
    </Card>
  );
}


/* ---------------------------------------------------------------- about */

function AboutCard({ b }: { b: Business }) {
  const s = useSave();
  const [about, setAbout] = useState(b.about ?? "");
  const [img, setImg] = useState(b.page?.aboutImageUrl);
  return (
    <Card id="page-about" title="About" status={about.trim() ? "Added" : "Tell people who you are"}>
      <form
        className="grid gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          s.run(() => savePageAction({ about, aboutImageUrl: img }));
        }}
      >
        <Field label="Your story" hint={`${about.length} of ${PAGE_LIMITS.about}. What you do, since when, and what makes a visit good.`} error={s.errors.about}>
          <textarea className="input min-h-36 resize-y py-2.5 leading-6" value={about} maxLength={PAGE_LIMITS.about} onChange={(e) => (setAbout(e.target.value), s.dirty())} />
        </Field>
        <div className="flex flex-wrap items-center gap-3">
          {img && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={img} alt="About photo" className="h-20 w-28 rounded-sm object-cover" />
          )}
          <PhotoPick label={img ? "Change photo" : "Add a photo (optional)"} kind="about" prepare={prepareAbout} onPick={(u) => (setImg(u), s.run(() => savePageAction({ aboutImageUrl: u })))} />
          {img && (
            <button type="button" className="btn btn-ghost min-h-11 px-3 text-label text-danger" onClick={() => (setImg(undefined), s.run(() => savePageAction({ aboutImageUrl: "" })))}>
              <Trash2 /> Remove
            </button>
          )}
        </div>
        <SaveRow s={s} />
      </form>
    </Card>
  );
}

/* ------------------------------------------------------------- services */

/**
 * Services and prices (made simpler 29 Nov 2026, from usability tests). The list only shows each
 * service; tapping one, or Add a service, opens it in its own sheet with one Save that makes it live.
 * The list never moves while the owner types (changing a group used to jump the open service to
 * another group, and Add a service put the new one in the last group used, out of sight); after
 * saving, the page scrolls to where it landed and lights it up. Nothing half-made joins the list:
 * a new service is only added when it's saved.
 */
function ServicesCard({ b, bookingsOn }: { b: Business; bookingsOn: boolean }) {
  const [list, setList] = useState<ServiceItem[]>(() => b.services.map((x) => ({ ...x, id: x.id ?? tmpId("sv"), priceKind: x.priceKind ?? (x.price === null ? "ask" : "fixed") })));
  // The service being edited: a copy, so the list stays as it was until Save.
  const [editing, setEditing] = useState<{ item: ServiceItem; isNew: boolean } | null>(null);
  const [said, setSaid] = useState("");
  const [flash, setFlash] = useState<string | null>(null);
  const groups = [...new Set(list.map((x) => x.group?.trim()).filter(Boolean))] as string[];
  // The list in its groups (in the order they first appear), services without one last.
  const sections = [...groups, ""].map((name) => ({ name, items: list.filter((x) => (x.group?.trim() ?? "") === name) })).filter((g) => g.items.length);

  // Saved: scroll to the service where it now sits and light it up for a moment.
  useEffect(() => {
    if (!flash) return;
    document.getElementById(`svc-${flash}`)?.scrollIntoView({ block: "center", behavior: "smooth" });
    const t = setTimeout(() => setFlash(null), 2500);
    return () => clearTimeout(t);
  }, [flash]);

  /** Saves the whole list (that's how services are saved); answers an error to show, or null. */
  const save = async (next: ServiceItem[], index: number): Promise<string | null> => {
    const r = await saveServicesAction(next);
    if (r.ok) return null;
    const mine = r.errors[`service-${index}`];
    if (mine) return mine;
    const other = Object.keys(r.errors).find((k) => k.startsWith("service-") && r.errors[k]);
    if (other) {
      const o = next[Number(other.slice(8))];
      return `"${o?.name || "Another service"}" needs fixing first: ${r.errors[other]}`;
    }
    return r.errors.form ?? r.errors.services ?? "That didn't save. Try again.";
  };

  const add = (group?: string) => {
    setSaid("");
    setEditing({ item: { id: tmpId("sv"), name: "", price: null, priceKind: "fixed", group }, isNew: true });
  };

  return (
    <Card title="Services and prices" status={list.length ? `${list.length} service${list.length === 1 ? "" : "s"}${groups.length > 1 ? ` in ${groups.length} groups` : ""}` : "Add what you offer and what it costs"}>
      <div className="grid gap-3">
        <p className="text-caption text-ink-muted">Tap a service to change it. Each one gets a Book button on your page, and each group is a tab.</p>
        {said && (
          <p role="status" className="text-label flex items-center gap-1.5 rounded-md bg-success-soft px-3 py-2.5 text-success">
            <Check size={16} aria-hidden="true" /> {said}
          </p>
        )}
        {sections.map(({ name, items }) => (
          <section key={name || "all"} className="grid gap-2" aria-label={name || "Services"}>
            {sections.length > 1 && (
              <h3 className="text-label mt-1 flex items-baseline justify-between gap-2">
                <span className="min-w-0 flex-1 truncate [contain:inline-size]">{name || OTHER_GROUP}</span>
                <span className="text-caption font-normal text-ink-muted">{items.length}</span>
              </h3>
            )}
            <ul className="grid gap-2">
              {items.map((x) => (
                <li key={x.id} id={`svc-${x.id}`} className={`rounded-md border transition-colors duration-700 ${flash === x.id ? "border-brand bg-brand-soft" : "border-line"}`}>
                  <button type="button" onClick={() => (setSaid(""), setEditing({ item: { ...x }, isNew: false }))} className="flex min-h-14 w-full items-center gap-3 px-3 py-2 text-left">
                    {x.imageUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={x.imageUrl} alt="" className="size-10 shrink-0 rounded-sm object-cover" />
                    ) : (
                      <span className="size-10 shrink-0 rounded-sm" style={{ background: b.brandColor }} aria-hidden="true" />
                    )}
                    {/* contain: a long name is cut with "…" instead of widening the whole page. */}
                    <span className="min-w-0 flex-1 [contain:inline-size]">
                      <span className="text-body block truncate font-semibold">{x.name}</span>
                      <span className="text-caption block text-ink-muted">
                        {x.quote ? QUOTE_PRICE : bookingsOn && needsPrice(x) ? <b className="text-danger">Needs a price to be booked</b> : priceText(x)}
                        {sections.length < 2 && x.group ? ` · ${x.group}` : ""}
                      </span>
                    </span>
                    <span className="text-label shrink-0 text-brand">Edit</span>
                  </button>
                </li>
              ))}
            </ul>
            {sections.length > 1 && name && list.length < PAGE_LIMITS.services && (
              <button type="button" className="text-label inline-flex min-h-11 items-center gap-1.5 justify-self-start text-brand" onClick={() => add(name)}>
                <Plus size={16} aria-hidden="true" /> Add another service to {name}
              </button>
            )}
          </section>
        ))}
        {list.length < PAGE_LIMITS.services && (
          <button type="button" className="btn btn-secondary min-h-12 w-full rounded-pill sm:w-auto sm:justify-self-start sm:px-5" onClick={() => add(undefined)}>
            <Plus /> Add a service
          </button>
        )}
      </div>

      {editing && (
        <ServiceSheet
          key={editing.item.id}
          initial={editing.item}
          isNew={editing.isNew}
          groups={groups}
          bookingsOn={bookingsOn}
          onClose={() => setEditing(null)}
          onSave={async (item) => {
            const at = list.findIndex((y) => y.id === item.id);
            const next = at >= 0 ? list.map((y) => (y.id === item.id ? item : y)) : [...list, item];
            const error = await save(next, at >= 0 ? at : next.length - 1);
            if (error) return error;
            setList(next);
            setEditing(null);
            setSaid(`${item.name.trim()} saved${item.group?.trim() ? ` in ${item.group.trim()}` : ""}. It's live on your page.`);
            setFlash(item.id!);
            return null;
          }}
          onRemove={async () => {
            const next = list.filter((y) => y.id !== editing.item.id);
            const error = await save(next, -1);
            if (error) return error;
            setList(next);
            setEditing(null);
            setSaid(`${editing.item.name.trim() || "The service"} removed.`);
            return null;
          }}
        />
      )}
    </Card>
  );
}

/** One service in its own sheet: everything about it, then Save (live straight away) or Remove. */
function ServiceSheet({
  initial,
  isNew,
  groups,
  bookingsOn,
  onClose,
  onSave,
  onRemove,
}: {
  initial: ServiceItem;
  isNew: boolean;
  groups: string[];
  bookingsOn: boolean;
  onClose: () => void;
  onSave: (item: ServiceItem) => Promise<string | null>;
  onRemove: () => Promise<string | null>;
}) {
  const [x, setX] = useState<ServiceItem>(initial);
  const [error, setError] = useState("");
  const [removing, setRemoving] = useState(false);
  const [pending, start] = useTransition();
  const nameRef = useRef<HTMLInputElement>(null);
  const dialogRef = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = dialogRef.current;
    if (d && !d.open) d.showModal();
  }, []);
  // A new service: start in Name (the sheet would otherwise focus its close button).
  useEffect(() => {
    if (!isNew) return;
    const t = setTimeout(() => nameRef.current?.focus(), 60);
    return () => clearTimeout(t);
  }, [isNew]);
  const patch = (p: Partial<ServiceItem>) => (setError(""), setX((v) => ({ ...v, ...p })));
  const save = () =>
    start(async () => {
      const item = { ...x, name: x.name.trim(), group: x.group?.trim() || undefined };
      const problem = validateServices([item])["service-0"];
      if (problem) return setError(problem);
      const e = await onSave(item);
      if (e) setError(e);
    });
  const remove = () =>
    start(async () => {
      const e = await onRemove();
      if (e) setError(e);
    });

  const title = isNew ? "Add a service" : initial.name || "Your service";
  return (
    // Its own sheet: the title and Close stay at the top and Save at the bottom while the middle
    // scrolls (the shared sheet scrolled everything, so Close went off screen and the photo slid
    // under Save).
    <dialog
      ref={dialogRef}
      onClose={onClose}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      aria-label={title}
      className="sheet m-0 mt-auto w-full max-w-none bg-transparent p-0 sm:mx-auto sm:max-w-[520px]"
    >
      <div className="flex max-h-[92dvh] flex-col overflow-hidden rounded-t-[24px] bg-surface text-ink">
        <div className="flex shrink-0 items-center justify-between gap-3 border-b border-line px-4 pt-3 pb-3">
          <h2 className="text-title min-w-0 flex-1 truncate [contain:inline-size]">{title}</h2>
          <button type="button" onClick={onClose} className="grid size-11 shrink-0 place-items-center rounded-pill bg-surface-sunken text-ink" aria-label="Close">
            <X size={20} aria-hidden="true" />
          </button>
        </div>

        <div className="grid min-h-0 flex-1 content-start gap-5 overflow-y-auto overscroll-contain px-4 py-4">
        <Field label="Name">
          <input className="input" value={x.name} maxLength={PAGE_LIMITS.serviceName} placeholder="e.g. Knotless braids" onChange={(e) => patch({ name: e.target.value })} ref={nameRef} enterKeyHint="next" />
        </Field>
        <QuoteSwitch on={!!x.quote} onChange={(v) => patch({ quote: v || undefined })} />
        {!x.quote && (
        <div className="grid gap-1.5">
          <span className="text-label">Price</span>
          {bookingsOn && x.priceKind === "ask" && !x.options?.length && (
            <p className="text-caption rounded-md bg-gold-soft px-3 py-2">Customers book and pay a deposit online, so they need the price first. Add one and they can book this.</p>
          )}
          {!bookingsOn && (
            <div className="grid grid-cols-2 gap-1 rounded-md bg-surface-sunken p-1" role="radiogroup" aria-label="Price">
              {(
                [
                  ["fixed", "Price"],
                  ["ask", "Ask for price"],
                ] as const
              ).map(([k, l]) => (
                <button
                  key={k}
                  type="button"
                  role="radio"
                  aria-checked={x.priceKind === k}
                  onClick={() => patch({ priceKind: k })}
                  className={`text-label min-h-10 rounded-sm ${x.priceKind === k ? "bg-surface-raised shadow-raised" : "text-ink-muted"}`}
                >
                  {l}
                </button>
              ))}
            </div>
          )}
          {(bookingsOn || x.priceKind !== "ask") && (
            <span className="flex items-center rounded-md border border-line-strong/50 bg-surface-raised">
              <span className="pl-3 text-ink-muted" aria-hidden="true">
                ₦
              </span>
              <input
                className="h-12 w-0 min-w-0 flex-1 bg-transparent px-2 tabular-nums outline-none"
                size={1}
                inputMode="numeric"
                aria-label="Price in naira"
                value={x.price ?? ""}
                onChange={(e) => {
                  const d = e.target.value.replace(/\D/g, "").slice(0, 9);
                  // With bookings on there's no "Ask for price": typing a price makes it bookable.
                  patch({ price: d ? Number(d) : null, ...(bookingsOn && d ? { priceKind: "fixed" as const } : {}) });
                }}
              />
            </span>
          )}
        </div>
        )}
        {!x.quote && x.priceKind !== "ask" && <UnitFields x={x} patch={patch} />}
        <GroupField id={`group-${x.id}`} value={x.group ?? ""} groups={groups} onChange={(v) => patch({ group: v })} />
        <Field label="How long it takes (optional)">
          <input className="input" value={x.duration ?? ""} maxLength={20} placeholder="e.g. 1 hr" onChange={(e) => patch({ duration: e.target.value })} />
        </Field>
        <Field label="What's included and terms (optional)" hint={`Customers see this before they book. ${(x.description ?? "").length} of ${PAGE_LIMITS.serviceDescription}`}>
          <textarea
            className="input min-h-24 resize-y py-2.5 leading-6"
            value={x.description ?? ""}
            placeholder="e.g. Price is for one look. Lashes are extra. Come with a clean face."
            maxLength={PAGE_LIMITS.serviceDescription}
            onChange={(e) => patch({ description: e.target.value })}
          />
        </Field>
        <div className="grid gap-2">
          <span className="text-label">Photo (optional)</span>
          {x.imageUrl ? (
            <ServiceFocus url={x.imageUrl} focal={x.focal ?? SERVICE_FOCAL} onChange={(f) => patch({ focal: f })} />
          ) : (
            <span className="text-caption text-ink-muted">A photo of this service makes people more likely to book it.</span>
          )}
          <div>
            <PhotoPick label={x.imageUrl ? "Change photo" : "Add a photo"} kind="service" prepare={prepareService} onPick={(u) => patch({ imageUrl: u, focal: SERVICE_FOCAL })} />
          </div>
        </div>
        </div>

        {/* Save always in reach. */}
        <div className="grid shrink-0 gap-2 border-t border-line px-4 pt-3 pb-[calc(12px+env(safe-area-inset-bottom))]">
          {error && (
            <p role="alert" className="text-caption font-semibold text-danger">
              {error}
            </p>
          )}
          {removing ? (
            <>
              <p className="text-body">Remove {initial.name || "this service"} from your page?</p>
              <div className="grid grid-cols-2 gap-2">
                <button type="button" className="btn btn-secondary min-h-12 rounded-pill" disabled={pending} onClick={() => setRemoving(false)}>
                  Keep it
                </button>
                <button type="button" className="btn min-h-12 rounded-pill bg-danger text-on-brand" disabled={pending} onClick={remove}>
                  {pending ? <Loader2 className="animate-spin" aria-hidden="true" /> : <Trash2 aria-hidden="true" />} Remove
                </button>
              </div>
            </>
          ) : (
            <>
              <button type="button" className="btn btn-lg w-full rounded-pill" disabled={pending} onClick={save}>
                {pending ? <Loader2 className="animate-spin" aria-hidden="true" /> : <Check aria-hidden="true" />} {isNew ? "Add this service" : "Save"}
              </button>
              {!isNew && (
                <button type="button" className="btn btn-ghost min-h-11 text-label text-danger" disabled={pending} onClick={() => setRemoving(true)}>
                  <Trash2 /> Remove service
                </button>
              )}
            </>
          )}
        </div>
      </div>
    </dialog>
  );
}

/* --------------------------------------------- team, FAQs and text */

function TeamCard({ page }: { page: BusinessPage }) {
  const s = useSave();
  const [on, setOn] = useState(!!page.showTeam);
  const [team, setTeam] = useState<TeamMember[]>(page.team ?? []);
  const patch = (id: string, p: Partial<TeamMember>) => (setTeam((t) => t.map((x) => (x.id === id ? { ...x, ...p } : x))), s.dirty());
  return (
    <Card title="Team" status={on ? `${team.length} ${team.length === 1 ? "person" : "people"}` : "Off"}>
      <form className="grid gap-3" onSubmit={(e) => (e.preventDefault(), s.run(() => savePageAction({ showTeam: on, team })))}>
        <Toggle on={on} onChange={(v) => (setOn(v), s.dirty())} label="Show your team" note="Photo, name and role for each person." />
        {on && (
          <>
            <ul className="grid gap-2">
              {team.map((t) => (
                <li key={t.id} className="grid gap-2 rounded-md border border-line p-3 sm:grid-cols-[auto_1fr_1fr_auto] sm:items-center">
                  {t.photoUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={t.photoUrl} alt="" className="size-14 rounded-pill object-cover" />
                  ) : (
                    <PhotoPick label="Photo" kind="team" prepare={(f) => prepareCropped(f, 600, 600)} onPick={(u) => patch(t.id, { photoUrl: u })} />
                  )}
                  <input className="input" aria-label="Name" placeholder="Name" value={t.name} maxLength={40} onChange={(e) => patch(t.id, { name: e.target.value })} />
                  <input className="input" aria-label="Role" placeholder="Role, e.g. Barber" value={t.role ?? ""} maxLength={40} onChange={(e) => patch(t.id, { role: e.target.value })} />
                  <button type="button" className="btn btn-ghost min-h-11 px-3 text-danger" aria-label={`Remove ${t.name || "person"}`} onClick={() => (setTeam((x) => x.filter((y) => y.id !== t.id)), s.dirty())}>
                    <Trash2 />
                  </button>
                </li>
              ))}
            </ul>
            {team.length < PAGE_LIMITS.team && (
              <button type="button" className="btn btn-secondary min-h-11 justify-self-start px-4" onClick={() => (setTeam((x) => [...x, { id: tmpId("tm"), name: "" }]), s.dirty())}>
                <Plus /> Add a person
              </button>
            )}
            {s.errors.team && (
              <p role="alert" className="text-caption font-semibold text-danger">
                {s.errors.team}
              </p>
            )}
          </>
        )}
        <SaveRow s={s} />
      </form>
    </Card>
  );
}

function FaqCard({ page }: { page: BusinessPage }) {
  const s = useSave();
  const [on, setOn] = useState(!!page.showFaqs);
  const [faqs, setFaqs] = useState<FaqItem[]>(page.faqs ?? []);
  const patch = (id: string, p: Partial<FaqItem>) => (setFaqs((f) => f.map((x) => (x.id === id ? { ...x, ...p } : x))), s.dirty());
  return (
    <Card id="page-faqs" title="FAQs" status={on ? `${faqs.length} question${faqs.length === 1 ? "" : "s"}` : "Off"}>
      <form className="grid gap-3" onSubmit={(e) => (e.preventDefault(), s.run(() => savePageAction({ showFaqs: on, faqs })))}>
        <Toggle on={on} onChange={(v) => (setOn(v), s.dirty())} label="Show FAQs" note="Answer what people always ask before they book." />
        {on && (
          <>
            <ul className="grid gap-2">
              {faqs.map((f) => (
                <li key={f.id} className="grid gap-2 rounded-md border border-line p-3">
                  <input className="input" aria-label="Question" placeholder="Question, e.g. Do I need to book?" value={f.q} maxLength={120} onChange={(e) => patch(f.id, { q: e.target.value })} />
                  <textarea className="input min-h-20 resize-y py-2.5 leading-6" aria-label="Answer" placeholder="Answer" value={f.a} maxLength={400} onChange={(e) => patch(f.id, { a: e.target.value })} />
                  <button type="button" className="btn btn-ghost min-h-11 justify-self-start px-3 text-label text-danger" onClick={() => (setFaqs((x) => x.filter((y) => y.id !== f.id)), s.dirty())}>
                    <Trash2 /> Remove
                  </button>
                </li>
              ))}
            </ul>
            {faqs.length < PAGE_LIMITS.faqs && (
              <button type="button" className="btn btn-secondary min-h-11 justify-self-start px-4" onClick={() => (setFaqs((x) => [...x, { id: tmpId("fq"), q: "", a: "" }]), s.dirty())}>
                <Plus /> Add a question
              </button>
            )}
            {s.errors.faqs && (
              <p role="alert" className="text-caption font-semibold text-danger">
                {s.errors.faqs}
              </p>
            )}
          </>
        )}
        <SaveRow s={s} />
      </form>
    </Card>
  );
}

function TextCard({ page }: { page: BusinessPage }) {
  const s = useSave();
  const [on, setOn] = useState(!!page.showText);
  const [title, setTitle] = useState(page.textTitle ?? "");
  const [body, setBody] = useState(page.textBody ?? "");
  return (
    <Card title="A text section" status={on && title ? title : "Off"}>
      <form className="grid gap-3" onSubmit={(e) => (e.preventDefault(), s.run(() => savePageAction({ showText: on, textTitle: title, textBody: body })))}>
        <Toggle on={on} onChange={(v) => (setOn(v), s.dirty())} label="Show a text section" note="A title and a short block: your promise, a policy, how bookings work." />
        {on && (
          <>
            <Field label="Title" error={s.errors.textTitle}>
              <input className="input" value={title} maxLength={PAGE_LIMITS.textTitle} placeholder="e.g. Our promise" onChange={(e) => (setTitle(e.target.value), s.dirty())} />
            </Field>
            <Field label="Text" hint={`${body.length} of ${PAGE_LIMITS.textBody}`} error={s.errors.textBody}>
              <textarea className="input min-h-28 resize-y py-2.5 leading-6" value={body} maxLength={PAGE_LIMITS.textBody} onChange={(e) => (setBody(e.target.value), s.dirty())} />
            </Field>
          </>
        )}
        <SaveRow s={s} />
      </form>
    </Card>
  );
}

/* ---------------------------------------------------------------- page */

export function PageEditor({ business: b, plan, bookingsOn = false }: { business: Business; plan: PortfolioPlan; bookingsOn?: boolean }) {
  const page = b.page ?? {};
  const inStore = (b.serveMode ?? "in_store") === "in_store";
  return (
    <div className="grid gap-3">
      <HeroCard b={b} />
      <StyleCard b={b} />
      <ModeCard b={b} />
      <AboutCard b={b} />
      <ServicesCard b={b} bookingsOn={bookingsOn} />
      <Card
        id="page-work"
        title="Portfolio"
        status={
          b.portfolio.length
            ? `${b.portfolio.length} of ${Math.max(plan.items, b.portfolio.length)}${b.collections?.length ? ` · ${b.collections.length} collection${b.collections.length === 1 ? "" : "s"}` : ""}`
            : "Show your best work"
        }
      >
        <PortfolioEditor initial={b.portfolio} initialCollections={b.collections ?? []} plan={plan} services={b.services} slug={b.slug} />
      </Card>
      <TeamCard page={page} />
      <FaqCard page={page} />
      <TextCard page={page} />
      <Card title="Hours and location" status={inStore ? (b.address ? "Added" : "Add your address") : "Not shown: customers don't visit you"}>
        <p className="text-body text-ink-muted">
          {inStore ? "Your opening hours and address are in your profile." : "You chose online or we-come-to-you, so your page has no hours or address."}
        </p>
        {inStore && (
          <Link href="/app/settings/profile#about" className="btn btn-secondary min-h-11 justify-self-start px-4 text-label">
            Edit hours and address
          </Link>
        )}
      </Card>
      <p className="text-caption px-1 text-ink-muted">Sections you leave empty don&apos;t show on your page. Reviews come from people who came in: with a Tikka or a booking.</p>
    </div>
  );
}
