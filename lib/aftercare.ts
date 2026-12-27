// Aftercare and rebook (Tikka Plus phase 2 step 2, 22 Dec 2026, docs/PLUS_PHASES.md): the morning
// after a visit, the owner sends that service's aftercare tips with when to come back and the
// booking link, from their own WhatsApp (Follow up's "aftercare" row, so it's in Things to do too).
// Tips are ready-made by what the service sounds like, and the owner can write their own per service
// (service_aftercare). Pure. Business-first words: no "Tikka".

/** Ready-made tips by service words, first match wins. None for services where tips don't fit (gele, photos). */
const READY: [RegExp, string[]][] = [
  [
    /\b(bridal|wedding|bride|owambe|traditional)\b.*\b(makeup|make-up|glam|beat)|\b(makeup|make-up|glam|beat)\b.*\b(bridal|wedding|bride|owambe|traditional)\b/i,
    ["Take it off gently with a cleansing balm or micellar water, never just wipes", "Wash your face after and use a light moisturiser", "Give your skin a rest day before your next full glam"],
  ],
  [
    /\b(lash|lashes)\b/i,
    ["Keep them dry for the first 24 hours: no steam, sauna or sweaty workouts", "Don't rub or pull them, and no oil-based cleansers near your eyes", "Brush them gently every morning with a clean spoolie", "Sleep on your back if you can"],
  ],
  [/\b(brow|brows|lamination|microblading|tint)\b/i, ["Keep them dry for 24 hours", "No makeup, scrubs or creams on your brows for 2 days", "Brush them into shape each morning"]],
  [
    /\b(braid|braids|knotless|cornrow|cornrows|twist|twists|faux|locs?|crochet)\b/i,
    ["Sleep with a satin scarf or bonnet", "Oil your scalp lightly every 2 to 3 days", "Don't pull on them in the first week, so your edges stay safe", "Keep them in no longer than 6 to 8 weeks"],
  ],
  [/\b(wig|install|frontal|closure|unit)\b/i, ["Sleep with a satin scarf to keep the lace flat", "Don't scratch under the lace: tap gently instead", "Keep water and oil away from the lace for 2 days"]],
  [/\b(silk press|relaxer|retouch|blowout|blow-dry|press)\b/i, ["Wrap it at night with a satin scarf", "Keep it away from water and steam", "Use a light oil on the ends, not heavy creams"]],
  [/\b(nail|nails|manicure|gel|acrylic|polygel|biab|french tip)\b/i, ["Use your fingertips, not your nails, to open cans or scratch", "Wear gloves for washing up and cleaning", "Put cuticle oil on every evening"]],
  [/\b(pedicure|feet|foot)\b/i, ["Moisturise your feet every night", "Wear open shoes for the rest of today if you can", "No hot baths for 24 hours"]],
  [/\b(barb|haircut|lineup|line-up|shave|fade|beard|cut)\b/i, ["No tight caps for a day or two", "A little oil on your scalp keeps it fresh", "Use a soft brush every morning to keep the shape"]],
  [/\b(facial|peel|skin|acne|glow)\b/i, ["No makeup for 24 hours if you can", "Use sunscreen every day this week, even indoors", "No scrubs or harsh products for 3 days", "Drink plenty of water"]],
  [/\b(wax|waxing|brazilian|threading)\b/i, ["No hot baths, sauna or gym for 24 hours", "Wear loose clothes today", "Scrub gently from day 3 to stop ingrown hairs"]],
  [/\b(massage|spa|body)\b/i, ["Drink lots of water today", "Take it easy for the rest of the day", "A warm shower helps any tight spots"]],
  [/\b(makeup|make-up|glam|beat)\b/i, ["Take it off gently with a cleansing balm or micellar water before bed", "Wash your face after and moisturise", "Never sleep in your makeup"]],
];

/** The ready-made tips for a service, or none. */
export function readyTips(service: string): string[] {
  const s = service.trim();
  for (const [re, tips] of READY) if (re.test(s)) return tips;
  return [];
}

/** The owner's own tips win; written as lines, each a tip. */
export function tipsFor(service: string, own: Record<string, string>): string[] {
  const mine = own[service.trim().toLowerCase()];
  if (mine !== undefined) return splitTips(mine);
  return readyTips(service);
}

/** Lines into tips: one per line, bullets and numbers taken off. */
export function splitTips(text: string): string[] {
  return text
    .split(/\n+/)
    .map((l) => l.replace(/^\s*(?:[-•*·]|\d+[.)])\s*/, "").trim())
    .filter(Boolean)
    .slice(0, 6);
}

/** The owner's own tips are kept up to this long (the database agrees). */
export const AFTERCARE_MAX = 500;

const first = (name: string) => name.trim().split(/\s+/)[0] || "there";
const lower = (s: string) => (/^[A-Z][a-z]/.test(s.trim()) ? s.trim().charAt(0).toLowerCase() + s.trim().slice(1) : s.trim());

/**
 * "Hi Ada! It's Glow Studio. Thank you for coming in yesterday 😊 A few tips for your knotless braids:
 * • … You'll be due for the next one around Sat 6 Feb. Shall I book you in for then? Or pick a time here: …"
 * `due`: when they're due back (null for once-off services like bridal: no rebook line).
 */
export function aftercareMessage(v: { name: string; business: string; service: string; tips: string[]; when: "yesterday" | "the other day"; due: string | null; link: string }): string {
  const tips = v.tips.map((t) => `• ${t}`).join("\n");
  const again = v.due ? `\n\nYou'll be due for the next one around ${v.due}. Shall I book you in for then? Or pick a time here: ${v.link}` : `\n\nHope you loved it! Any questions, just reply here.`;
  return `Hi ${first(v.name)}! It's ${v.business}. Thank you for coming in ${v.when} 😊 A few tips for your ${lower(v.service)}:\n${tips}${again}`;
}
