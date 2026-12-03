"use client";

import { useEffect, useRef, useState } from "react";

/**
 * The service groups as tabs ("All", "Hair", "Nails"…) over panels the server already drew
 * ([data-group] inside). "All" shows every group under its heading, so nothing moves when the
 * script loads, and without it the whole list shows. Only one group: no tabs.
 */
export function ServiceTabs({ groups, counts, cls, children }: { groups: string[]; counts: number[]; cls: string; children: React.ReactNode }) {
  const [group, setGroup] = useState<string | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const total = counts.reduce((a, n) => a + n, 0);

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    el.toggleAttribute("data-filtered", !!group);
    el.querySelectorAll<HTMLElement>("[data-group]").forEach((p) => {
      p.hidden = !!group && p.dataset.group !== group;
    });
  }, [group]);

  return (
    <div ref={box} className="st-tabbox">
      {groups.length > 1 && (
        <div role="tablist" aria-label="Service groups" className={`st-tabs ${cls}-tabs`}>
          {[null, ...groups].map((g, i) => (
            <button key={g ?? "all"} type="button" role="tab" aria-selected={group === g} onClick={() => setGroup(g)}>
              <span>{g ?? "All"}</span>
              <small>{g ? counts[i - 1] : total}</small>
            </button>
          ))}
        </div>
      )}
      {children}
    </div>
  );
}
