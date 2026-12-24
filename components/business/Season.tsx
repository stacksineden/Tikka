import type { PageStyle } from "@/lib/types";
import "./season.css";

// The season at the top of every business page (24 Dec 2026): a large, real-looking decoration hanging
// from the edge of the screen and the greeting beside it, different for each page style: Editorial a red
// and gold branch, Luxe a wreath around the Book button, Soft studio three baubles on ribbon, Gallery a
// frosted branch with glass baubles, Minimal portfolio a paper star, Film a snowy branch with a brass
// star. The business's photo is never edited and nothing plays. The founder generated the pictures from
// prompts (originals in design/season, the cut-outs in public/season). It goes by itself after 7 January
// (lib/promo.ts, data-greet), and a picture is only downloaded while the season is on.
export function SeasonScene({ look }: { look: PageStyle }) {
  return (
    <div className={`ss ss-${look}`}>
      <i aria-hidden="true" />
      <p>
        <span className="ss-xmas">Merry Christmas</span>
        <span className="ss-ny">Happy New Year</span>
      </p>
    </div>
  );
}
