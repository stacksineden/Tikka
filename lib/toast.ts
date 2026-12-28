// One message at the top of the screen for whatever was just tapped: a spinner while it works, then what
// happened. Shown by components/ui/Toast.tsx. It lives outside React, so it survives moving to another page.

export interface Toast {
  id: number;
  kind: "working" | "done" | "fail";
  text: string;
}
/** Long enough to read; a problem stays longer. Working stays until something replaces it. */
export const TOAST_MS = { done: 4000, fail: 7000 };

let now: Toast | null = null;
let next = 0;
let timer: ReturnType<typeof setTimeout> | undefined;
const listeners = new Set<() => void>();

function show(kind: Toast["kind"], text: string) {
  clearTimeout(timer);
  // The same work moving on ("Saving 2 of 5…") keeps its place instead of popping in again.
  now = { id: kind === "working" && now?.kind === "working" ? now.id : ++next, kind, text };
  if (kind !== "working") timer = setTimeout(() => toast.clear(), TOAST_MS[kind]);
  listeners.forEach((l) => l());
}
export const toast = {
  working: (text: string) => show("working", text),
  done: (text: string) => show("done", text),
  fail: (text: string) => show("fail", text),
  clear() {
    clearTimeout(timer);
    if (!now) return;
    now = null;
    listeners.forEach((l) => l());
  },
};
export const readToast = () => now;
export const onToast = (l: () => void) => (listeners.add(l), () => void listeners.delete(l));
