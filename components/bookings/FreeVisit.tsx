"use client";

import { Chip } from "@/components/today/Sheet";

/**
 * "Is the whole visit free with it?" (26 Dec 2026): a free reward can be the whole visit (a free Christmas
 * glam) or something small with a paid one (free lashes), and only the owner knows which. Asked when they
 * book someone in with a reward that isn't money off; nothing is picked for them.
 */
export function FreeVisitQuestion({ reward, free, onChange }: { reward: string; free: boolean | null; onChange: (free: boolean) => void }) {
  return (
    <div className="grid gap-2">
      <span className="text-label">Is the whole visit free with it?</span>
      <div className="flex flex-wrap gap-2" role="group" aria-label={`Is the whole visit free with ${reward}`}>
        <Chip on={free === true} onClick={() => onChange(true)}>
          Yes, nothing to pay
        </Chip>
        <Chip on={free === false} onClick={() => onChange(false)}>
          No, they&apos;ll still pay
        </Chip>
      </div>
      {free === true && <p className="text-caption text-ink-muted">Their booking pass says there&apos;s nothing to pay. If they add something extra on the day, put it on their bill.</p>}
    </div>
  );
}
