"use client";

// NEW DIRECTION, stage 1 (docs/OWNER_JOURNEYS.md journey 1, prototype design/prototypes/owner-v2.html):
// one question per screen, filled in for the owner's trade and city. Demo store only for now.

import { TravelZonesFields } from "@/components/settings/TravelZonesFields";
import { reachFromZones, startZones, type TravelZones } from "@/lib/travel";
import {
  ArmchairIcon,
  ArrowLeft,
  ArrowRight,
  Camera,
  Clapperboard,
  Car,
  Check,
  CircleCheck,
  Clock,
  CreditCard,
  Crown,
  ExternalLink,
  Eye,
  Flower2,
  Hand,
  ImagePlus,
  Info,
  Landmark,
  Loader2,
  Palette,
  PartyPopper,
  Plus,
  Repeat,
  Scissors,
  ShieldCheck,
  Sparkles,
  Store,
  Trash2,
  Type,
  UserRound,
  Video,
  X,
  type LucideIcon,
  Shirt,
} from "lucide-react";
import { notListedWhatsApp } from "@/lib/studio-shared";
import { storesLink } from "@/lib/stores";
import Link from "next/link";
import { useEffect, useMemo, useState, useSyncExternalStore, useTransition } from "react";
import { addPhoto, savePortfolio } from "@/app/app/actions";
import { MIN_DEPOSIT_PERCENT, PercentInput } from "@/components/today/Sheet";
import { checkReferralCodeAction, saveStartGroups, saveStartHours, saveStartMoney, saveStartPage, type StartPage } from "@/app/app/start/actions";
import { saveLastPricesAction, setBudgetsAction } from "@/app/app/price-offer-actions";
import { lastToSave } from "@/components/page/LastPriceField";
import { BudgetQuestion } from "@/components/price-offers/BudgetQuestion";
import { offerPrices } from "@/lib/price-offers";
import { groupIdeas, groupNameProblem, MAX_GROUPS } from "@/lib/work-groups";
import { prepareLogo, preparePortfolio, uploadMedia, uploadPhoto } from "@/lib/media-client";
import { PagePreview } from "./PagePreview";
import { BRAND_SWATCHES, checkBrandColor, colorName, parseColor, SWATCHES } from "@/lib/color";
import { namesLine, PayNowList, topPrice } from "./PayNowList";
import { ServicesEditor, serviceProblem } from "./ServicesEditor";
import { areaExample, citiesFor, STATE_NAMES } from "@/lib/nigeria";
import {
  depositOn,
  EVENT_DEPOSIT_CHOICES,
  EVENT_DEPOSIT_MIN,
  ROUND_UP_WORDS,
  EVENT_DEPOSIT_PERCENT,
  presetRules,
  presetServices,
  START_HOURS,
  SUGGESTED_DEPOSIT_PERCENT,
  setupTrades,
  TRADES,
  travelFeeFor,
  type PresetExtra,
  type PresetService,
  type TradeId,
} from "@/lib/presets";
import { initialsFrom, normalizeNgPhone } from "@/lib/setup";
import type { OpeningHours, PortfolioPhoto, ServiceItem, TravelReach, WorkPlace } from "@/lib/types";
import { SharePage } from "@/components/page/SharePage";
import { KycForm } from "@/components/payments/KycForm";
import { savePayoutAction, setPayMethodAction } from "@/app/app/payout-actions";
import { TIKKA_FEE_LINE } from "@/lib/fees";
import { PayBank, type PickedBank } from "./PayBank";
import { EVENTS, track } from "@/lib/analytics";

const TRADE_ICONS: Record<TradeId, LucideIcon> = { hair: Scissors, makeup: Sparkles, nails: Hand, lashes: Eye, barber: UserRound, spa: Flower2, gele: Crown, photo: Camera, video: Video, content: Clapperboard, fashion: Shirt };
const BANKS = ["Access Bank", "First Bank", "GTBank", "Kuda", "Moniepoint", "Opay", "Palmpay", "UBA", "Zenith Bank"];
const ID_TYPES = ["NIN slip", "Driver's licence", "Voter's card", "International passport"];
const MIN_PHOTOS = 3;
type SocialKey = "instagram" | "tiktok" | "facebook";
const SOCIALS: [SocialKey, string, string][] = [
  ["instagram", "Instagram", "@adashairstudio"],
  ["tiktok", "TikTok", "@adashair"],
  ["facebook", "Facebook", "Page name or link"],
];

type Step = "trade" | "name" | "look" | "where" | "work" | "services" | "photos" | "group" | "hours" | "live" | "id" | "bank" | "deposit" | "rules" | "done" | "pay";
const STEPS: Step[] = ["trade", "name", "look", "where", "work", "services", "photos", "group", "hours", "live", "id", "bank", "deposit", "rules", "done"];
// Real accounts: 9 screens (docs/DIRECT_TRANSFERS.md §12). Where you are and where you work are one
// screen; "How customers pay you" holds the bank (when direct transfers are on), the deposit (saved
// now, charged once the ID is approved and the account is in) and the booking rules; the last screen
// is the live page with the 2-minute ID card.
const REAL_STEPS: Step[] = ["trade", "name", "look", "where", "services", "photos", "group", "hours", "pay", "live"];

const naira = (n: number) => "₦" + Math.round(n).toLocaleString("en-NG");
const digits = (s: string) => Number(s.replace(/\D/g, "")) || 0;

/** Half-hour steps from 5:00am to 11:30pm, for the hours step's Opens and Closes lists. */
/** Group your work shows once they have this many photos. */
const MIN_GROUP_PHOTOS = 2;

const TEAM_TRADES = new Set<string>(["makeup", "gele", "photo", "video"]);

const HALF_HOURS = Array.from({ length: 38 }, (_, i) => {
  const m = 5 * 60 + i * 30;
  return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
});
/** "09:00" → "9:00am", "18:30" → "6:30pm". */
function ampm(t: string): string {
  const [h, m] = t.split(":").map(Number);
  return `${h % 12 || 12}:${String(m).padStart(2, "0")}${h < 12 ? "am" : "pm"}`;
}
const toMinutes = (t: string) => {
  const [h, m] = t.split(":").map(Number);
  return h * 60 + m;
};

/** What the server already has when an owner comes back to finish setup (app/app/start/page.tsx). */
export interface SetupResume {
  slug: string;
  trades: string[];
  name: string;
  brandColor: string;
  logoUrl?: string;
  tagline: string;
  state: string;
  city: string;
  area: string;
  workPlace: WorkPlace;
  services: ServiceItem[];
  photos: PortfolioPhoto[];
  /** Collections already made (Group your work), to start from. */
  collections?: { id: string; name: string }[];
  hours: OpeningHours;
  capacity: number;
}

/** Unfinished setup kept on the phone (localStorage), version 1. No ID or bank details. */
interface SetupDraft {
  v: 1;
  at: number;
  step: Step;
  trades: TradeId[];
  name: string;
  whatsapp: string;
  socials: Partial<Record<SocialKey, string>>;
  refCode: string;
  refName: string;
  brandColor: string;
  logoUrl?: string;
  hasLogo: boolean | null;
  colorText: string;
  tagline: string;
  state: string;
  city: string;
  area: string;
  workPlace: WorkPlace | null;
  travelFee: number;
  reach: TravelReach;
  travelZones?: TravelZones;
  services: PresetService[];
  extras: PresetExtra[];
  /** Clients can tell them their budget: null until they answer. */
  budgets?: boolean | null;
  seededFor: string;
  hours: OpeningHours;
  capacity: number;
  manyAtOnce: boolean;
  depositMode: "percent" | "fixed" | "off" | null;
  depositPercent: number;
  depositFixed: number;
  counts: boolean;
  /** Weddings and events: what holds the date (20261231620000_event_deposit.sql). */
  eventPercent?: number | null;
  rules: string[] | null;
  payHow: "transfer" | "both" | "later" | null;
}

/**
 * Reads this owner's unfinished setup from the phone before the screen draws (never on the server),
 * so it opens on the step they left with their answers in (14 Dec 2026).
 */
export function StartFlow(props: StartFlowProps) {
  const raw = useSyncExternalStore(
    noSubscribe,
    () => {
      try {
        return props.draftKey ? localStorage.getItem(props.draftKey) : null;
      } catch {
        return null;
      }
    },
    () => undefined,
  );
  // On the server, and for the moment before the phone's copy is read: nothing, so step 1 never flashes.
  if (raw === undefined) return <div className="mx-auto min-h-dvh max-w-[480px] bg-surface" aria-busy="true" />;
  return <StartFlowScreens {...props} draft={parseDraft(raw)} />;
}

const noSubscribe = () => () => {};

function parseDraft(raw: string | null): SetupDraft | null {
  if (!raw) return null;
  try {
    const d = JSON.parse(raw) as SetupDraft;
    return d && d.v === 1 && Date.now() - d.at < 30 * 86_400_000 ? d : null;
  } catch {
    return null;
  }
}

interface StartFlowProps {
  real?: boolean;
  /** Direct transfers are on: the bank account is part of setup. */
  transfers?: boolean;
  ownerName?: string;
  referredBy?: { code: string; name: string };
  /** Where this owner's unfinished setup is kept on this phone (localStorage), per account. */
  draftKey?: string;
  /** Their business already exists (they left after the services screen): pick up from what's saved. */
  resume?: SetupResume;
  /** Setup is finished and this is its last screen ("Your page is live!", `?live=1`). */
  live?: boolean;
}

