// The assistant's name (20261231700000_assistant_name.sql): every business can call Spark its own
// name ("Ada"); without one it's Spark. Pure: the same rules as set_assistant_name().

export const DEFAULT_ASSISTANT = "Spark";

/** The name the owner meets their assistant by. */
export function assistantName(b: { assistantName?: string } | null | undefined): string {
  return b?.assistantName?.trim() || DEFAULT_ASSISTANT;
}

export const NAME_MAX = 24;
const LINK = /(https?:|www\.|\.(com|ng|net|org|io|co|me|app|link)\b|@)/i;

/**
 * A name to save: tidied, "" for back to Spark, or null when it can't be one. Any name the owner
 * wants (decided 22 Dec 2026), up to 24 characters; only a link or a phone number is refused,
 * because the name will face customers too. Same as private.assistant_name_ok().
 */
export function cleanAssistantName(raw: string): string | null {
  const n = String(raw ?? "")
    .trim()
    .replace(/\s+/g, " ");
  if (!n || n.toLowerCase() === "spark") return "";
  if ([...n].length > NAME_MAX || LINK.test(n) || (n.match(/[0-9]/g)?.length ?? 0) >= 7) return null;
  return n;
}

/** Ideas shown under the box when naming it: suggestions only, any name works. */
export const NAME_IDEAS = ["Ada", "Ayo", "Zara", "Nneka", "Tobi"];
