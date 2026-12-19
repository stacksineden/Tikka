// Travel in zones (19 Dec 2026; supabase/migrations/20261231580000_travel_zones.sql). An owner who
// goes to customers sets a fee in their city, a fee (or "I don't go there") elsewhere in their
// state, and whether they go to other states or outside Nigeria, where travel is agreed with the
// customer on WhatsApp. The customer picks where it is; private.travel_kobo() and
// private.price_choice() decide it on the server, mirrored here for the sheet and the demo.
import type { TravelReach } from "./types";

export type TravelZone = "city" | "state" | "far" | "abroad";
export const TRAVEL_ZONES: TravelZone[] = ["city", "state", "far", "abroad"];

/** In naira. state: null when they don't go elsewhere in their state. */
export interface TravelZones {
  state: number | null;
  far: boolean;
  abroad: boolean;
}

interface Travels {
  travelFee?: number;
  travelReach?: TravelReach;
  travelZones?: TravelZones;
}

/** The business's zones; businesses set up before zones keep what their reach allowed. */
export function zonesOf(b: Travels): TravelZones {
  if (b.travelZones) return b.travelZones;
  const r = b.travelReach;
  return { state: r === "state" || r === "nigeria" ? (b.travelFee ?? 0) : null, far: r === "nigeria", abroad: false };
}

/** The travel fee for a zone: a number of naira, "agree" (on WhatsApp), or null (they don't go there). */
export function zoneFee(b: Travels, zone: TravelZone): number | "agree" | null {
  if (zone === "city") return b.travelFee ?? 0;
  const z = zonesOf(b);
  if (zone === "state") return z.state;
  return (zone === "far" ? z.far : z.abroad) ? "agree" : null;
}

export interface ZoneOption {
  zone: TravelZone;
  /** "In Lagos", "Elsewhere in Lagos State", "Another state", "Outside Nigeria". */
  label: string;
  fee: number | "agree";
}

export function stateWords(state: string): string {
  return state === "FCT" ? "the FCT" : `${state} State`;
}

/** The zones a customer can pick, nearest first. */
export function zoneOptions(b: Travels & { city: string; state: string }): ZoneOption[] {
  const labels: Record<TravelZone, string> = {
    city: `In ${b.city}`,
    state: `Elsewhere in ${stateWords(b.state)}`,
    far: "Another state",
    abroad: "Outside Nigeria",
  };
  return TRAVEL_ZONES.flatMap((zone) => {
    const fee = zoneFee(b, zone);
    return fee === null ? [] : [{ zone, label: labels[zone], fee }];
  });
}

/** What search and older screens read: the furthest they go. */
export function reachFromZones(z: TravelZones): TravelReach {
  return z.far || z.abroad ? "nigeria" : z.state !== null ? "state" : "city";
}

/** "+₦5,000", "Free", "Travel agreed with you". */
export function feeWords(fee: number | "agree"): string {
  if (fee === "agree") return "Travel agreed with you";
  return fee > 0 ? `+₦${fee.toLocaleString("en-NG")}` : "No travel fee";
}

/** Typical fees to start from, by the state's prices: elsewhere in the state is three times the city's. */
export function startZones(cityFee: number): TravelZones {
  return { state: Math.max(5000, Math.round((cityFee * 3) / 500) * 500), far: true, abroad: false };
}

/** A zone from the browser, or undefined. */
export function cleanZone(z: unknown): TravelZone | undefined {
  return TRAVEL_ZONES.includes(z as TravelZone) ? (z as TravelZone) : undefined;
}

/** businesses.travel_zones, in kobo. */
export function zonesToRow(z: TravelZones) {
  return { state_kobo: z.state === null ? null : Math.round(z.state * 100), far: z.far, abroad: z.abroad };
}

export function zonesFromRow(r: unknown): TravelZones | undefined {
  if (!r || typeof r !== "object") return undefined;
  const o = r as { state_kobo?: number | null; far?: boolean; abroad?: boolean };
  return { state: typeof o.state_kobo === "number" ? o.state_kobo / 100 : null, far: !!o.far, abroad: !!o.abroad };
}

/** Zones from the browser, kept in range; null when they're not zones at all. */
export function cleanZones(z: unknown): TravelZones | null {
  if (!z || typeof z !== "object") return null;
  const o = z as Record<string, unknown>;
  const fee = typeof o.state === "number" && Number.isFinite(o.state) ? Math.max(0, Math.min(10_000_000, Math.round(o.state))) : null;
  return { state: fee, far: o.far === true, abroad: o.abroad === true };
}
