// The deposit screens' lists (19 Dec 2026): a deposit is a rule for many services, so the screens
// name them and show what each pays now (components/start/PayNowList.tsx).

/** How many services show before "and N more". */
export const FIRST = 3;

/** A service's price for the deposit example: its dearest choice when it has choices. */
export function topPrice(s: { price: number | null; options?: { price: number }[] }): number {
  return s.options?.length ? Math.max(...s.options.map((o) => o.price)) : (s.price ?? 0);
}

/** Names for a heading: "Soft glam, Gele and 2 more". */
export function namesLine(names: string[]): string {
  if (names.length <= FIRST) return names.length > 1 ? `${names.slice(0, -1).join(", ")} and ${names.at(-1)}` : (names[0] ?? "");
  return `${names.slice(0, FIRST).join(", ")} and ${names.length - FIRST} more`;
}

