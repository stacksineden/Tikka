"use client";

import { useState } from "react";
import { partnerLink, partnerShareText } from "@/lib/partners";

/** The partner's link with Copy and Share on WhatsApp (from their own phone), and their code. */
export function PartnerShare({ code }: { code: string }) {
  const [copied, setCopied] = useState(false);
  const url = partnerLink(code);
  return (
    <div className="grid gap-3">
      <div className="flex items-center gap-2 rounded-pill border border-line bg-surface py-1.5 pr-1.5 pl-4">
        <span className="text-code min-w-0 flex-1 truncate">{url.replace(/^https?:\/\//, "")}</span>
        <button
          type="button"
          className="btn min-h-10 rounded-pill"
          onClick={() =>
            navigator.clipboard
              ?.writeText(url)
              .then(() => setCopied(true))
              .catch(() => undefined)
          }
        >
          {copied ? "Copied" : "Copy"}
        </button>
      </div>
      <a href={`https://wa.me/?text=${encodeURIComponent(partnerShareText(code))}`} target="_blank" rel="noopener noreferrer" className="btn btn-secondary min-h-12 justify-self-start rounded-pill">
        Share on WhatsApp
      </a>
    </div>
  );
}
