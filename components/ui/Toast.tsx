"use client";

import { CircleAlert, CircleCheck, Loader2, WifiOff } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useSyncExternalStore } from "react";
import { useUploading } from "@/lib/file-upload";
import { onToast, readToast, toast } from "@/lib/toast";

const LOOK = { working: "bg-brand text-on-brand", done: "bg-success text-on-success", fail: "bg-danger text-on-danger" };
const PILL = "pointer-events-none fixed inset-x-0 top-[calc(12px+env(safe-area-inset-top))] bottom-auto z-50 m-0 mx-auto w-fit max-w-[min(calc(100vw-24px),460px)] items-center gap-2.5 rounded-pill border-0 px-5 py-3 font-semibold shadow-raised";

/**
 * What's happening, at the top of the screen (lib/toast.ts). A popover, so it also shows over an open
 * sheet or a photo at full size; phones too old for popovers still get it on the page itself.
 */
export function Toasts() {
  const t = useSyncExternalStore(onToast, readToast, () => null);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!t || !el?.showPopover) return;
    // Shown again each time, so it's above anything opened since.
    if (el.matches(":popover-open")) el.hidePopover();
    el.showPopover();
  }, [t]);
  return (
    <>
      <Uploading quiet={!!t} />
      {t && (
        <div key={t.id} ref={ref} popover="manual" role={t.kind === "fail" ? "alert" : "status"} className={`toast ${PILL} flex ${LOOK[t.kind]}`}>
          {t.kind === "working" ? <Loader2 size={20} className="shrink-0 animate-spin" aria-hidden="true" /> : t.kind === "done" ? <CircleCheck size={20} className="shrink-0" aria-hidden="true" /> : <CircleAlert size={20} className="shrink-0" aria-hidden="true" />}
          <span className="min-w-0 [overflow-wrap:anywhere]">{t.text}</span>
        </div>
      )}
    </>
  );
}

/** Uploads carry on when their sheet is closed: this stays until they're all up. An open sheet covers it
 *  and shows its own progress. */
function Uploading({ quiet }: { quiet: boolean }) {
  const router = useRouter();
  const up = useUploading();
  const was = useRef(false);
  const busy = up.left > 0;
  useEffect(() => {
    if (was.current && !busy && !document.querySelector("dialog[open]")) {
      if (up.failed) toast.fail("Some files didn't upload. Open the client and tap Add more to try again.");
      else toast.done("All uploaded. They're in your gallery.");
      router.refresh();
    }
    was.current = busy;
  }, [busy, up.failed, router]);
  if (!busy || quiet) return null;
  return (
    <div role="status" className={`${PILL} flex ${LOOK.working}`}>
      {up.offline ? <WifiOff size={20} className="shrink-0" aria-hidden="true" /> : <Loader2 size={20} className="shrink-0 animate-spin" aria-hidden="true" />}
      <span className="tabular-nums">{up.offline ? "Waiting for your network" : `Uploading, ${up.percent}%. Keep Tikka open`}</span>
    </div>
  );
}
