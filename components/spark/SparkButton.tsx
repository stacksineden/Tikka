"use client";

// The ways into the assistant (Spark, or the name the owner gave it, lib/assistant-name.ts): the
// phone's top bar, the desktop sidebar and Things to do.
import { Sparkles } from "lucide-react";
import { DEFAULT_ASSISTANT } from "@/lib/assistant-name";
import { openSpark } from "./SparkPanel";

export function SparkButton({
  kind,
  ask,
  name = DEFAULT_ASSISTANT,
}: {
  kind: "header" | "side" | "inline";
  ask?: string;
  name?: string;
}) {
  if (kind === "header") {
    return (
      <button
        type="button"
        onClick={() => openSpark(ask)}
        className="text-label inline-flex min-h-10 max-w-[40%] shrink-0 items-center gap-1.5 rounded-pill bg-brand-soft px-3.5 text-brand"
        aria-label={`Ask ${name}, your assistant`}
      >
        <Sparkles size={17} className="shrink-0" aria-hidden="true" /> <span className="truncate">{name}</span>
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
        <Sparkles size={20} className="shrink-0" aria-hidden="true" /> <span className="truncate">Ask {name}</span>
      </button>
    );
  }
  return (
    <button
      type="button"
      onClick={() => openSpark(ask)}
      className="text-label inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-pill bg-brand px-4 text-on-brand"
    >
      <Sparkles size={17} aria-hidden="true" /> Ask {name}
    </button>
  );
}
