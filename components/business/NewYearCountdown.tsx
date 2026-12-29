"use client";

import { useEffect, useRef } from "react";
import { countdownTo, GREETING } from "@/lib/promo";

const UNITS = ["days", "hrs", "min", "sec"] as const;

// "2027 in 2 days, 14 hours…" on business pages until midnight in Nigeria, then the page says Happy New
// Year by itself (Season.tsx). The numbers are written straight into the page, so a tick never redraws
// anything else, and it rests while the page is in the background.
export function NewYearCountdown() {
  const box = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const root = document.documentElement;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const tick = () => {
      clearTimeout(timer);
      const now = Date.now();
      const left = countdownTo(GREETING.newYear, now);
      if (!left) {
        if (root.dataset.greet === "christmas") root.dataset.greet = "newyear";
        return;
      }
      el.querySelectorAll("b").forEach((b, i) => {
        const text = i === 0 ? String(left[0]) : String(left[i]).padStart(2, "0");
        if (b.textContent !== text) b.textContent = text;
      });
      el.dataset.ready = left[0] > 0 ? "days" : "hours";
      if (!document.hidden) timer = setTimeout(tick, 1000 - (now % 1000));
    };
    tick();
    document.addEventListener("visibilitychange", tick);
    return () => {
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", tick);
    };
  }, []);

  return (
    <span ref={box} className="ss-count" role="timer">
      <em>2027 in</em>
      <span className="ss-units">
        {UNITS.map((u) => (
          <span key={u}>
            <b />
            <small>{u}</small>
          </span>
        ))}
      </span>
    </span>
  );
}
