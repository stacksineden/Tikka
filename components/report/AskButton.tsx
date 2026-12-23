"use client";

import { Sparkles } from "lucide-react";
import { openSpark } from "@/components/spark/SparkPanel";

/** Opens the assistant with the report's suggestion. */
export function AskButton({ ask, label }: { ask: string; label: string }) {
  return (
    <button type="button" onClick={() => openSpark(ask)} className="btn min-h-12 rounded-pill">
      <Sparkles size={18} aria-hidden="true" /> {label}
    </button>
  );
}
