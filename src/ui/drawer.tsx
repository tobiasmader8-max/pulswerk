import { X } from "lucide-react";
import { useEffect, useRef, type ReactNode } from "react";
import { calm } from "../lib/nav";
import { far } from "./gestures";

/** Ein Fenster von unten. Es schließt über das Kreuz, einen Tipp daneben oder Herunterziehen. */
export function Drawer({ title, close, top, foot, tall = false, side, children }: { title: string; close: () => void; /** Bleibt beim Scrollen oben stehen. */ top?: ReactNode; /** Bleibt unten stehen. */ foot?: ReactNode; /** Reicht immer bis kurz unter den oberen Rand und weicht der Tastatur aus. `top` und `foot` schweben darin über dem Inhalt. */ tall?: boolean; /** Leiste, die von links über das Fenster fährt. Nur mit `tall`. */ side?: { open: boolean; close: () => void; label: string; content: ReactNode }; children: ReactNode }) {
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
    const down = (e: TouchEvent) => { start = e.touches.length === 1 && !(e.target as Element).closest?.("[data-side]") && (!list.contains(e.target as Node) || list.scrollTop <= 0) ? { y: e.touches[0].clientY, x: e.touches[0].clientX, t: e.timeStamp } : null; moved = 0; dragging = false; };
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
  // Die Tastatur legt sich über das Fenster. Es bleibt stehen, nur der Teil mit dem Eingabefeld rückt nach oben.
  useEffect(() => {
    const v = window.visualViewport, d = ref.current!, list = scroller.current!, foot = d.querySelector<HTMLElement>(".drawer-foot");
    if (!tall) return;
    const fit = () => {
      if (v && v.scale > 1.01) return;
      const high = document.documentElement.clientHeight, seen = v?.height ?? high, lift = Math.max(0, Math.round(high - seen)), atEnd = list.scrollTop > 0 && list.scrollHeight - list.scrollTop - list.clientHeight < 40;
      // Verschiebt iOS die ganze Seite, damit das Feld zu sehen ist, geht das Fenster genau so weit zurück.
      d.style.setProperty("--pan", `${Math.round(v?.offsetTop ?? 0)}px`); d.style.setProperty("--seen", `${seen}px`); d.style.setProperty("--lift", `${lift}px`); d.toggleAttribute("data-typing", lift > 120);
      // Der Inhalt läuft hinter dem Eingabefeld durch und braucht darunter so viel Platz, wie es hoch ist.
      d.style.setProperty("--foot", `${(foot?.offsetHeight ?? 0) + lift}px`);
      if (atEnd) list.scrollTop = list.scrollHeight;
    };
    const size = new ResizeObserver(fit);
    if (foot) size.observe(foot);
    fit(); v?.addEventListener("resize", fit); v?.addEventListener("scroll", fit);
    return () => { size.disconnect(); v?.removeEventListener("resize", fit); v?.removeEventListener("scroll", fit); };
  }, [tall]);
  const inside = tall ? <>
    <div ref={scroller} data-scroller inert={side?.open} className="tall-list min-h-0 flex-1 overflow-y-auto overscroll-contain px-4"><h1 ref={heading} tabIndex={-1} className="sr-only">{title}</h1>{children}</div>
    <div inert={side?.open} className="absolute inset-x-0 top-0 px-4 pt-2.5"><span className="mx-auto block h-1.5 w-10 rounded-full bg-field" aria-hidden />
      <div className="mt-3 flex items-center gap-2.5">{top}<button type="button" className="chat-glass grid size-11 shrink-0 place-items-center rounded-full" aria-label="Schließen" onClick={() => void leave()}><X className="size-6" aria-hidden /></button></div></div>
    <div inert={side?.open} className="drawer-foot absolute inset-x-0 bottom-0 px-4 pt-2 pb-[max(1rem,env(safe-area-inset-bottom))]">{foot}</div>
    {side && <Side {...side} />}
  </> : <>
    <div className="shrink-0 px-4 pt-2.5">
      <span className="mx-auto block h-1.5 w-10 rounded-full bg-field" aria-hidden />
      <div className="mt-2 flex items-center justify-between gap-3"><h1 ref={heading} tabIndex={-1} className="text-xl font-medium">{title}</h1><button type="button" className="-mr-2 grid size-11 shrink-0 place-items-center text-soft" aria-label="Schließen" onClick={() => void leave()}><X className="size-6" aria-hidden /></button></div>
      {top}
    </div>
    <div ref={scroller} className={`min-h-0 scroll-py-3 overflow-y-auto overscroll-contain px-4 ${foot ? "pb-4" : "pb-[max(1.5rem,env(safe-area-inset-bottom))]"}`}>{children}</div>
    {foot && <div className="shrink-0 px-4 pt-3 pb-[max(1rem,env(safe-area-inset-bottom))]">{foot}</div>}
  </>;
  return (
    <dialog ref={ref} className={`drawer glass mx-auto mt-auto w-full max-w-lg flex-col rounded-t-3xl text-ink open:flex ${tall ? "tall" : "mb-0 max-h-[88dvh] bg-[#1d2529]"}`} aria-label={title} onCancel={(e) => { e.preventDefault(); if (side?.open) side.close(); else void leave(); }} onClick={(e) => { if (e.target === e.currentTarget) void leave(); }}>
      {inside}
    </dialog>
  );
}

/** Schließt über einen Tipp daneben, Wischen nach links oder die Zurück-Taste. */
function Side({ open, close, label, content }: { open: boolean; close: () => void; label: string; content: ReactNode }) {
  const from = useRef<{ x: number; y: number } | null>(null), box = useRef<HTMLDivElement>(null), was = useRef(false);
  useEffect(() => {
    if (open) box.current!.focus({ preventScroll: true });
    // Zurück zu dem Knopf, der die Leiste geöffnet hat.
    else if (was.current) box.current!.closest("dialog")?.querySelector<HTMLElement>("[data-opens-side]")?.focus({ preventScroll: true });
    was.current = open;
  }, [open]);
  return (
    <div data-side inert={!open} className="absolute inset-0 overflow-hidden rounded-t-3xl" onTouchStart={(e) => { from.current = { x: e.touches[0].clientX, y: e.touches[0].clientY }; }}
      onTouchEnd={(e) => { const a = from.current, t = e.changedTouches[0]; from.current = null; if (a && a.x - t.clientX > 50 && Math.abs(a.y - t.clientY) < a.x - t.clientX) close(); }}>
      <div className={`absolute inset-0 bg-black/50 transition-opacity duration-250 motion-reduce:transition-none ${open ? "" : "opacity-0"}`} onClick={close} aria-hidden />
      <div ref={box} tabIndex={-1} role="group" aria-label={label} className={`side absolute inset-y-0 left-0 flex w-[68%] max-w-72 flex-col outline-none transition-transform duration-250 ease-out motion-reduce:transition-none ${open ? "" : "-translate-x-full"}`}>{content}</div>
    </div>
  );
}