/** referredBy: whose /join link brought them (read from the cookie on the server), shown on the name step. */
function StartFlowScreens({
  real = false,
  transfers = false,
  ownerName = "",
  referredBy,
  draftKey,
  resume,
  live = false,
  draft,
}: StartFlowProps & { draft: SetupDraft | null }) {
  const r = resume;
  // Real accounts, and the demo started "paid by bank transfer", get the 9 screens; the other demo
  // keeps the older order (ID, bank, deposit and rules after the page is live).
  const flow9 = real || transfers;
  const steps = flow9 ? REAL_STEPS : STEPS;
  // Coming back to a business that exists: the screens before photos are already saved (change them
  // on Your page), so Back stops at photos.
  const floor = r ? Math.max(0, steps.indexOf("photos")) : 0;
  // What the phone kept: with nothing saved on the server, everything up to the services screen;
  // with the business saved, only what comes after photos.
  const [{ pre, post }] = useState(() => {
    const at = draft ? steps.indexOf(draft.step) : -1;
    return {
      // Past the services screen with no business saved (that save failed): back to services.
      pre: draft && !r && at >= 0 ? { ...draft, step: at <= steps.indexOf("services") ? draft.step : ("services" as Step) } : null,
      post: draft && r && at >= floor && draft.step !== "done" ? draft : null,
    };
  });
  const p = pre;
  // Where they left off, else photos (or hours, if they have 3 already), else the start.
  const [step, setStep] = useState<Step>(live && r ? "live" : (p?.step ?? post?.step ?? (r ? (r.photos.length >= MIN_PHOTOS ? "hours" : "photos") : "trade")));
  const [pending, start] = useTransition();
  const [problem, setProblem] = useState<string>();

  // The business
  const [trades, setTrades] = useState<TradeId[]>(p?.trades ?? (r?.trades as TradeId[]) ?? []);
  // Tiles to pick from: kept from the start, so unticking a trade setup no longer offers (Fashion) doesn't make it vanish.
  const [tradeTiles] = useState(() => setupTrades(p?.trades ?? (r?.trades as TradeId[]) ?? []));
  const [name, setName] = useState(p?.name ?? r?.name ?? "");
  const [whatsapp, setWhatsapp] = useState(p?.whatsapp ?? "");
  const [socials, setSocials] = useState<Partial<Record<SocialKey, string>>>(p?.socials ?? { instagram: "" });
  // "Referral code (optional)": a partner's or another business's code.
  const [refCode, setRefCode] = useState(referredBy?.code ?? p?.refCode ?? "");
  const [refName, setRefName] = useState(referredBy?.name ?? p?.refName ?? "");
  const [refProblem, setRefProblem] = useState("");
  const [refChecking, startRefCheck] = useTransition();
  const [brandColor, setBrandColor] = useState<string>(p?.brandColor ?? r?.brandColor ?? SWATCHES[0].hex);
  const [logoUrl, setLogoUrl] = useState<string | undefined>(p ? p.logoUrl : r?.logoUrl);
  // "Do you have a logo?" asked plainly: yes (then add it) or not yet (initials show).
  const [hasLogo, setHasLogo] = useState<boolean | null>(p?.hasLogo ?? null);
  const [colorText, setColorText] = useState(p?.colorText ?? "");
  const [tagline, setTagline] = useState(p?.tagline ?? r?.tagline ?? "");
  // Nothing picked for them (19 Dec 2026): the state sets their suggested prices, travel fee and search.
  const [state, setState] = useState(p?.state ?? r?.state ?? "");
  const [city, setCity] = useState(p?.city ?? r?.city ?? "");
  const [area, setArea] = useState(p?.area ?? r?.area ?? "");
  const [workPlace, setWorkPlace] = useState<WorkPlace | null>(p ? p.workPlace : (r?.workPlace ?? null));
  const [travelFee, setTravelFee] = useState(p?.travelFee ?? travelFeeFor("Oyo"));
  const [reach] = useState<TravelReach>(p?.reach ?? "city");
  // Travel in zones (19 Dec 2026): a fee in their city, elsewhere in the state, other states and abroad agreed.
  const [zones, setZones] = useState<TravelZones>(p?.travelZones ?? startZones(p?.travelFee ?? travelFeeFor("Oyo")));
  const [services, setServices] = useState<PresetService[]>(() => p?.services ?? (r?.services ?? []).map((item) => ({ trade: ((r?.trades[0] as TradeId) ?? "hair"), on: true, item })));
  // The usual services for their trades, priced for their state: ideas in the Add a service sheet.
  const ideas = useMemo(() => (trades.length ? presetServices(trades, state).services : []), [trades, state]);
  const [extras, setExtras] = useState<PresetExtra[]>(p?.extras ?? []);
  const [budgets, setBudgets] = useState<boolean | null>(p?.budgets ?? null);
  const [seededFor, setSeededFor] = useState(p?.seededFor ?? "");
  const [photos, setPhotos] = useState<PortfolioPhoto[]>(r?.photos ?? []);
  // Group your work (19 Dec 2026): each group becomes a collection; photos are tapped into the open one.
  const [groups, setGroups] = useState<{ name: string; photoIds: string[] }[]>(() =>
    (r?.collections ?? []).map((c) => ({ name: c.name, photoIds: (r?.photos ?? []).filter((p) => p.collectionId === c.id).map((p) => p.id) })),
  );
  const [openGroup, setOpenGroup] = useState(0);
  const [ownGroup, setOwnGroup] = useState("");
  const [uploading, setUploading] = useState(0);
  const [hours, setHours] = useState<OpeningHours>(post?.hours ?? r?.hours ?? START_HOURS);
  const [capacity, setCapacity] = useState(post?.capacity ?? r?.capacity ?? 1);
  // "Can you take more than one customer at once?": No (just me) is picked; Yes shows the count.
  const [manyAtOnce, setManyAtOnce] = useState(post?.manyAtOnce ?? (r?.capacity ?? 1) > 1);
  // Makeup, gele, photo and video work as a team at events, not chairs in a salon (19 Dec 2026).
  const teamWords = trades.some((t) => TEAM_TRADES.has(t));
  // A whole-day service (a wedding) ignores opening hours and takes the whole day.
  const hasEventDays = services.some((x) => x.on !== false && !!x.item.eventDay);
  const [slug, setSlug] = useState(r?.slug ?? "");

  // Money (ID and bank are pretend in the demo)
  const [idType, setIdType] = useState(ID_TYPES[0]);
  const [idName, setIdName] = useState("");
  const [idPhoto, setIdPhoto] = useState(false);
  const [registered, setRegistered] = useState<"no" | "yes">("no");
  const [bank, setBank] = useState("");
  const [account, setAccount] = useState("");
  const [accountOk, setAccountOk] = useState(false);
  // Nothing pre-picked (18 Nov 2026): 30% is suggested, the owner taps it.
  const [depositMode, setDepositMode] = useState<"percent" | "fixed" | "off" | null>(post?.depositMode ?? null);
  const [depositPercent, setDepositPercent] = useState(post?.depositPercent ?? SUGGESTED_DEPOSIT_PERCENT);
  const [depositFixed, setDepositFixed] = useState(post?.depositFixed ?? 5000);
  // The deposit always counts towards the bill from setup (19 Dec 2026): a booking fee on top of the
  // price is a choice in Booking settings, for the few who charge one.
  const counts = true;
  // Weddings and events hold the date with their own deposit; nothing picked until the owner picks.
  const [eventPercent, setEventPercent] = useState<number | null>(post?.eventPercent ?? null);
  const [rules, setRules] = useState<string[] | null>(post?.rules ?? null);
  // Real setup: the bank picked on "How customers pay you", the rules folded, the ID card sent.
  const [payBank, setPayBank] = useState<PickedBank>(null);
  // How customers pay (only while direct transfers are on): nothing picked until the owner picks.
  const [payHow, setPayHow] = useState<"transfer" | "both" | "later" | null>(post?.payHow ?? null);
  const [rulesOpen, setRulesOpen] = useState(false);
  const [idSent, setIdSent] = useState(false);
  const [bankSaved, setBankSaved] = useState(false);

  const index = steps.indexOf(step);
  const go = (s: Step) => {
    setProblem(undefined);
    setStep(s);
    track(EVENTS.setupStep, { step: s, real });
    if (s === "live") track(EVENTS.pageLive, { real });
    window.scrollTo(0, 0);
  };
  const back = () => {
    if (index <= floor) return;
    const prev = steps[index - 1];
    go(prev === "group" && photos.length < MIN_GROUP_PHOTOS ? "photos" : prev);
  };

  // Unfinished setup is kept on this phone as they go (14 Dec 2026): logging out, closing the app or
  // the page reloading on the way to the gallery used to start it again, empty. Never the ID or bank.
  const [finished, setFinished] = useState(false);
  useEffect(() => {
    if (!draftKey || finished) return;
    const d: SetupDraft = {
      v: 1,
      at: Date.now(),
      step,
      trades,
      name,
      whatsapp,
      socials,
      refCode,
      refName,
      brandColor,
      logoUrl,
      hasLogo,
      colorText,
      tagline,
      state,
      city,
      area,
      workPlace,
      travelFee,
      reach,
      travelZones: zones,
      services,
      extras,
      budgets,
      seededFor,
      hours,
      capacity,
      manyAtOnce,
      depositMode,
      depositPercent,
      eventPercent,
      depositFixed,
      counts,
      rules,
      payHow,
    };
    try {
      localStorage.setItem(draftKey, JSON.stringify(d));
    } catch {
      // Private browsing or a full store: setup still works, it just won't remember.
    }
  }, [draftKey, finished, step, trades, name, whatsapp, socials, refCode, refName, brandColor, logoUrl, hasLogo, colorText, tagline, state, city, area, workPlace, travelFee, reach, zones, services, extras, budgets, seededFor, hours, capacity, manyAtOnce, depositMode, depositPercent, depositFixed, counts, eventPercent, rules, payHow]);
  const forgetDraft = () => {
    try {
      if (draftKey) localStorage.removeItem(draftKey);
    } catch {
      // Nothing to forget.
    }
  };

  // The usual services for their trades become ideas in the Add a service sheet, never rows on the
  // list (14 Dec 2026): the list starts empty and holds only what the owner added.
  function seed() {
    const key = `${trades.join(",")}|${state}`;
    if (key === seededFor) return;
    const p = presetServices(trades, state);
    setExtras((cur) => p.extras.map((x) => cur.find((y) => y.name === x.name) ?? x));
    setSeededFor(key);
  }

  const pageInput = (): StartPage => ({
    trades,
    name,
    whatsapp,
    refCode: refName ? refCode.trim().toLowerCase() : undefined,
    socials: Object.fromEntries(Object.entries(socials).filter(([, v]) => v && v.trim())),
    brandColor,
    logoUrl,
    tagline,
    state,
    city,
    area,
    workPlace: workPlace ?? "shop",
    travelFee,
    travelReach: reachFromZones(zones),
    travelZones: zones,
    services: services.filter((s) => s.on).map((s) => s.item),
    extras: extras.filter((x) => x.on).map(({ name: n, price }) => ({ name: n, price })),
    hours,
    capacity,
  });

  function savePage(then: Step) {
    start(async () => {
      const r = await saveStartPage(pageInput());
      if (!r.ok) return setProblem(r.error);
      if (budgets !== null) {
        const q = await setBudgetsAction(budgets);
        if (!q.ok) return setProblem(q.error);
      }
      const last = services.filter((s) => budgets && s.on && s.last).map((s) => ({ service: s.item.name, prices: lastToSave(s.item, s.last!).prices }));
      if (last.length) {
        const l = await saveLastPricesAction(last);
        if (!l.ok) return setProblem(l.error);
      }
      setSlug(r.slug);
      go(then);
    });
  }

  // Hours and how many at once only: the page was saved on the services screen.
  function saveHours(then: Step) {
    start(async () => {
      const r = await saveStartHours({ hours, capacity });
      if (!r.ok) return setProblem(r.error);
      setSlug(r.slug);
      go(then);
    });
  }

  function saveMoney(then: Step = "done", skipBank = false) {
    start(async () => {
      if (transfers && payHow === "later") skipBank = true;
      if (real && transfers && payBank && !skipBank && !bankSaved) {
        const b = await savePayoutAction(payBank.code, payBank.number);
        if (b.kind !== "saved") {
          return setProblem(
            b.kind === "not_found"
              ? "The bank couldn't find that account. Change it, or skip it for now."
              : "We couldn't add your bank account just now. Try again, or skip it for now and add it in Get paid.",
          );
        }
        track(EVENTS.bankAdded, { where: "setup" });
        setBankSaved(true);
      }
      if (real && transfers && payBank && !skipBank) await setPayMethodAction(payHow === "both");
      const deposit =
        transfers && payHow === "later"
          ? { mode: "off" as const, counts }
          : depositMode === "fixed"
          ? { mode: "fixed" as const, amount: depositFixed, counts }
          : depositMode === "percent"
            ? { mode: "percent" as const, percent: depositPercent, counts }
            : depositMode === "off" || !forAppointments
              ? { mode: "off" as const, counts }
              : undefined;
      // Saving finishes setup and refreshes this page; ?live=1 keeps it here for "Your page is live!".
      if (then === "live") {
        const u = new URL(window.location.href);
        u.searchParams.set("live", "1");
        window.history.replaceState(null, "", u);
      }
      const r = await saveStartMoney({ ownerName: idName, deposit, eventPercent: forEvents ? (eventPercent ?? undefined) : undefined, rules: rules ?? [] });
      if (!r.ok) return setProblem(r.error);
      if (deposit && deposit.mode !== "off") track(EVENTS.depositsOn, { where: "setup", mode: deposit.mode });
      // Setup is finished: nothing more to keep on this phone.
      setFinished(true);
      forgetDraft();
      go(then);
    });
  }

  const seedRules = () => {
    if (!rules) setRules(presetRules(workPlace ?? "shop", services.some((s) => s.on && s.item.eventDay), eventPercent ?? undefined));
  };

  function next() {
    switch (step) {
      case "where":
        if (!flow9) return go("work");
        seed();
        return go("services");
      case "work":
        seed();
        return go("services");
      case "services":
        // The page exists from here, so photos have somewhere to go.
        return savePage("photos");
      case "photos":
        // Group your work only makes sense with a few photos.
        return go(photos.length >= MIN_GROUP_PHOTOS ? "group" : "hours");
      case "group":
        return saveGroups();
      case "hours":
        if (flow9) seedRules();
        return saveHours(flow9 ? "pay" : "live");
      case "pay":
        return saveMoney("live");
      case "deposit":
        if (!rules) setRules(presetRules(workPlace ?? "shop", services.some((s) => s.on && s.item.eventDay), eventPercent ?? undefined));
        return go("rules");
      case "live":
        return go(real ? "deposit" : "id");
      case "rules":
        return saveMoney();
      default:
        return go(steps[index + 1]);
    }
  }

  function checkRef() {
    const c = refCode.trim();
    if (!c || refName) return;
    // A name, a phone number or a sentence isn't a code: say so before asking the server.
    if (/\s/.test(c)) return setRefProblem("That looks like a name. Type the referral code they gave you (one word, like ada). No code? Leave this empty.");
    if (!/^[a-z0-9]{3,20}$/i.test(c)) return setRefProblem("A referral code is 3 to 20 letters and numbers, like ada. No code? Leave this empty.");
    startRefCheck(async () => {
      const r = await checkReferralCodeAction(c);
      if (r.name) {
        setRefName(r.name);
        setRefProblem("");
      } else setRefProblem("We can't find that referral code. Check it with the person who sent you, or leave this empty.");
    });
  }

  // Appointments and weddings each have their own deposit (19 Dec 2026): a business with only weddings
  // picks just what holds the date; quotes set theirs on each quote.
  const forAppointments = services.some((x) => x.on && !x.item.eventDay && !x.item.quote) || !services.some((x) => x.on && x.item.eventDay && !x.item.quote);
  const forEvents = services.some((x) => x.on && x.item.eventDay && !x.item.quote);
  const depositPicked = (!forAppointments || depositMode !== null) && (!forEvents || (eventPercent !== null && eventPercent >= EVENT_DEPOSIT_MIN && eventPercent <= 100));
  const ready: Record<Step, boolean> = {
    trade: trades.length > 0,
    name: name.trim().length > 1 && !!normalizeNgPhone(whatsapp) && (!refCode.trim() || !!refName) && !refChecking,
    where: !!state && !!city.trim() && !!area.trim() && (!real || !!workPlace),
    work: !!workPlace,
    services: services.length > 0 && services.every((s) => !serviceProblem(s.item)),
    look: hasLogo === false || (hasLogo === true && !!logoUrl),
    photos: photos.length >= MIN_PHOTOS && !uploading,
    group: true,
    hours: Object.values(hours).some((d) => d.open) && Object.values(hours).every((d) => !d.open || toMinutes(d.to) > toMinutes(d.from)),
    live: true,
    id: idName.trim().length > 2 && idPhoto,
    bank: accountOk,
    deposit: depositPicked && (depositMode === null || depositMode === "off" || (depositMode === "fixed" ? depositFixed > 0 : depositPercent >= MIN_DEPOSIT_PERCENT)),
    rules: true,
    done: true,
    pay: transfers ? payHow === "later" || (payHow !== null && !!payBank && depositPicked) : depositPicked,
  };
  // The pay screen's button says what's still missing, so it never just sits greyed out.
  const payLabel =
    transfers && payHow === null
      ? "Pick how clients pay"
      : transfers && payHow !== "later" && !payBank
        ? "Add your bank account"
        : !(transfers && payHow === "later") && !depositPicked
          ? "Pick a deposit amount"
          : "Continue";
  const filed = groups.some((g) => g.photoIds.length > 0);
  const label: Partial<Record<Step, string>> = { group: filed ? "Save my groups" : "Skip for now", services: services.length ? "Next" : "Add a service first", pay: payLabel, live: "Take deposits", id: "Send my ID", deposit: depositMode === "off" ? "Continue" : "Use this deposit", rules: "Save my rules", hours: flow9 ? "Next" : "Put my page live" };

  function saveGroups() {
    if (!filed) return go("hours");
    setProblem(undefined);
    start(async () => {
      const r = await saveStartGroups(groups.filter((g) => g.photoIds.length));
      if (!r.ok) return setProblem(r.error);
      track(EVENTS.setupStep, { step: "groups_saved", real, groups: groups.filter((g) => g.photoIds.length).length });
      go("hours");
    });
  }

  // A group name tapped on or off; tapping one that's on opens it for photos.
  function toggleGroup(name: string) {
    const at = groups.findIndex((g) => g.name.toLowerCase() === name.toLowerCase());
    if (at < 0) {
      if (groups.length >= MAX_GROUPS) return;
      setGroups([...groups, { name, photoIds: [] }]);
      setOpenGroup(groups.length);
    } else if (at !== openGroup) setOpenGroup(at);
    else {
      setGroups(groups.filter((_, i) => i !== at));
      setOpenGroup(0);
    }
  }

  // A photo sits in one group: tapping it puts it in the open group, or takes it out again.
  function tapPhoto(id: string) {
    setGroups(groups.map((g, i) => (i === openGroup ? { ...g, photoIds: g.photoIds.includes(id) ? g.photoIds.filter((x) => x !== id) : [...g.photoIds, id] } : { ...g, photoIds: g.photoIds.filter((x) => x !== id) })));
  }

  async function addLogo(file: File | undefined) {
    if (!file) return;
    setProblem(undefined);
    try {
      setLogoUrl(await uploadMedia(await (await fetch(await prepareLogo(file))).blob(), "logo"));
    } catch (e) {
      setProblem((e as Error).message);
    }
  }



  async function addPhotos(files: FileList | null) {
    if (!files?.length) return;
    setProblem(undefined);
    const picked = [...files].slice(0, 20 - photos.length);
    setUploading((n) => n + picked.length);
    for (const file of picked) {
      try {
        const prepared = await preparePortfolio(file);
        const [url, thumbUrl] = await Promise.all([uploadPhoto(prepared.url, "portfolio"), uploadPhoto(prepared.thumbUrl, "portfolio")]);
        const r = await addPhoto({ url, thumbUrl, ...prepared.details });
        if (!r.ok) {
          setProblem(r.error);
          break;
        }
        setPhotos(r.portfolio);
      } catch (e) {
        setProblem((e as Error).message);
      } finally {
        setUploading((n) => n - 1);
      }
    }
  }

  // A photo picked by mistake comes off straight away (the free uploads are still counted once).
  const [removing, setRemoving] = useState<string | null>(null);
  async function removePhoto(id: string) {
    setProblem(undefined);
    setRemoving(id);
    try {
      setPhotos(await savePortfolio(photos.filter((p) => p.id !== id).map((p) => ({ id: p.id, caption: p.caption }))));
    } catch {
      setProblem("That photo didn't come off. Try again.");
    } finally {
      setRemoving(null);
    }
  }

  const pct = Math.round((index / (steps.length - 1)) * 100);
  const depositWords = depositMode === "fixed" ? naira(depositFixed) : `${depositPercent}%`;
  // The owner's own name: from their account (real), or the demo's ID step.
  const firstName = (real ? ownerName.trim() : idName.trim()).split(/\s+/)[0] || "there";

  // Shared by the demo's own screens and the real setup's merged ones.
  const workBlock = (
    <>
            <div className="grid gap-2.5">
              <Choice on={workPlace === "shop"} onClick={() => setWorkPlace("shop")} icon={Store} title="Clients come to me" body="At my shop, salon or studio" />
              <Choice on={workPlace === "home"} onClick={() => setWorkPlace("home")} icon={Car} title="I go to clients" body="Their home, hotel or event" />
              <Choice on={workPlace === "both"} onClick={() => setWorkPlace("both")} icon={Repeat} title="Both" body="Clients choose when they book" />
            </div>
            {workPlace && workPlace !== "shop" && (
              <TravelZonesFields id="s-travel" city={city} state={state} cityFee={travelFee} onCityFee={setTravelFee} zones={zones} onZones={setZones} />
            )}
    </>
  );
  // One rule covers many services (19 Dec 2026: the owner read the old screen, worked out on one
  // service, as a deposit for that service only). Appointments and weddings each list theirs.
  const apptList = services.filter((x) => x.on && !x.item.eventDay && !x.item.quote).map((x) => ({ name: x.item.name, price: topPrice(x.item) }));
  const eventList = services.filter((x) => x.on && x.item.eventDay && !x.item.quote).map((x) => ({ name: x.item.name, price: topPrice(x.item) }));
  const pickEvent = (p: number) => {
    setEventPercent(p);
    // The booking rule about it follows the choice.
    setRules((r) => r && r.map((x) => (/^Wedding and event days/.test(x) ? presetRules("shop", true, p).at(-1)! : x)));
  };
  const eventValid = eventPercent !== null && eventPercent >= EVENT_DEPOSIT_MIN && eventPercent <= 100;
  const both = forAppointments && forEvents;
  // One kind of service: the lead says it covers all of them. Both: one rule for each.
  const depositLead = both
    ? "Clients pay it when they book. If they don't come, you keep it. Set one for your appointments and one for weddings and events."
    : "Clients pay it when they book. It's the same for all your services. If they don't come, you keep it.";
  const depositBlock = (
    <>
            {both && (
              <div className="-mb-1">
                <h3 className="text-title">Appointments</h3>
                <p className="text-caption text-ink-muted">{namesLine(apptList.map((x) => x.name))}</p>
              </div>
            )}
            {forAppointments && (
            <>
            <div className="flex flex-wrap gap-2">
              {[20, 30, 40, 50].map((p) => (
                <Chip key={p} on={depositMode === "percent" && depositPercent === p} onClick={() => { setDepositMode("percent"); setDepositPercent(p); }}>
                  <span className="grid py-1 text-left leading-tight">
                    <span>{p}%</span>
                    {p === SUGGESTED_DEPOSIT_PERCENT && <span className="text-xs font-normal opacity-80">most pick this</span>}
                  </span>
                </Chip>
              ))}
              <Chip on={depositMode === "fixed"} onClick={() => setDepositMode("fixed")}>
                Fixed amount
              </Chip>
              {flow9 && !transfers && (
                <Chip on={depositMode === "off"} onClick={() => setDepositMode("off")}>
                  No deposit for now
                </Chip>
              )}
            </div>
            {depositMode === "off" && <Note icon={Clock}>Without a deposit, people who book and don&apos;t come cost you the time. You can add one later in Booking settings.</Note>}
            {depositMode === "percent" ? (
              <Field id="s-dp" label="Or type your own">
                <PercentInput id="s-dp" value={depositPercent} onChange={setDepositPercent} label="Deposit percentage" />
                {depositPercent < MIN_DEPOSIT_PERCENT && <p className="text-caption mt-1.5 text-ink-muted">At least {MIN_DEPOSIT_PERCENT}%.</p>}
              </Field>
            ) : depositMode === "fixed" ? (
              <Field id="s-df" label="Deposit for every booking">
                <Naira id="s-df" value={depositFixed} onChange={setDepositFixed} />
              </Field>
            ) : null}
            {(depositMode === "percent" || depositMode === "fixed") && (
              <PayNowList
                services={apptList}
                depositFor={(price) => depositOn(price, depositMode === "fixed" ? { mode: "fixed", amount: depositFixed } : { mode: "percent", percent: depositPercent })}
              />
            )}
            </>
            )}
            {forEvents && (
              <div className="grid gap-2 pt-1">
                {both && (
                  <div>
                    <h3 className="text-title">Weddings and events</h3>
                    <p className="text-caption text-ink-muted">{namesLine(eventList.map((x) => x.name))}. Usually more, because it takes the whole day.</p>
                  </div>
                )}
                <div className="flex flex-wrap gap-2">
                  {EVENT_DEPOSIT_CHOICES.map((p) => (
                    <Chip key={p} on={eventPercent === p} onClick={() => pickEvent(p)}>
                      <span className="grid py-1 text-left leading-tight">
                        <span>{p >= 100 ? "Full price" : `${p}%`}</span>
                        {p === EVENT_DEPOSIT_PERCENT && <span className="text-xs font-normal opacity-80">most pick this</span>}
                      </span>
                    </Chip>
                  ))}
                </div>
                <Field id="s-ep" label="Or type your own">
                  <PercentInput id="s-ep" value={eventPercent ?? 0} onChange={pickEvent} label="Wedding and event deposit percentage" />
                  {eventPercent !== null && eventPercent < EVENT_DEPOSIT_MIN && <p className="text-caption mt-1.5 text-ink-muted">At least {EVENT_DEPOSIT_MIN}%.</p>}
                </Field>
                {eventValid && <PayNowList services={eventList} depositFor={(price) => depositOn(price, { mode: "percent", percent: eventPercent! })} />}
              </div>
            )}
            {((forAppointments && (depositMode === "percent" || depositMode === "fixed")) || (forEvents && eventValid)) && (
              <p className="text-caption -mt-1 text-ink-muted">The rest is paid on the day. {ROUND_UP_WORDS}</p>
            )}
            {services.some((x) => x.on && x.item.quote) && <Note icon={Info}>Services you send a quote for: you set the deposit on each quote.</Note>}
            {flow9 && (depositMode === "percent" || depositMode === "fixed" || (forEvents && eventPercent !== null)) && (
              <Note icon={ShieldCheck}>
                <b>Starts when we approve your ID.</b> You send it on the next screen: it takes 2 minutes. The moment we&apos;ve checked it{transfers ? "" : " and your bank account is in"}, clients pay {forAppointments && depositMode !== "off" && depositMode !== null ? depositWords : eventPercent! >= 100 ? "the full price" : `${eventPercent}%`} when they book.
              </Note>
            )}
    </>
  );
  const rulesBlock = rules && (
    <>
            <div className="divide-y divide-line rounded-card border border-line bg-surface-raised">
              {rules.map((r, i) => (
                <div key={i} className="flex items-start gap-2.5 px-4 py-3 focus-within:outline-2 focus-within:outline-brand">
                  <CircleCheck size={20} className="mt-0.5 shrink-0 text-success" aria-hidden="true" />
                  <textarea
                    aria-label={`Rule ${i + 1}`}
                    className="min-h-11 min-w-0 flex-1 resize-none bg-transparent text-[15px] leading-[22px] outline-none [field-sizing:content]"
                    value={r}
                    onChange={(e) => setRules(rules.map((x, j) => (j === i ? e.target.value : x)))}
                  />
                  <button type="button" aria-label={`Remove rule ${i + 1}`} className="-mt-2 -mr-2 grid size-11 shrink-0 place-items-center text-ink-muted" onClick={() => setRules(rules.filter((_, j) => j !== i))}>
                    <Trash2 size={18} aria-hidden="true" />
                  </button>
                </div>
              ))}
            </div>
            <button type="button" className="btn btn-secondary rounded-pill justify-self-start" onClick={() => setRules([...rules, ""])}>
              <Plus aria-hidden="true" /> Add a rule
            </button>
    </>
  );

  return (
    <div className="mx-auto flex min-h-dvh max-w-[480px] flex-col bg-surface">
      {step !== "done" && (
        <div className="sticky top-0 z-10 flex items-center gap-2 border-b border-line bg-surface px-2 py-2">
          <button type="button" onClick={back} disabled={index <= floor} aria-label="Back" className="grid size-11 place-items-center rounded-pill disabled:opacity-0">
            <ArrowLeft size={22} aria-hidden="true" />
          </button>
          <div className="h-1.5 flex-1 overflow-hidden rounded-pill bg-surface-sunken" role="progressbar" aria-label="Setup progress" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
            <div className="h-full rounded-pill bg-brand transition-[width]" style={{ width: `${pct}%` }} />
          </div>
          {slug && index > STEPS.indexOf("services") ? (
            <Link href={`/${slug}`} target="_blank" className="text-label flex min-h-11 items-center gap-1 px-2 text-brand">
              <Eye size={16} aria-hidden="true" /> See page
            </Link>
          ) : (
            <span className="w-11" />
          )}
        </div>
      )}

      <main className="grid flex-1 content-start gap-5 px-4 pt-5 pb-6">
        {step === "trade" && (
          <>
            <Title title="What do you do?" lead="Pick all that apply. We'll fill in your page for you." />
            <div className="grid grid-cols-2 gap-2.5">
              {tradeTiles.map((t) => {
                const Icon = TRADE_ICONS[t.id];
                const on = trades.includes(t.id);
                return (
                  <button
                    key={t.id}
                    type="button"
                    aria-pressed={on}
                    onClick={() => setTrades((cur) => (cur.includes(t.id) ? cur.filter((x) => x !== t.id) : [...cur, t.id]))}
                    className={`relative grid min-h-24 content-start gap-2 rounded-card border-2 p-3 text-left ${on ? "border-brand bg-brand-soft" : "border-line bg-surface-raised"}`}
                  >
                    {on && (
                      <span className="absolute top-2.5 right-2.5 grid size-5.5 place-items-center rounded-pill bg-brand text-on-brand">
                        <Check size={14} aria-hidden="true" />
                      </span>
                    )}
                    <span className={`grid size-10 place-items-center rounded-pill ${on ? "bg-brand text-on-brand" : "bg-brand-soft text-brand"}`}>
                      <Icon size={20} aria-hidden="true" />
                    </span>
                    <span className="grid gap-0.5">
                      <span className="text-[15px] leading-tight font-semibold">{t.name}</span>
                      <span className="text-caption leading-snug text-ink-muted">{t.examples}</span>
                    </span>
                  </button>
                );
              })}
            </div>
            <p className="text-body text-center text-ink-muted">
              Sell clothes, wigs or other products?{" "}
              <a href={storesLink("tikka-setup")} className="inline-flex min-h-11 items-center font-semibold text-brand underline underline-offset-4">
                Tikka Stores builds your online store
              </a>
            </p>
            <p className="text-body text-center text-ink-muted">
              Don&apos;t see what you do?{" "}
              <a href={notListedWhatsApp()} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center font-semibold text-brand underline underline-offset-4">
                Message us on WhatsApp
              </a>
            </p>
          </>
        )}

        {step === "name" && (
          <>
            <Title title="What's your business called?" lead="This goes at the top of your page." />
            <Field id="s-name" label="Business name">
              <input id="s-name" className="input h-13 text-[17px]" value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Ada's Hair Studio" maxLength={40} autoComplete="organization" />
            </Field>
            <Field id="s-wa" label="Your WhatsApp number" hint="Clients message you here from your page.">
              <input id="s-wa" className="input h-13 text-[17px]" value={whatsapp} onChange={(e) => setWhatsapp(e.target.value)} inputMode="tel" placeholder="0803 000 0000" autoComplete="tel-national" />
            </Field>
            <div>
              <span className="text-label mb-1.5 block">Where clients find you (if you use them)</span>
              <div className="grid gap-2">
                {SOCIALS.map(([k, label, ph]) =>
                  socials[k] !== undefined ? (
                    <div key={k} className="flex h-13 items-center rounded-md border border-line-strong bg-surface-raised pl-4 focus-within:outline-2 focus-within:outline-brand">
                      <span className="text-caption w-20 shrink-0 text-ink-muted">{label}</span>
                      <input
                        aria-label={`${label} username or link`}
                        className="h-full min-w-0 flex-1 bg-transparent px-1 text-[17px] outline-none"
                        value={socials[k]}
                        onChange={(e) => setSocials({ ...socials, [k]: e.target.value })}
                        placeholder={ph}
                        autoCapitalize="off"
                      />
                      <button
                        type="button"
                        aria-label={`Remove ${label}`}
                        className="grid size-11 shrink-0 place-items-center text-ink-muted"
                        onClick={() => {
                          const next = { ...socials };
                          delete next[k];
                          setSocials(next);
                        }}
                      >
                        <X size={18} aria-hidden="true" />
                      </button>
                    </div>
                  ) : null,
                )}
              </div>
              <div className="mt-2 flex flex-wrap gap-2">
                {SOCIALS.filter(([k]) => socials[k] === undefined).map(([k, label]) => (
                  <Chip key={k} on={false} onClick={() => setSocials({ ...socials, [k]: "" })}>
                    + {label}
                  </Chip>
                ))}
              </div>
            </div>
            {real && (
              <div>
                <label htmlFor="s-ref" className="text-label mb-1.5 block">
                  Referral code <span className="font-normal text-ink-muted">(optional)</span>
                </label>
                {refName ? (
                  <div className="flex min-h-13 items-center gap-3 rounded-md border border-line bg-surface-raised px-4">
                    <Check size={18} className="shrink-0 text-success" aria-hidden="true" />
                    <span className="text-body min-w-0 flex-1">
                      Referral code <b className="font-mono">{refCode.trim().toLowerCase()}</b> from <b>{refName}</b>
                    </span>
                    <button
                      type="button"
                      className="text-label min-h-11 shrink-0 text-brand"
                      onClick={() => {
                        setRefName("");
                        setRefCode("");
                      }}
                    >
                      Change
                    </button>
                  </div>
                ) : (
                  <>
                    <div className="flex gap-2">
                      <input
                        id="s-ref"
                        className="input h-13 min-w-0 flex-1 text-[17px]"
                        value={refCode}
                        onChange={(e) => {
                          setRefCode(e.target.value);
                          setRefProblem("");
                        }}
                        onBlur={checkRef}
                        placeholder="e.g. ada or k7m2xq"
                        maxLength={20}
                        autoCapitalize="off"
                        autoComplete="off"
                      />
                      <button type="button" className="btn btn-secondary h-13 shrink-0 px-4" disabled={!refCode.trim() || refChecking} onClick={checkRef}>
                        {refChecking ? <Loader2 className="animate-spin" aria-hidden="true" /> : null} Check
                      </button>
                    </div>
                    {refProblem ? (
                      <p role="alert" className="text-caption mt-1.5 text-danger">
                        {refProblem}
                      </p>
                    ) : (
                      <p className="text-caption mt-1.5 text-ink-muted">Did someone send you to Tikka? Type the referral code they gave you: one word, no spaces. Not their name. No code? Leave this empty.</p>
                    )}
                  </>
                )}
              </div>
            )}
          </>
        )}

        {step === "look" && (
          <>
            <Title title="Your logo and brand colour" lead="They go on your booking page, your Book button and your business cards. Here's how they look." />
            <PagePreview
              name={name}
              initials={initialsFrom(name) || "AB"}
              logoUrl={hasLogo ? logoUrl : undefined}
              brandColor={brandColor}
            />
            <div className="grid gap-2.5">
              <span className="text-label">Do you have a logo?</span>
              <Choice on={hasLogo === true} onClick={() => setHasLogo(true)} icon={ImagePlus} title="Yes, I have a logo" body="Add it and it shows on your page and cards" />
              <Choice on={hasLogo === false} onClick={() => setHasLogo(false)} icon={Type} title="Not yet" body={`Your initials show instead (${initialsFrom(name) || "AB"}). Add a logo any time.`} />
              {hasLogo && (
                <div className="flex items-center gap-3 rounded-card border border-line bg-surface-raised p-3">
                  <span className="grid size-16 shrink-0 place-items-center overflow-hidden rounded-pill text-xl font-extrabold" style={{ background: brandColor, color: checkBrandColor(brandColor).on }}>
                    {logoUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element -- demo media from memory
                      <img src={logoUrl} alt="Your logo" className="size-full object-cover" />
                    ) : (
                      initialsFrom(name) || "AB"
                    )}
                  </span>
                  <label className="btn btn-secondary relative cursor-pointer rounded-pill">
                    <ImagePlus aria-hidden="true" /> {logoUrl ? "Change logo" : "Add your logo"}
                    <input type="file" accept="image/*" className="absolute inset-0 cursor-pointer opacity-0" onChange={(e) => addLogo(e.target.files?.[0])} />
                  </label>
                </div>
              )}
            </div>
            <div className="grid gap-2.5">
              <div>
                <span className="text-label block">Your brand colour</span>
                <span className="text-caption text-ink-muted">The colour people know your business by. Pick one, or type your own.</span>
              </div>
              <div className="flex flex-wrap gap-2.5" role="radiogroup" aria-label="Brand colours">
                {BRAND_SWATCHES.map((c) => (
                  <button
                    key={c.hex}
                    type="button"
                    role="radio"
                    aria-label={c.name}
                    aria-checked={brandColor === c.hex}
                    onClick={() => (setBrandColor(c.hex), setColorText(""))}
                    className={`grid size-11 place-items-center rounded-pill border ${brandColor === c.hex ? "ring-2 ring-ink ring-offset-2 ring-offset-surface" : ""} ${c.hex === "#FFFFFF" || c.hex === "#F3E9D2" ? "border-line-strong" : "border-transparent"}`}
                    style={{ background: c.hex, color: checkBrandColor(c.hex).on }}
                  >
                    {brandColor === c.hex && <Check size={18} strokeWidth={3} aria-hidden="true" />}
                  </button>
                ))}
              </div>
              <Field id="s-color" label="Or type your colour" hint="A name like wine, navy or baby pink, or a code like #9C3B5C.">
                <div className="flex items-center gap-2">
                  <span className="size-13 shrink-0 rounded-md border border-line-strong" style={{ background: brandColor }} aria-hidden="true" />
                  <input
                    id="s-color"
                    className="input h-13 text-[17px]"
                    value={colorText}
                    onChange={(e) => {
                      setColorText(e.target.value);
                      const c = parseColor(e.target.value);
                      if (c) setBrandColor(c);
                    }}
                    placeholder="e.g. wine or #9C3B5C"
                    autoComplete="off"
                    spellCheck={false}
                  />
                </div>
              </Field>
              {colorText.trim() && !parseColor(colorText) ? (
                <p className="text-caption text-ink-muted">We don&apos;t know that colour yet. Try a name like navy, or a code like #1F3A93.</p>
              ) : (
                <p className="text-caption text-ink-muted">
                  {(() => {
                    // The swatch's name, or the words they typed ("Rose gold"), then the code.
                    const typed = colorText.trim() && !/^#?[0-9a-f]{3,6}$/i.test(colorText.trim()) ? colorText.trim().replace(/^./, (c) => c.toUpperCase()) : null;
                    const label = colorName(brandColor) ?? typed;
                    return (
                      <>
                        Picked: <b>{label ?? brandColor}</b>
                        {label ? ` · ${brandColor}` : ""}
                      </>
                    );
                  })()}
                </p>
              )}
              {!checkBrandColor(brandColor).ok && (
                <Note icon={Palette}>
                  Words on this colour may be hard to read.{" "}
                  <button type="button" className="font-semibold underline underline-offset-4" onClick={() => (setBrandColor(checkBrandColor(brandColor).suggestion ?? brandColor), setColorText(""))}>
                    Use a slightly darker shade
                  </button>
                </Note>
              )}
            </div>
            <Field id="s-tag" label="A short line about you (optional)" hint="Shown under your name, like “Bridal makeup that lasts all night”.">
              <input id="s-tag" className="input h-13 text-[17px]" value={tagline} onChange={(e) => setTagline(e.target.value)} maxLength={60} placeholder="e.g. Neat braids, done on time" />
            </Field>
          </>
        )}

        {step === "where" && (
          <>
            <Title title="Where are you?" lead="Clients see your area, like Lekki, Lagos. Never your street address." />
            <Field id="s-state" label="State">
              <select
                id="s-state"
                className="input h-13 text-[17px]"
                value={state}
                onChange={(e) => {
                  setState(e.target.value);
                  setCity(citiesFor(e.target.value)[0] ?? "");
                  setTravelFee(travelFeeFor(e.target.value));
                  setZones((z) => ({ ...z, state: z.state === null ? null : startZones(travelFeeFor(e.target.value)).state }));
                }}
              >
                <option value="" disabled>
                  Pick your state
                </option>
                {STATE_NAMES.map((s) => (
                  <option key={s}>{s}</option>
                ))}
              </select>
            </Field>
            <Field id="s-city" label="City or town">
              <select id="s-city" className="input h-13 text-[17px]" value={city} disabled={!state} onChange={(e) => setCity(e.target.value)}>
                {!state && <option value="">Pick your state first</option>}
                {citiesFor(state).map((c) => (
                  <option key={c}>{c}</option>
                ))}
              </select>
            </Field>
            <Field id="s-area" label="Area" hint="The part of town people know, not your street.">
              <input id="s-area" className="input h-13 text-[17px]" value={area} onChange={(e) => setArea(e.target.value)} placeholder={areaExample(city) ? `e.g. ${areaExample(city)}` : "The area people know"} maxLength={40} />
            </Field>
            {flow9 && (
              <>
                <h2 className="text-title pt-2">Where do you work?</h2>
                {workBlock}
              </>
            )}
          </>
        )}

        {step === "work" && (
          <>
            <Title title="Where do you work?" />
            {workBlock}
          </>
        )}

        {step === "services" && (
          <>
            <Title title="Your services" lead="What do you offer, and what does it cost? Add them one at a time. Clients book these on your page." />
            <ServicesEditor budgets={budgets === true} services={services} onChange={setServices} work={photos} ideas={ideas} groupIdeas={trades.map((t) => TRADES.find((x) => x.id === t)?.name ?? "").filter(Boolean)} />
            {services.some((s) => s.on && offerPrices(s.item).length > 0) && (
              <BudgetQuestion value={budgets} onPick={setBudgets}>
                {budgets !== null && (
                  <p role="status" className="text-caption text-ink-muted">
                    {budgets ? "Tap a service to add the lowest you'd take. Only you see it, and you can skip this." : "Clients only see your prices. You can change this any time."}
                  </p>
                )}
              </BudgetQuestion>
            )}
            {services.length > 0 && extras.length > 0 && (
              <details className="rounded-card border border-line bg-surface-raised">
                <summary className="flex min-h-14 cursor-pointer list-none items-center justify-between gap-2 px-4">
                  <span>
                    <b className="block">Extras clients can add (optional)</b>
                    <span className="text-caption text-ink-muted">{extras.some((x) => x.on) ? `${extras.filter((x) => x.on).length} on` : "Like a wash or lashes, added when they book"}</span>
                  </span>
                </summary>
                <div className="divide-y divide-line border-t border-line">
                  {extras.map((x, i) => (
                    <div key={x.name} className="flex items-center gap-3 px-4 py-3">
                      <Tick on={x.on} label={`Offer ${x.name}`} onClick={() => setExtras(extras.map((y, j) => (j === i ? { ...y, on: !y.on } : y)))} />
                      <span className="min-w-0 flex-1 text-[15px]">{x.name}</span>
                      <div className="w-30 shrink-0">
                        <Naira id={`s-x-${i}`} small plus value={x.price} onChange={(v) => setExtras(extras.map((y, j) => (j === i ? { ...y, price: v } : y)))} label={`Price for ${x.name}`} />
                      </div>
                    </div>
                  ))}
                </div>
              </details>
            )}
          </>
        )}

        {step === "photos" && (
          <>
            <Title title="Add your work" lead={`Add ${MIN_PHOTOS} photos of your best work. This is what makes people book.`} />
            <div className="grid grid-cols-3 gap-1.5">
              {photos.map((p, i) => (
                <div key={p.id} className="relative">
                  {/* eslint-disable-next-line @next/next/no-img-element -- just uploaded */}
                  <img src={p.thumbUrl} alt={`Your photo ${i + 1}`} className={`aspect-square w-full rounded-md object-cover ${removing === p.id ? "opacity-40" : ""}`} />
                  <button
                    type="button"
                    aria-label={`Remove photo ${i + 1}`}
                    disabled={!!removing}
                    onClick={() => removePhoto(p.id)}
                    className="absolute top-0 right-0 grid size-11 place-items-center"
                  >
                    <span className="grid size-7 place-items-center rounded-pill bg-ink/75 text-surface">
                      {removing === p.id ? <Loader2 size={14} className="animate-spin" aria-hidden="true" /> : <X size={16} aria-hidden="true" />}
                    </span>
                  </button>
                </div>
              ))}
              {Array.from({ length: uploading }, (_, i) => (
                <div key={`up-${i}`} className="grid aspect-square place-items-center rounded-md bg-surface-sunken">
                  <Loader2 className="animate-spin text-ink-muted" aria-label="Uploading" />
                </div>
              ))}
              <label className="relative grid aspect-square cursor-pointer place-items-center content-center gap-1 rounded-md border-2 border-dashed border-line-strong text-sm font-semibold">
                <ImagePlus size={24} aria-hidden="true" />
                Add photos
                <input type="file" accept="image/*" multiple className="absolute inset-0 cursor-pointer opacity-0" onChange={(e) => addPhotos(e.target.files)} />
              </label>
            </div>
            <p className="text-caption text-ink-muted">
              {photos.length < MIN_PHOTOS ? `${MIN_PHOTOS - photos.length} more to go.` : `${photos.length} photos. Add more now or any time later on Your page.`}
            </p>
            {photos.length < MIN_PHOTOS && !uploading && (
              // Their photos may be on another phone or on Instagram: don't stop setup here.
              <button type="button" className="text-label inline-flex min-h-11 items-center justify-self-start text-brand underline underline-offset-4" onClick={() => go("hours")}>
                I&apos;ll add them later
              </button>
            )}
          </>
        )}

        {step === "group" && (
          <>
            <Title title="Group your work" lead="Put your photos in groups, like Bridal or Owambe. Each group gets its own page on your site, with a Book button." />
            <div className="grid gap-2">
              <span className="text-label">Pick your groups</span>
              <div className="flex flex-wrap gap-2">
                {[...new Set([...groupIdeas(trades), ...groups.map((g) => g.name)])].map((idea) => {
                  const at = groups.findIndex((g) => g.name.toLowerCase() === idea.toLowerCase());
                  const on = at >= 0;
                  return (
                    <button
                      key={idea}
                      type="button"
                      aria-pressed={on}
                      onClick={() => toggleGroup(idea)}
                      className={`inline-flex min-h-11 items-center gap-1.5 rounded-pill border-2 px-4 text-[15px] font-semibold ${on ? (at === openGroup ? "border-brand bg-brand text-on-brand" : "border-brand bg-brand-soft text-brand") : "border-line-strong bg-surface-raised"}`}
                    >
                      {on ? <Check size={16} aria-hidden="true" /> : <Plus size={16} aria-hidden="true" />}
                      {idea}
                      {on && groups[at].photoIds.length > 0 && <span className="font-mono text-[13px]">{groups[at].photoIds.length}</span>}
                    </button>
                  );
                })}
              </div>
              {groups.length < MAX_GROUPS && (
                <form
                  className="flex gap-2"
                  onSubmit={(e) => {
                    e.preventDefault();
                    const n = ownGroup.trim();
                    const bad = groupNameProblem(n, groups.map((g) => g.name));
                    if (bad) return setProblem(bad);
                    setProblem(undefined);
                    toggleGroup(n);
                    setOwnGroup("");
                  }}
                >
                  <input className="input min-w-0 flex-1" value={ownGroup} onChange={(e) => setOwnGroup(e.target.value)} placeholder="Or type your own, like Asoebi" maxLength={30} aria-label="Your own group name" />
                  <button type="submit" className="btn btn-secondary shrink-0" disabled={ownGroup.trim().length < 2}>
                    Add
                  </button>
                </form>
              )}
            </div>
            {groups.length > 0 ? (
              <div className="grid gap-2">
                <span className="text-label">Tap the photos for {groups[openGroup]?.name}</span>
                <div className="grid grid-cols-3 gap-1.5">
                  {photos.map((p, i) => {
                    const inGroup = groups.find((g) => g.photoIds.includes(p.id));
                    const here = inGroup === groups[openGroup];
                    return (
                      <button key={p.id} type="button" aria-pressed={here} aria-label={`Photo ${i + 1}${inGroup ? `, in ${inGroup.name}` : ""}`} onClick={() => tapPhoto(p.id)} className="relative">
                        {/* eslint-disable-next-line @next/next/no-img-element -- their own upload */}
                        <img src={p.thumbUrl} alt="" className={`aspect-square w-full rounded-md object-cover ${here ? "ring-4 ring-brand ring-offset-2 ring-offset-surface" : inGroup ? "opacity-50" : ""}`} />
                        {here && (
                          <span className="absolute top-1.5 right-1.5 grid size-7 place-items-center rounded-pill bg-brand text-on-brand">
                            <Check size={16} aria-hidden="true" />
                          </span>
                        )}
                        {inGroup && !here && <span className="absolute inset-x-1 bottom-1 truncate rounded-sm bg-ink/75 px-1.5 py-0.5 text-[12px] font-semibold text-surface">{inGroup.name}</span>}
                      </button>
                    );
                  })}
                </div>
                <p className="text-caption text-ink-muted">Photos you leave out still show on your page. You can change groups any time on Your page.</p>
              </div>
            ) : (
              <p className="text-caption text-ink-muted">Not now? Skip it. You can group your work any time on Your page.</p>
            )}
          </>
        )}

        {step === "hours" && (
          <>
            <Title title="When do you work?" lead="Clients can only book inside these times." />
            {hasEventDays && (
              <Note icon={Clock}>Weddings and events aren&apos;t limited to these hours: clients pick any date and a call time from 5am.</Note>
            )}
            <div className="grid gap-2">
              {(
                [
                  ["weekdays", "Monday to Friday"],
                  ["saturday", "Saturday"],
                  ["sunday", "Sunday"],
                ] as const
              ).map(([k, l]) => {
                const d = hours[k];
                const set = (patch: Partial<typeof d>) => setHours({ ...hours, [k]: { ...d, ...patch } });
                return (
                  <div key={k} className="grid gap-2 rounded-md border border-line bg-surface-raised px-4 py-3">
                    <button type="button" className="flex min-h-9 items-center justify-between text-left" aria-pressed={d.open} onClick={() => set({ open: !d.open })}>
                      <b>{l}</b>
                      <span className="flex items-center gap-3">
                        <span className="text-caption text-ink-muted">{d.open ? "Open" : "Closed"}</span>
                        <Switch on={d.open} />
                      </span>
                    </button>
                    {d.open && (
                      <>
                        <div className="grid grid-cols-2 gap-2">
                          {(
                            [
                              ["from", "Opens"],
                              ["to", "Closes"],
                            ] as const
                          ).map(([f, word]) => {
                            const list = HALF_HOURS.includes(d[f]) ? HALF_HOURS : [...HALF_HOURS, d[f]].sort();
                            return (
                              <label key={f} className="grid min-w-0 gap-1">
                                <span className="text-caption text-ink-muted">{word}</span>
                                <select className="input h-12 min-w-0 px-3" value={d[f]} onChange={(e) => set({ [f]: e.target.value })} aria-label={`${l} ${word.toLowerCase()}`}>
                                  {list.map((t) => (
                                    <option key={t} value={t}>
                                      {ampm(t)}
                                    </option>
                                  ))}
                                </select>
                              </label>
                            );
                          })}
                        </div>
                        {toMinutes(d.to) <= toMinutes(d.from) && (
                          <p role="alert" className="text-caption font-semibold text-danger">
                            Closing time must be after opening time.
                          </p>
                        )}
                      </>
                    )}
                  </div>
                );
              })}
            </div>
            <div className="grid gap-3 rounded-card border border-line bg-surface-raised p-4">
              <h2 className="text-title">{teamWords ? "Do you work with a team?" : "Can you take more than one client at once?"}</h2>
              <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="More than one client at once">
                {(
                  [
                    [false, "No, just me"],
                    [true, "Yes"],
                  ] as const
                ).map(([v, word]) => (
                  <button
                    key={word}
                    type="button"
                    role="radio"
                    aria-checked={manyAtOnce === v}
                    onClick={() => {
                      setManyAtOnce(v);
                      setCapacity(v ? Math.max(2, capacity) : 1);
                    }}
                    className={`min-h-12 rounded-md border-2 px-3 font-semibold ${manyAtOnce === v ? "border-brand bg-brand-soft" : "border-line-strong bg-surface"}`}
                  >
                    {word}
                  </button>
                ))}
              </div>
              {manyAtOnce ? (
                <div className="grid gap-1 text-center">
                  <span className="text-label">{teamWords ? "How many clients can you take at the same time?" : "How many at once?"}</span>
                  <div className="flex flex-wrap justify-center gap-1.5 text-brand" aria-hidden="true">
                    {Array.from({ length: capacity }, (_, i) => (teamWords ? <UserRound key={i} size={28} /> : <ArmchairIcon key={i} size={28} />))}
                  </div>
                  <div className="flex items-center justify-center gap-5 py-2">
                    <button type="button" className="grid size-14 place-items-center rounded-pill border border-line-strong bg-surface text-2xl" aria-label="Fewer" onClick={() => setCapacity(Math.max(2, capacity - 1))}>
                      −
                    </button>
                    <span className="w-14 text-[44px] leading-none font-extrabold" aria-live="polite">
                      {capacity}
                    </span>
                    <button type="button" className="grid size-14 place-items-center rounded-pill border border-line-strong bg-surface text-2xl" aria-label="More" onClick={() => setCapacity(Math.min(8, capacity + 1))}>
                      +
                    </button>
                  </div>
                  <p className="text-caption text-ink-muted">
                    {teamWords
                      ? `${capacity} clients can book the same time, like you and ${capacity - 1} more on your team.`
                      : `${capacity} clients can book the same time, like ${capacity} chairs or ${capacity} people working.`}
                    {hasEventDays ? " A wedding or event still takes the whole day." : ""}
                  </p>
                </div>
              ) : (
                <p className="text-caption text-ink-muted">
                  {teamWords ? "One client at a time" : "One client at a time"}
                  {hasEventDays ? ", and one wedding or event a day" : ""}. You can change this later in Booking settings.
                </p>
              )}
            </div>
          </>
        )}

        {step === "pay" && (
          <>
            <Title
              title="How clients pay you"
              lead={
                transfers
                  ? "Clients pay a small deposit when they book, so they turn up. If they don't come, you keep it."
                  : "Pick a deposit so people who book turn up. If they don't come, you keep it."
              }
            />
            {transfers && (
              <>
                <h2 className="text-title pt-2">How can clients pay the deposit?</h2>
                <div className="grid gap-2.5" role="radiogroup" aria-label="How can clients pay the deposit?">
                  <Choice
                    on={payHow === "transfer"}
                    onClick={() => setPayHow("transfer")}
                    icon={Landmark}
                    title="Bank transfer"
                    body="They send it straight to your bank account. You check your bank app and confirm it came in. Tikka takes 0%."
                  />
                  <Choice
                    on={payHow === "both"}
                    onClick={() => setPayHow("both")}
                    icon={CreditCard}
                    title="Bank transfer or card"
                    body={`The same, and they can pay by card too. A card payment has a fee of ${TIKKA_FEE_LINE}. Transfers stay at 0%.`}
                  />
                  <Choice
                    on={payHow === "later"}
                    onClick={() => setPayHow("later")}
                    icon={Store}
                    title="Not now"
                    body="No deposit for now: clients pay everything at your shop. You can add your bank any time in Get paid."
                  />
                </div>
                <p className="text-caption text-ink-muted">You can change this any time in Get paid.</p>
              </>
            )}
            {transfers && (payHow === "transfer" || payHow === "both") && (
              <>
                <h2 className="text-title pt-2">Your bank account</h2>
                <p className="text-caption -mt-3 text-ink-muted">Clients send their deposit here. Use your business account if you have one.</p>
                <PayBank value={payBank} onChange={setPayBank} demo={!real} />
              </>
            )}
            {(!transfers || ((payHow === "transfer" || payHow === "both") && payBank)) && (
              <>
                <h2 className="text-title pt-2">How much deposit?</h2>
                <p className="text-caption -mt-3 text-ink-muted">{depositLead}</p>
                {depositBlock}
              </>
            )}
            {rules && (!transfers || payHow !== null) && (
              <div className="rounded-card border border-line bg-surface-raised">
                <button type="button" aria-expanded={rulesOpen} onClick={() => setRulesOpen(!rulesOpen)} className="flex min-h-14 w-full items-center justify-between gap-3 px-4 text-left">
                  <span>
                    <b className="block">Your booking rules</b>
                    <span className="text-caption text-ink-muted">Clients see these before they pay. We wrote the usual ones.</span>
                  </span>
                  <span className="text-label shrink-0 text-brand">
                    {rules.filter((r) => r.trim()).length} rules · {rulesOpen ? "Done" : "Change"}
                  </span>
                </button>
                {rulesOpen && <div className="grid gap-3 border-t border-line p-3">{rulesBlock}</div>}
              </div>
            )}
          </>
        )}

        {step === "live" && (
          <>
            <div className="grid justify-items-center gap-3 pt-2 text-center">
              <span className="grid size-18 place-items-center rounded-pill bg-success-soft text-success">
                <Check size={36} aria-hidden="true" />
              </span>
              <h1 className="text-heading">Your page is live!</h1>
              <p className="text-body-lg text-ink-muted">Clients can see your work and book a time.</p>
            </div>
            {/* What they have so far, and that it's a start they can change any time (28 Nov 2026). */}
            <div className="grid gap-1.5 rounded-card border border-line bg-surface-raised p-4">
              <p className="text-body">
                <b>This is your page to start with.</b> Bookings are on, so clients can book a free time inside your hours now.
              </p>
              <p className="text-caption text-ink-muted">
                You can change anything any time on Your page: services, prices, photos and hours. To finish it, add a cover photo and a few lines about you. Your dashboard shows what&apos;s left. To stop bookings for a while, pause them in Calendar → Settings.
              </p>
            </div>
            <div className="flex items-center gap-2 rounded-pill border border-line bg-surface-raised py-1.5 pr-1.5 pl-4">
              <span className="text-code min-w-0 flex-1 truncate [contain:inline-size]">usetikka.com/{slug}</span>
              <button type="button" className="btn min-h-10 rounded-pill" onClick={() => {
                  track(EVENTS.linkCopied, { where: "setup" });
                  navigator.clipboard?.writeText(`https://usetikka.com/${slug}`).catch(() => undefined);
                }}>
                Copy
              </button>
            </div>
            <Link href={`/${slug}`} target="_blank" className="btn btn-secondary btn-lg w-full rounded-pill">
              <ExternalLink aria-hidden="true" /> See your page
            </Link>
            <SharePage slug={slug} name={name} compact />
            {real ? (
              <>
                {idSent ? (
                  <Note tone="success" icon={CircleCheck}>
                    <b>ID sent.</b> We check it the same day and tell you on WhatsApp.
                    {depositMode && depositMode !== "off" ? ` Your ${depositWords} deposit starts the moment we approve it.` : ""}
                  </Note>
                ) : (
                  <div className="grid gap-2">
                    <Note tone="gold" icon={ShieldCheck}>
                      <b>One last thing: your ID (2 minutes).</b>{" "}
                      {transfers && payBank
                        ? "Clients will see “ID checked by Tikka” next to your account, so they're happy to send a deposit. Deposits start the moment we approve it."
                        : "Clients will see “ID checked by Tikka” on your page, so they trust you with a deposit. Deposits start the moment we approve it."}
                    </Note>
                    <KycForm short onSent={() => setIdSent(true)} />
                  </div>
                )}
                <Link href="/app" className={`btn btn-lg w-full rounded-pill ${idSent ? "" : "btn-secondary"}`}>
                  {idSent ? "Go to my dashboard" : "Later, go to my dashboard"} <ArrowRight aria-hidden="true" />
                </Link>
              </>
            ) : transfers ? (
              <>
                <Note tone="gold" icon={ShieldCheck}>
                  <b>Here a real business sends its ID (2 minutes).</b> The demo skips it. Once Tikka approves the ID, the bank account counts as checked and deposits start by themselves.
                </Note>
                <Link href="/app" className="btn btn-lg w-full rounded-pill">
                  Go to my dashboard <ArrowRight aria-hidden="true" />
                </Link>
              </>
            ) : (
              <Note tone="gold" icon={ShieldCheck}>
                <b>One more step: stop no-shows.</b> Clients pay a small deposit when they book. If they don&apos;t come, you keep it.
              </Note>
            )}
          </>
        )}

        {step === "id" && (
          <>
            <Title title="Take deposits" lead="Money goes straight to your bank. Tikka never holds it. First, your ID, so we know it's really you." />
            <Field id="s-idt" label="Type of ID">
              <select id="s-idt" className="input h-13 text-[17px]" value={idType} onChange={(e) => setIdType(e.target.value)}>
                {ID_TYPES.map((t) => (
                  <option key={t}>{t}</option>
                ))}
              </select>
            </Field>
            <Field id="s-idn" label="Your name, as it is on the ID">
              <input id="s-idn" className="input h-13 text-[17px]" value={idName} onChange={(e) => setIdName(e.target.value)} placeholder="e.g. Adaeze Okoro" autoComplete="name" />
            </Field>
            <div>
              <span className="text-label mb-1.5 block">Photo of the ID</span>
              <Choice on={idPhoto} onClick={() => setIdPhoto(true)} icon={idPhoto ? Check : Camera} title={idPhoto ? "Photo added" : "Take a photo"} body={idPhoto ? "Tap to change it" : "All four corners, clear and bright"} />
            </div>
            <div>
              <span className="text-label mb-1.5 block">Is your business registered with CAC?</span>
              <div className="flex gap-2">
                <Chip on={registered === "no"} onClick={() => setRegistered("no")}>
                  Not yet
                </Chip>
                <Chip on={registered === "yes"} onClick={() => setRegistered("yes")}>
                  Yes
                </Chip>
              </div>
              <p className="text-caption mt-1.5 text-ink-muted">Not registered is fine. You can still take deposits.</p>
            </div>
            <Demo>Demo: nothing is uploaded or checked. Please don&apos;t type real ID details.</Demo>
          </>
        )}

        {step === "bank" && (
          <>
            <Title title="Where should we send your money?" lead="Deposits land here, usually the next working day." />
            <Field id="s-bank" label="Bank">
              <select
                id="s-bank"
                className="input h-13 text-[17px]"
                value={bank}
                onChange={(e) => {
                  setBank(e.target.value);
                  setAccountOk(false);
                }}
              >
                <option value="">Choose your bank</option>
                {BANKS.map((b) => (
                  <option key={b}>{b}</option>
                ))}
              </select>
            </Field>
            <Field id="s-acct" label="Account number">
              <input
                id="s-acct"
                className="input text-code h-13 text-[17px]"
                inputMode="numeric"
                maxLength={10}
                value={account}
                onChange={(e) => {
                  setAccount(e.target.value.replace(/\D/g, "").slice(0, 10));
                  setAccountOk(false);
                }}
                placeholder="10 digits"
              />
            </Field>
            {bank && account.length === 10 && (
              accountOk ? (
                <Note tone="success" icon={CircleCheck}>
                  <b>{(idName || "Adaeze Okoro").toUpperCase()}</b>
                  <br />
                  Confirmed. Deposits go to this account.
                </Note>
              ) : (
                <div className="grid gap-3 rounded-card border border-line bg-surface-raised p-4">
                  <div>
                    <span className="text-caption text-ink-muted">Name from your bank</span>
                    <div className="text-title">{(idName || "Adaeze Okoro").toUpperCase()}</div>
                  </div>
                  <div className="grid grid-cols-2 gap-2.5">
                    <button type="button" className="btn rounded-pill" onClick={() => setAccountOk(true)}>
                      Yes, that&apos;s me
                    </button>
                    <button type="button" className="btn btn-secondary rounded-pill" onClick={() => setAccount("")}>
                      No
                    </button>
                  </div>
                </div>
              )
            )}
            <Demo>Demo: any 10 digits work and nothing is checked. Please don&apos;t type a real account number.</Demo>
          </>
        )}

        {step === "deposit" && (
          <>
            <Title
              title="How much deposit?"
              lead={`${depositLead} You can change it any time.`}
            />
            {depositBlock}
          </>
        )}

        {step === "rules" && rules && (
          <>
            <Title title="Your booking rules" lead="Clients see these before they pay. We wrote the usual ones. Tap any line to change it." />
            {rulesBlock}
          </>
        )}

        {step === "done" && (
          <>
            <div className="grid justify-items-center gap-3 pt-6 text-center">
              <span className="grid size-18 place-items-center rounded-pill bg-success-soft text-success">
                <PartyPopper size={34} aria-hidden="true" />
              </span>
              <h1 className="text-heading">You&apos;re all set, {firstName}!</h1>
              <p className="text-body-lg text-ink-muted">{real ? "Clients can see your work and book you." : "Clients can book you and pay a deposit."}</p>
            </div>
            <ul className="grid gap-0.5 rounded-card border border-line bg-surface-raised px-4 py-2">
              {[
                "Your page is live",
                `${services.filter((s) => s.on).length} services with prices`,
                `${photos.length} photos of your work`,
                "Your working hours",
                ...(real
                  ? depositMode && depositMode !== "off"
                    ? [`Your deposit: ${depositWords}, starts when we approve your ID`]
                    : []
                  : ["ID sent: we check it the same day", `Deposits: ${depositWords} to ${bank || "your bank"}`]),
                "Your booking rules",
              ].map((t) => (
                <li key={t} className="flex min-h-12 items-center gap-3">
                  <span className="grid size-7 place-items-center rounded-pill bg-success text-on-success">
                    <Check size={16} aria-hidden="true" />
                  </span>
                  {t}
                </li>
              ))}
            </ul>
            {real ? (
              <>
                <Note tone="gold" icon={ShieldCheck}>
                  {depositMode && depositMode !== "off" ? (
                    <>
                      <b>Last step: your ID and bank.</b> We check your ID the same day. Then your {depositWords} deposit starts by itself.
                    </>
                  ) : (
                    <>
                      <b>Stop no-shows with deposits.</b> Add your ID and bank account. We check your ID the same day, then clients pay a deposit when they book.
                    </>
                  )}
                </Note>
                <Link href="/app/settings/get-paid" className="btn btn-lg w-full rounded-pill">
                  {depositMode && depositMode !== "off" ? "Add my ID and bank" : "Take deposits"} <ArrowRight aria-hidden="true" />
                </Link>
                <Link href="/app" className="btn btn-secondary btn-lg w-full rounded-pill">
                  Go to my dashboard
                </Link>
              </>
            ) : (
              <>
                <Note icon={Clock}>Until we&apos;ve checked your ID, clients can still book. Deposits switch on once it&apos;s checked.</Note>
                <Link href="/app" className="btn btn-lg w-full rounded-pill">
                  Go to my dashboard <ArrowRight aria-hidden="true" />
                </Link>
              </>
            )}
            <Link href={`/${slug}`} target="_blank" className="btn btn-secondary btn-lg w-full rounded-pill">
              <ExternalLink aria-hidden="true" /> See my page
            </Link>
          </>
        )}

        {problem && (
          <p role="alert" className="text-body rounded-md bg-danger-soft px-4 py-3 text-danger">
            {problem}
          </p>
        )}
      </main>

      {step !== "done" && !(flow9 && step === "live") && (
        <div className="sticky bottom-0 z-10 border-t border-line bg-surface px-4 pt-3 pb-[calc(12px+env(safe-area-inset-bottom))]">
          <button type="button" className="btn btn-lg w-full rounded-pill" disabled={!ready[step] || pending} onClick={next}>
            {pending ? <Loader2 className="animate-spin" aria-hidden="true" /> : null}
            {label[step] ?? "Next"} {!pending && <ArrowRight aria-hidden="true" />}
          </button>
        </div>
      )}
    </div>
  );
}

