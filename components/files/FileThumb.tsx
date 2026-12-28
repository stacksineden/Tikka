"use client";

import { ImageIcon, Play } from "lucide-react";
import { useState } from "react";
import type { FileKind } from "@/lib/client-files";

/** One photo or video as a square, from its small picture. Without one it shows the file's name. */
export function FileThumb({ file, className = "" }: { file: { name: string; kind: FileKind; thumb?: string }; className?: string }) {
  const [broken, setBroken] = useState<string>();
  const [loaded, setLoaded] = useState<string>();
  const show = file.thumb && broken !== file.thumb;
  return (
    <span className={`relative block aspect-square overflow-hidden bg-surface-sunken ${className}`}>
      {show && loaded !== file.thumb && <span className="absolute inset-0 bg-line motion-safe:animate-pulse" aria-hidden="true" />}
      {show ? (
        // eslint-disable-next-line @next/next/no-img-element -- private files, straight from storage or the phone
        <img src={file.thumb} alt="" loading="lazy" decoding="async" className="relative size-full object-cover" onLoad={() => setLoaded(file.thumb)} onError={() => setBroken(file.thumb)} />
      ) : (
        <span className="grid size-full place-content-center justify-items-center gap-1 p-2 text-ink-muted">
          <ImageIcon size={20} aria-hidden="true" />
          <span className="text-caption max-w-full truncate">{file.name}</span>
        </span>
      )}
      {file.kind === "video" && (
        <span className="absolute bottom-1.5 left-1.5 grid size-7 place-items-center rounded-pill bg-night text-on-night">
          <Play size={14} fill="currentColor" aria-hidden="true" />
        </span>
      )}
    </span>
  );
}
