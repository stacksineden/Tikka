// Tikka Stores (stores.usetikka.com, decided 21 Dec 2026): done-for-you online stores for people who
// sell products (fashion, wigs, beauty products, aso-ebi). It replaced Tikka Studio for visitors: /studio
// sends people there (next.config.ts), while Studio's enquiries and admin stay in the database.
// Every link from Tikka carries ?ref= so Stores' own analytics can count what Tikka sends.

export const STORES_URL = "https://stores.usetikka.com";

/** A link to Tikka Stores, tagged with where on Tikka it came from ("tikka-setup", "tikka-home"…). */
export function storesLink(ref: string, path = "/"): string {
  return `${STORES_URL}${path}?ref=${encodeURIComponent(ref)}`;
}