function Title({ title, lead }: { title: string; lead?: string }) {
  return (
    <div>
      <h1 className="text-heading text-balance">{title}</h1>
      {lead && <p className="text-body-lg mt-1.5 text-ink-muted">{lead}</p>}
    </div>
  );
}

function Field({ id, label, hint, children }: { id: string; label: string; hint?: string; children: React.ReactNode }) {
  return (
    <div>
      <label htmlFor={id} className="text-label mb-1.5 block">
        {label}
      </label>
      {children}
      {hint && <p className="text-caption mt-1.5 text-ink-muted">{hint}</p>}
    </div>
  );
}

function Naira({ id, value, onChange, small, plus, label }: { id: string; value: number; onChange: (v: number) => void; small?: boolean; plus?: boolean; label?: string }) {
  return (
    <div className={`flex items-center rounded-md border border-line-strong bg-surface-raised focus-within:outline-2 focus-within:outline-brand ${small ? "h-11 pl-2.5" : "h-13 pl-4"}`}>
      <span className="text-ink-muted">{plus ? "+₦" : "₦"}</span>
      <input
        id={id}
        aria-label={label}
        inputMode="numeric"
        className={`h-full min-w-0 flex-1 bg-transparent pr-2 pl-1 outline-none ${small ? "text-base" : "text-[17px]"}`}
        value={value ? value.toLocaleString("en-NG") : ""}
        onChange={(e) => onChange(digits(e.target.value))}
      />
    </div>
  );
}

