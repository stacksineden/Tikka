// "Before you come" (28 Dec 2026): what a client should do before a service, on their booking pass. The
// owner's note, one per service; ready-made ones are suggestions until the owner uses them, so a client
// never reads something the business didn't agree to. Written so they also read right when the business
// goes to the client. The lateness line is the owner's own booking rule, never asked for twice. Pure.

import { splitTips } from "./aftercare";

export const BEFORE_MAX = 400;

const HAIR_OUT = "Hair washed, dry and combed out, with old braids taken out";
const EXTENSIONS = "Have your extensions with you, unless you're getting them from us";
const BARE_NAILS = "No polish or old gel on your nails. If you need it taken off, tell us first";

/** First match wins within a kind of work; a service with two ("Makeup and gele") gets both. */
const READY: [RegExp, string[]][][] = [
  [
    [/\b(bridal|wedding|bride)\b.*\b(makeup|make-up|glam)\b|\b(makeup|make-up|glam)\b.*\b(bridal|wedding|bride)\b/i, ["Clean, bare face: no makeup or heavy cream", "Eat something before we start", "Have your outfit and jewellery ready", "Wear a loose top or robe that opens in front"]],
    [/\b(makeup|make-up|glam|beat)\b/i, ["Clean, bare face: no makeup or heavy cream", "Wear a loose top that won't touch your face when you change", "Have your outfit or a picture of it, so your colours match"]],
  ],
  [[/\bgele\b/i, ["Have your gele and outfit with you", "Pack your hair low and flat"]]],
  [
    [/\blash(es)?\b.*\brefill\b|\brefill\b.*\blash(es)?\b/i, ["No mascara or eye makeup", "If most of your lashes are gone, tell us first: you may need a new set"]],
    [/\blash(es)?\b/i, ["No mascara, eye makeup or strip lashes", "Take out your contact lenses before we start"]],
  ],
  [
    [/\b(microblading|ombre|powder brows?)\b/i, ["No makeup on your brows", "Don't shave, wax or thread them for a week before", "Tell us first if you're pregnant or taking any medicine"]],
    [/\bbrows?\b/i, ["No makeup on your brows", "Don't shave or tweeze them for a few days before"]],
  ],
  [
    [/\bretwist\b/i, ["No gel or heavy oil on your hair"]],
    [/\b(braids?|knotless|cornrows?|twists?|locs|crochet|ponytail)\b/i, [HAIR_OUT, EXTENSIONS]],
    [/\b(wig|frontal|closure)\b/i, ["Have your wig with you, unless you're getting it from us", "Hair washed, dry and with old braids taken out"]],
    [/\b(relaxer|retouch|texturizer)\b/i, ["Don't scratch or wash your scalp for 2 days before", "Take out old braids"]],
    [/\b(silk press|blowout|blow-dry|wash and|hair colou?r)\b/i, ["Take out old braids and comb your hair out"]],
  ],
  [
    [/\b(acrylic|polygel|biab|gel|nail)\b.*\brefill\b/i, ["If more than 2 nails are broken or lifting, tell us first"]],
    [/\b(manicure|gel|acrylics?|polygel|biab|nails?)\b/i, [BARE_NAILS, "Save a picture of the nails you want"]],
  ],
  [[/\b(pedicure|toe)\b/i, ["Wear open slippers or sandals, so your polish doesn't smudge"]]],
  [[/\b(haircut|kids' cut|beard|shave|fade)\b/i, ["Clean hair, no oil or cream", "Save a picture of the cut you want"]]],
  [[/\b(facial|peel|acne|skin)\b/i, ["No makeup on your face", "Stop scrubs and strong creams 3 days before", "Tell us if your skin reacts to anything"]]],
  [[/\b(wax|waxing|brazilian)\b/i, ["Let the hair grow to about the length of a grain of rice", "No cream or oil on the area that day"]]],
  [[/\b(massage|body scrub)\b/i, ["Don't eat a heavy meal just before", "Tell us if you're pregnant or have any pain or injury"]]],
];

/** Tikka's suggestion for a service, or none (a class or a removal needs no preparing). */
export function readyBefore(service: string): string[] {
  if (/\b(class|training|removal)\b/i.test(service)) return [];
  const lines = READY.flatMap((kind) => kind.find(([re]) => re.test(service))?.[1] ?? []);
  return [...new Set(lines)].slice(0, 5);
}

export interface BeforeRow {
  service: string;
  /** The owner's note; "" is no note for this one; null, not said yet. */
  own: string | null;
  ready: string[];
}

export function beforeRows(services: { name: string }[], own: Record<string, string>): BeforeRow[] {
  const seen = new Set<string>();
  return services.flatMap((s) => {
    const key = beforeKey(s.name);
    if (!key || seen.has(key)) return [];
    seen.add(key);
    return [{ service: s.name.trim(), own: own[key] ?? null, ready: readyBefore(s.name) }];
  });
}

export const beforeKey = (service: string) => service.trim().toLowerCase();

/** What the pass shows: the note's lines, then the owner's own rule about coming late (not when they go to the client). */
export function beforeLines(notes: string | null, rules: string[], home: boolean): { lines: string[]; late: string | null } {
  return { lines: notes ? splitTips(notes) : [], late: home ? null : (rules.find((r) => /\blate\b/i.test(r)) ?? null) };
}
