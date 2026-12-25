// Privacy requests (/admin): the number someone asks about, as Tikka stores it.

import { typedPhone } from "./phone";

/** "0803 123 4567", "234803…" or "+234803…" → "+2348031234567"; other countries need their "+". */
export function requestPhone(input: string): string | null {
  return typedPhone(input);
}