function Choice({ on, onClick, icon: Icon, title, body }: { on: boolean; onClick: () => void; icon: LucideIcon; title: string; body: string }) {
  return (
    <button type="button" aria-pressed={on} onClick={onClick} className={`flex min-h-18 w-full items-center gap-3.5 rounded-card border-2 px-4 py-3.5 text-left ${on ? "border-brand bg-brand-soft" : "border-line bg-surface-raised"}`}>
      <span className={`grid size-11 shrink-0 place-items-center rounded-pill ${on ? "bg-brand text-on-brand" : "bg-surface-sunken text-ink-muted"}`}>
        <Icon size={22} aria-hidden="true" />
      </span>
      <span>
        <b className="block text-[17px]">{title}</b>
        <span className="text-caption text-ink-muted">{body}</span>
      </span>
    </button>
  );
}

function Chip({ on, onClick, children }: { on: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button type="button" aria-pressed={on} onClick={onClick} className={`inline-flex min-h-11 items-center rounded-pill border px-4 font-semibold ${on ? "border-brand bg-brand text-on-brand" : "border-line-strong bg-surface-raised"}`}>
      {children}
    </button>
  );
}

function Tick({ on, onClick, label }: { on: boolean; onClick: () => void; label: string }) {
  return (
    <button type="button" role="checkbox" aria-checked={on} aria-label={label} onClick={onClick} className={`grid size-7 shrink-0 place-items-center rounded-lg border-2 ${on ? "border-brand bg-brand text-on-brand" : "border-line-strong bg-surface-raised text-transparent"}`}>
      <Check size={16} aria-hidden="true" />
    </button>
  );
}

function Switch({ on }: { on: boolean }) {
  return (
    <span className={`relative inline-block h-7 w-11.5 shrink-0 rounded-pill transition-colors ${on ? "bg-brand" : "bg-line-strong"}`} aria-hidden="true">
      <span className={`absolute top-0.75 left-0.75 size-5.5 rounded-pill bg-surface-raised transition-transform ${on ? "translate-x-4.5" : ""}`} />
    </span>
  );
}

function Note({ tone, icon: Icon, children }: { tone?: "gold" | "success"; icon: LucideIcon; children: React.ReactNode }) {
  const bg = tone === "gold" ? "bg-gold-soft" : tone === "success" ? "bg-success-soft" : "bg-brand-soft";
  const fg = tone === "gold" ? "text-gold-text" : tone === "success" ? "text-success" : "text-brand";
  return (
    <div className={`flex gap-3 rounded-md px-4 py-3.5 ${bg}`}>
      <Icon size={22} className={`shrink-0 ${fg}`} aria-hidden="true" />
      <div className="text-body">{children}</div>
    </div>
  );
}

function Demo({ children }: { children: React.ReactNode }) {
  return (
    <p className="text-caption text-center text-ink-muted">{children}</p>
  );
}
