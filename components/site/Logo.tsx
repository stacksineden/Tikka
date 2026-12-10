import Image from "next/image";
import { SantaHat } from "./SantaHat";

/** The Tikka lockup for theme-following grounds: ink on light, reversed on dark.
 *  Both are rendered; CSS in globals.css shows the one that matches the theme.
 *  On the night stage (always dark), use tikka-lockup-reversed.svg directly.
 *  `festive` (default) adds the seasonal Santa hat; pass false on a business's own page. */
export function Logo({ height = 28, priority = false, festive = true }: { height?: number; priority?: boolean; festive?: boolean }) {
  const width = Math.round((height * 218) / 64);
  return (
    <span className="relative inline-flex shrink-0">
      <Image className="logo-on-light" src="/brand/tikka-lockup.svg" alt="Tikka" width={width} height={height} priority={priority} />
      <Image className="logo-on-dark" src="/brand/tikka-lockup-reversed.svg" alt="Tikka" width={width} height={height} priority={priority} />
      {festive && <SantaHat height={height} />}
    </span>
  );
}
