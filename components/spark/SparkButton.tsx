"use client";

// The ways into Spark (the PREVIEW): the phone's top bar, the desktop sidebar and Things to do.
import { Sparkles } from "lucide-react";
import { openSpark } from "./SparkPanel";

export function SparkButton({
  kind,
  ask,
}: {
  kind: "header" | "side" | "inline";
  ask?: string;
}) {
  if (kind === "header") {
    return (
      <button
        type="button"
        onClick={() => openSpark(ask)}
        className="text-label inline-flex min-h-10 shrink-0 items-center gap-1.5 rounded-pill bg-brand-soft px-3.5 text-brand"
        aria-label="Ask Spark, your assistant"
      >
        <Sparkles size={17} aria-hidden="true" /> Spark
      </button>
    );
  }
  if (kind === "side") {
    return (
      <button
        type="button"
        onClick={() => openSpark(ask)}
        className="text-label flex h-11 w-full items-center gap-3 rounded-md bg-brand-soft px-3 text-brand"
      >
        <Sparkles size={20} aria-hidden="true" /> Ask Spark
      </button>
    );
  }
  return (
    <button
      type="button"
      onClick={() => openSpark(ask)}
      className="text-label inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-pill bg-brand px-4 text-on-brand"
    >
      <Sparkles size={17} aria-hidden="true" /> Ask Spark
    </button>
  );
}
