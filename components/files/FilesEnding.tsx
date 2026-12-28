"use client";

// At the top of Calendar: links about to end that the customer hasn't saved from. The booking itself
// is two weeks back by then, so it isn't where the owner is looking.

import { deliveryState } from "@/lib/client-files";
import type { StoredDelivery } from "@/lib/client-files-data";
import { FilesLine } from "./FilesLine";

export function FilesEnding({ rows, business, now }: { rows: { d: StoredDelivery; name: string; what: string; phone?: string }[]; business: string; now: string }) {
  const at = new Date(now);
  const due = rows.filter(({ d }) => d.sentAt && !d.downloadedAt && deliveryState({ sentAt: d.sentAt, endsAt: d.endsAt, deletedAt: d.deletedAt }, at) === "ending");
  if (!due.length) return null;
  return (
    <section aria-label="Files ending soon">
      {due.map((x) => (
        <FilesLine key={x.d.id} {...x} business={business} now={at} who onOpen={() => {}} />
      ))}
    </section>
  );
}
