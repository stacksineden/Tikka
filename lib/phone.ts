// WhatsApp numbers, as Tikka stores them ("+2348031234567"). Most customers are in Nigeria and type
// 0803…; some live abroad and come in when they visit, so a number from any other country works too,
// typed with its + and country code ("+44 7700 900123"). Drop claims typed on the page stay
// Nigerian (claim_on_page()). No imports: the pay, receipt and booking screens all read this.

/** Nigerian mobile numbers to E.164: 0803 000 0000, 803…, +234 803… → +2348030000000. */
export function normalizeNgPhone(input: string): string | null {
  if (foreignPhone(input)) return null;
  let d = input.replace(/\D/g, "").replace(/^00/, "");
  if (d.startsWith("234")) d = d.slice(3);
  if (d.startsWith("0")) d = d.slice(1);
  return /^[789][01]\d{8}$/.test(d) ? "+234" + d : null;
}

/** "+44 7700 900123", "0044 7700…" or "+44 (0)7700…" → "+447700900123"; null without a country code, or for a Nigerian one. */
export function foreignPhone(input: string): string | null {
  const t = input.trim().replace(/\(0\)/g, "").replace(/[\s().-]/g, "").replace(/^00/, "+");
  return /^\+[1-9]\d{7,14}$/.test(t) && !t.startsWith("+234") ? t : null;
}

/** A number someone typed: a Nigerian mobile, or another country's with its +. */
export const typedPhone = (input: string): string | null => normalizeNgPhone(input) ?? foreignPhone(input);

/** Who a customer is: their number, however it was written; null when it isn't one. */
export function phoneKey(phone: string | undefined): string | null {
  const abroad = foreignPhone(phone ?? "");
  if (abroad) return abroad;
  let d = (phone ?? "").replace(/\D/g, "").replace(/^00/, "");
  if (d.startsWith("234")) d = d.slice(3);
  if (d.startsWith("0")) d = d.slice(1);
  return d.length === 10 ? `+234${d}` : null;
}

/** Under a number box, while what's typed isn't a number yet. */
export const PHONE_HINT = "Type a number like 0803 123 4567. From another country? Start with + and the country code, like +44.";
