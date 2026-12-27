import "./own-words.css";
import type { ReactNode } from "react";
import { ownWords } from "@/lib/own-words";

/**
 * The owner's own section, in every page style (27 Dec 2026): rules typed as a list become numbered
 * points between fine lines, anything else reads as a statement. Colours and fonts come from the style
 * (own-words.css); `reveal` is that style's own way of coming in on scroll.
 */
export function OwnWords({ head, body, reveal }: { head: ReactNode; body: string; reveal: Record<string, string> }) {
  const w = ownWords(body);
  const list = w.points.length > 0;
  return (
    <div className="ow">
      <div className="ow-head">{head}</div>
      <div {...reveal}>
        {w.intro && <p className={list ? "ow-p" : w.intro.length > 260 ? "ow-lede ow-long" : "ow-lede"}>{w.intro}</p>}
        {list && (
          <ol className="ow-list">
            {w.points.map((p, i) => (
              <li key={i}>
                <span className="ow-n" aria-hidden="true">
                  {i + 1}
                </span>
                <div>
                  {p.lead && <b>{p.lead}</b>}
                  <p className={p.lead ? "ow-p" : ""}>{p.text}</p>
                </div>
              </li>
            ))}
          </ol>
        )}
        {w.rest.map((t, i) => (
          <p key={i} className="ow-p">
            {t}
          </p>
        ))}
      </div>
    </div>
  );
}
