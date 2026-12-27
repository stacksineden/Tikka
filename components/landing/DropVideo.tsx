"use client";

import { Play } from "lucide-react";
import { useEffect, useRef, useState } from "react";

// One makeup artist's drop, as a 45-second video with sound, in the Drops section of For businesses.
// Nothing downloads until it's played (preload="none", the cover is a 46 KB still), so the landing
// page stays light on mobile data; tapping plays it with sound, then the phone's own controls take over.
// The hero's "Watch a real drop" link (WatchDropLink) scrolls here and starts it.

const PLAY_EVENT = "tikka:play-drop-video";

export function DropVideo() {
  const ref = useRef<HTMLVideoElement>(null);
  const [started, setStarted] = useState(false);
  const play = () => {
    setStarted(true);
    void ref.current?.play().catch(() => {});
  };
  useEffect(() => {
    const onPlay = () => {
      setStarted(true);
      void ref.current?.play().catch(() => {});
    };
    window.addEventListener(PLAY_EVENT, onPlay);
    return () => window.removeEventListener(PLAY_EVENT, onPlay);
  }, []);
  return (
    <figure id="drop-video" className="mx-auto w-full max-w-[280px] scroll-mt-6">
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
          aria-label="One makeup artist's offer: her clients in the chair, the results from her dashboard, and her booking page"
        />
        {!started && (
          <button type="button" onClick={play} className="absolute inset-0 flex items-center justify-center bg-night/20">
            <span className="flex size-16 items-center justify-center rounded-full bg-gold text-night shadow-card">
              <Play size={28} className="ml-1" fill="currentColor" aria-hidden="true" />
            </span>
            <span className="sr-only">Play the video with sound</span>
          </button>
        )}
      </div>
      <figcaption className="text-caption mt-3 text-center text-on-night-muted">Her offer, in 45 seconds. Sound on.</figcaption>
    </figure>
  );
}

/** Under the hero buttons: jumps to the drop video and plays it (the tap lets it play with sound). */
export function WatchDropLink() {
  return (
    <a
      href="#drop-video"
      onClick={() => window.dispatchEvent(new Event(PLAY_EVENT))}
      className="text-label mt-4 inline-flex min-h-11 items-center gap-2.5 text-on-night hover:underline"
    >
      <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-gold text-night">
        <Play size={14} className="ml-0.5" fill="currentColor" aria-hidden="true" />
      </span>
      <span>
        Watch a real offer<span className="hidden sm:inline">: one makeup artist, 10 new clients</span> <span className="text-on-night-muted">(45s)</span>
      </span>
    </a>
  );
}
