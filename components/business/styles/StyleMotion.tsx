"use client";

import { useEffect } from "react";

/**
 * The motion for the newer page styles, in one small effect: scroll reveals ([data-reveal] gets
 * .is-in), the bar's "scrolled" state (data-scrolled on the root), and parallax for [data-par]
 * photos (translate and scale only, inside a clipping box). Nothing is hidden before it runs, and
 * reduced motion keeps everything still.
 */
export function StyleMotion({ rootId = "biz" }: { rootId?: string }) {
  useEffect(() => {
    const root = document.getElementById(rootId);
    if (!root) return;
    const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const cleanups: (() => void)[] = [];

    if ("IntersectionObserver" in window && !reduce) {
      const io = new IntersectionObserver(
        (entries) => {
          for (const e of entries) {
            if (!e.isIntersecting) continue;
            e.target.classList.add("is-in");
            io.unobserve(e.target);
          }
        },
        { rootMargin: "0px 0px -8% 0px" },
      );
      root.querySelectorAll("[data-reveal]").forEach((el) => io.observe(el));
      root.classList.add("st-on");
      cleanups.push(() => io.disconnect());
    }

    const par = reduce ? [] : Array.from(root.querySelectorAll<HTMLElement>("[data-par]"));
    const bar = root.querySelector<HTMLElement>("[data-st-progress]");
    let frame = 0;
    let scrolled = false;
    const tick = () => {
      frame = 0;
      const y = window.scrollY;
      if (y > 60 !== scrolled) {
        scrolled = y > 60;
        root.toggleAttribute("data-scrolled", scrolled);
      }
      const vh = window.innerHeight;
      if (bar) {
        const max = document.documentElement.scrollHeight - vh;
        bar.style.transform = `scaleX(${max > 0 ? Math.min(1, y / max) : 0})`;
      }
      for (const el of par) {
        const box = (el.parentElement ?? el).getBoundingClientRect();
        if (box.bottom < -100 || box.top > vh + 100) continue;
        const k = Number(el.dataset.par) || 0.12;
        const off = (box.top + box.height / 2 - vh / 2) * -k;
        el.style.transform = `translate3d(0, ${off.toFixed(1)}px, 0) scale(${el.dataset.parScale ?? "1.14"})`;
      }
    };
    const on = () => {
      if (!frame) frame = requestAnimationFrame(tick);
    };
    tick();
    window.addEventListener("scroll", on, { passive: true });
    window.addEventListener("resize", on);
    cleanups.push(() => {
      window.removeEventListener("scroll", on);
      window.removeEventListener("resize", on);
      cancelAnimationFrame(frame);
    });
    return () => cleanups.forEach((c) => c());
  }, [rootId]);
  return null;
}
