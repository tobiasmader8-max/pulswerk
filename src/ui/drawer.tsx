import { X } from "lucide-react";
import { useEffect, useRef, type ReactNode } from "react";
import { calm } from "../lib/nav";
import { far } from "./gestures";

/** Ein Fenster von unten. Es schließt über das Kreuz, einen Tipp daneben oder Herunterziehen. */
export function Drawer({ title, close, top, foot, children }: { title: string; close: () => void; /** Bleibt beim Scrollen oben stehen. */ top?: ReactNode; /** Bleibt unten stehen. */ foot?: ReactNode; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null), scroller = useRef<HTMLDivElement>(null), heading = useRef<HTMLHeadingElement>(null), closing = useRef(false), done = useRef(close);
  useEffect(() => { done.current = close; });
  const leave = async (from = 0) => {
    const d = ref.current;
    if (!d || closing.current) return;
    closing.current = true;
    if (!calm()) { d.dataset.closing = "true"; await d.animate([{ transform: `translateY(${from}px)` }, { transform: "translateY(100%)" }], { duration: 200, easing: "ease-in", fill: "forwards" }).finished.catch(() => {}); }
    done.current();
  };
  const leaving = useRef(leave);
  useEffect(() => {
    const d = ref.current!, list = scroller.current!, opener = document.activeElement as HTMLElement | null;
    if (!d.open) d.showModal();
    // Sonst bekäme das Kreuz den Fokus und trüge einen Rahmen.
    heading.current!.focus();
    let start: { y: number; x: number; t: number } | null = null, moved = 0, dragging = false;
    const down = (e: TouchEvent) => { start = e.touches.length === 1 && (!list.contains(e.target as Node) || list.scrollTop <= 0) ? { y: e.touches[0].clientY, x: e.touches[0].clientX, t: e.timeStamp } : null; moved = 0; dragging = false; };
    const move = (e: TouchEvent) => {
      if (!start || closing.current) return;
      const dy = e.touches[0].clientY - start.y, dx = e.touches[0].clientX - start.x;
      if (!dragging) { if (Math.hypot(dx, dy) < 8) return; if (dy <= Math.abs(dx) || !e.cancelable) { start = null; return; } dragging = true; }
      e.preventDefault(); moved = Math.max(0, dy); d.style.transform = `translateY(${moved}px)`;
    };
    const up = (e: TouchEvent) => {
      if (!start || !dragging) return;
      const from = moved, fast = moved / Math.max(1, e.timeStamp - start.t);
      start = null; dragging = false; d.style.transform = "";
      if (e.type === "touchend" && far(from, fast, d.offsetHeight)) void leaving.current(from);
      else if (!calm()) d.animate([{ transform: `translateY(${from}px)` }, { transform: "none" }], { duration: 200, easing: "ease-out" });
    };
    d.addEventListener("touchstart", down, { passive: true }); d.addEventListener("touchmove", move, { passive: false }); d.addEventListener("touchend", up); d.addEventListener("touchcancel", up);
    return () => { d.removeEventListener("touchstart", down); d.removeEventListener("touchmove", move); d.removeEventListener("touchend", up); d.removeEventListener("touchcancel", up);
      // Zurück zu dem Knopf, der das Fenster geöffnet hat.
      d.close(); if (opener?.isConnected && opener !== document.body) opener.focus({ preventScroll: true }); };
  }, []);
  return (
    <dialog ref={ref} className="drawer glass mx-auto mt-auto mb-0 max-h-[88dvh] w-full max-w-lg flex-col rounded-t-3xl bg-[#1d2529] text-ink open:flex" aria-label={title} onCancel={(e) => { e.preventDefault(); void leave(); }} onClick={(e) => { if (e.target === e.currentTarget) void leave(); }}>
      <div className="shrink-0 px-4 pt-2.5">
        <span className="mx-auto block h-1.5 w-10 rounded-full bg-field" aria-hidden />
        <div className="mt-2 flex items-center justify-between gap-3"><h1 ref={heading} tabIndex={-1} className="text-2xl font-medium">{title}</h1><button type="button" className="-mr-2 grid size-11 shrink-0 place-items-center text-soft" aria-label="Schließen" onClick={() => void leave()}><X className="size-6" aria-hidden /></button></div>
        {top}
      </div>
      <div ref={scroller} className={`min-h-0 scroll-py-3 overflow-y-auto overscroll-contain px-4 ${foot ? "pb-4" : "pb-[max(1.5rem,env(safe-area-inset-bottom))]"}`}>{children}</div>
      {foot && <div className="shrink-0 px-4 pt-3 pb-[max(1rem,env(safe-area-inset-bottom))]">{foot}</div>}
    </dialog>
  );
}
