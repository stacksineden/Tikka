"use client";

import { Play } from "lucide-react";
import { useRef, useState } from "react";

// One makeup artist's drop, as a 45-second video with sound, in the Drops section of For businesses.
// Nothing downloads until it's played (preload="none", the cover is a 46 KB still), so the landing
// page stays light on mobile data; tapping plays it with sound, then the phone's own controls take over.
export function DropVideo() {
  const ref = useRef<HTMLVideoElement>(null);
  const [started, setStarted] = useState(false);
  return (
    <figure className="mx-auto w-full max-w-[280px]">
      <div className="relative aspect-[9/16] overflow-hidden rounded-card bg-night-raised shadow-card ring-1 ring-on-night-muted/30">
        <video
          ref={ref}
          className="size-full object-cover"
          src="/landing/maril-kay-drop.mp4"
          poster="/landing/maril-kay-drop.jpg"
          preload="none"
          playsInline
          controls={started}
          onPlay={() => setStarted(true)}
          aria-label="One makeup artist's drop: her clients in the chair, the results from her dashboard, and her booking page"
        />
        {!started && (
          <button
            type="button"
            onClick={() => {
              setStarted(true);
              void ref.current?.play();
            }}
            className="absolute inset-0 flex items-center justify-center bg-night/20"
          >
            <span className="flex size-16 items-center justify-center rounded-full bg-gold text-night shadow-card">
              <Play size={28} className="ml-1" fill="currentColor" aria-hidden="true" />
            </span>
            <span className="sr-only">Play the video with sound</span>
          </button>
        )}
      </div>
      <figcaption className="text-caption mt-3 text-center text-on-night-muted">Her drop, in 45 seconds. Sound on.</figcaption>
    </figure>
  );
}
