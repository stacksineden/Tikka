// Offers in words a customer reads as theirs. Pure, no imports: Follow up, birthdays and Spark share it.

/** Lowercase the first letter unless it's a name-like word or a ₦ amount: "Free lashes" → "free lashes". */
export function lower(s: string): string {
  const t = s.trim();
  return /^[A-Z][a-z]/.test(t) ? t.charAt(0).toLowerCase() + t.slice(1) : t;
}

/**
 * "₦5,000 off any makeup", "a free photoshoot with your makeup", "free alterations". Never "your
 * reward" or "your Tikka".
 */
export function offerWords(s: string): string {
  const t = lower(s);
  if (!/^free\s/i.test(t)) return t;
  // "free photoshoot with your makeup" → "a free …"; "free alterations", "free lashes" stay plural.
  const noun = t.split(/\s+(?:with|on|for|when|after|at)\s+/i)[0].trim().split(/\s+/).pop() ?? "";
  return /[^s]s$/i.test(noun) ? t : `a ${t}`;
}
