import "./loyalty-card.css";
import { deepen } from "@/lib/color";
import { cardLine, halfAt, rewardShort, type LoyaltyReward, type LoyaltyState } from "@/lib/loyalty";

// The loyalty card itself (design/prototypes/loyalty.html), drawn the same on the customer's card
// page and the owner's preview. Server-rendered, no JavaScript. The business's own colours.

export interface CardLook {
  name: string;
  brandColor: string;
  onBrandColor: string;
  logoUrl?: string;
}

export interface CardProgram {
  size: number;
  half: LoyaltyReward | null;
  full: LoyaltyReward;
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

export function LoyaltyCard({
  look,
  program,
  holder,
  state,
  since,
}: {
  look: CardLook;
  program: CardProgram;
  holder: string;
  state: Pick<LoyaltyState, "card" | "onCard" | "total" | "friends" | "halfUsed" | "ready">;
  since?: string;
}) {
  const n = program.size;
  const half = program.half ? halfAt(n) : null;
  const initial = look.name.trim().charAt(0).toUpperCase() || "T";
  const icon = (r: LoyaltyReward) => (r.kind === "service" ? "🎁" : "✦");
  const fullState = { ...state, size: n, halfAt: half, invited: [], visits: [] } as LoyaltyState;
  const line = cardLine(fullState, program);
  const readyNow = state.ready.filter((r) => r.slot !== "friend" && r.slot !== "welcome");
  const style = { "--lyc": look.brandColor, "--lyc-deep": /^#f/i.test(look.onBrandColor) ? deepen(look.brandColor, 12) : look.brandColor, "--lyc-on": look.onBrandColor } as React.CSSProperties;
  const sinceText = since ? (() => { const d = new Date(since); return `since ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`; })() : "";
  return (
    <div className="lyc" style={style}>
      <div className="lyc-pattern" aria-hidden="true">{initial.repeat(140)}</div>
      <div className="lyc-shine" aria-hidden="true" />
      <div className="lyc-top">
        <span className="lyc-logo">
          {look.logoUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={look.logoUrl} alt="" />
          ) : (
            initial
          )}
        </span>
        <div className="min-w-0">
          <div className="lyc-name">{look.name}</div>
          <div className="lyc-sub">Loyalty card</div>
        </div>
      </div>
      <div className="lyc-holder">
        <b>{holder}</b>
        <span className="lyc-badge">
          Regular · {state.total} {state.total === 1 ? "visit" : "visits"}
          {state.friends ? ` · ${state.friends} ${state.friends === 1 ? "friend" : "friends"}` : ""}
        </span>
      </div>
      <div className="lyc-track" style={{ "--n": n, "--p": Math.max(0, (state.onCard - 1) / (n - 1)) } as React.CSSProperties} role="img" aria-label={`${state.onCard} ${state.onCard === 1 ? "stamp" : "stamps"} out of ${n}`}>
        <span className="lyc-fill" aria-hidden="true" />
        {Array.from({ length: n }, (_, i) => {
          const v = i + 1;
          const reward = v === n ? program.full : v === half ? program.half : null;
          const got = v <= state.onCard;
          const next = v === state.onCard + 1;
          const used = v === half && state.halfUsed;
          return (
            <span key={v} className={`lyc-node${got ? " got" : ""}${reward ? " reward" : ""}${next ? " next" : ""}`}>
              <span className="lyc-dot">{reward ? icon(reward) : got ? "✓" : v}</span>
              <span className={`lyc-lbl${used ? " used" : ""}`}>{reward ? shortLabel(reward) : ""}</span>
            </span>
          );
        })}
      </div>
      <div className="lyc-msg">
        {readyNow.length ? `Ready for you: ${readyNow.map((r) => r.label.toLowerCase()).join(" and ")}` : line}
        <small>{readyNow.length ? "Tell them at the counter. They'll see it." : "Every paid visit counts · stamps last 12 months"}</small>
      </div>
      <div className="lyc-foot">
        <span>{cardCount(state.card)}</span>
        <span>{sinceText}</span>
      </div>
    </div>
  );
}

/** The card's count, only once they've filled one: "2nd card · 1 full". Nothing on a first card. */
function cardCount(card: number): string {
  if (card <= 1) return "";
  const full = card - 1;
  const n = card % 100;
  const th = n >= 11 && n <= 13 ? "th" : ["th", "st", "nd", "rd"][card % 10] ?? "th";
  return `${card}${th} card · ${full} full`;
}

/** Under the circle: "Pedicure", "₦2,000 off". */
function shortLabel(r: LoyaltyReward): string {
  return rewardShort(r);
}
