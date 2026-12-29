import { feel } from "../lib/haptics";
import { useEffect, useRef, type RefObject } from "react";
import { calm } from "../lib/nav";

export type Gestures = { back?: () => void; day?: (step: -1 | 1) => (() => void) | null; refresh?: () => Promise<unknown> };
type Kind = "back" | "day" | "pull";
const EDGE = 32, PULL = 72, EASE = "cubic-bezier(0.2, 0.8, 0.2, 1)";

/** Wo ein Finger schon etwas anderes tut: Diagramme, Karten, Eingaben und Leisten, die selbst seitlich rollen. */
function taken(start: EventTarget | null, root: Element): boolean {
  for (let e = start instanceof Element ? start : null; e && e !== root; e = e.parentElement) {
    if (e.matches("svg[tabindex], input, textarea, select, .leaflet-container")) return true;
    if (e.scrollWidth > e.clientWidth + 1 && /auto|scroll/.test(getComputedStyle(e).overflowX)) return true;
  }
  return false;
}
/** Welche Geste ein Finger beginnt, sobald seine Richtung feststeht. */
export function kindOf(x: number, dx: number, dy: number, top: boolean, busy: boolean, can: { back: boolean; day: boolean; pull: boolean }): Kind | null {
  const across = Math.abs(dx) > Math.abs(dy) * 1.4;
  if (across && x <= EDGE && dx > 0 && can.back) return "back";
  if (across && x > EDGE && !busy && can.day) return "day";
  if (!across && dy > 0 && dy > Math.abs(dx) * 1.4 && top && can.pull) return "pull";
  return null;
}
export const far = (moved: number, speed: number, width: number) => moved > width * 0.33 || (moved > 30 && speed > 0.45);

/** Vom Rand zurück, seitlich zwischen Tagen, von oben zum Aktualisieren. Die Seite folgt dabei dem Finger. */
export function useGestures(page: RefObject<HTMLElement | null>, sign: RefObject<HTMLElement | null>, actions: Gestures) {
  const now = useRef(actions);
  useEffect(() => { now.current = actions; });
  useEffect(() => {
    let start: { x: number; y: number; t: number; taken: boolean; top: boolean } | null = null, kind: Kind | null = null, moved = 0, locked = false, href = "";
    const html = document.documentElement;
    const place = (x: number) => { if (page.current) { page.current.style.transform = x ? `translateX(${x}px)` : ""; page.current.style.opacity = x ? String(1 - Math.min(0.6, Math.abs(x) / innerWidth)) : ""; } };
    const show = (y: number) => { const s = sign.current; if (s) { s.style.transform = `translate(-50%, ${y}px)`; s.style.opacity = String(Math.min(1, y / PULL)); s.dataset.ready = String(y >= PULL); } };
    const slide = async (from: number, to: number, ms: number) => {
      const fade = (x: number) => 1 - Math.min(0.6, Math.abs(x) / innerWidth);
      if (!page.current || calm()) return;
      await page.current.animate([{ transform: `translateX(${from}px)`, opacity: fade(from) }, { transform: `translateX(${to}px)`, opacity: fade(to) }], { duration: ms, easing: EASE }).finished.catch(() => {});
    };
    const settle = () => { place(0); html.classList.remove("swiping"); locked = false; };
    const down = (e: TouchEvent) => {
      const t = e.touches[0];
      if (e.touches.length > 1) { if (kind) cancel(); start = null; return; }
      if (locked || !page.current?.contains(e.target as Node) || document.querySelector("dialog[open]")) return;
      start = { x: t.clientX, y: t.clientY, t: e.timeStamp, taken: taken(e.target, page.current), top: scrollY <= 0 }; kind = null; moved = 0; href = location.href;
    };
    const move = (e: TouchEvent) => {
      if (!start) return;
      const t = e.touches[0], dx = t.clientX - start.x, dy = t.clientY - start.y;
      if (!kind) {
        if (Math.hypot(dx, dy) < 9) return;
        const a = now.current;
        kind = kindOf(start.x, dx, dy, start.top, start.taken, { back: !!a.back, day: !!a.day, pull: !!a.refresh });
        if (!kind || !e.cancelable) { start = null; kind = null; return; }
        html.classList.add("swiping");
      }
      e.preventDefault();
      if (kind === "pull") { const y = Math.max(0, dy) ** 0.88 * 0.75; if (y >= PULL && moved < PULL) feel("leicht"); moved = y; show(Math.min(moved, 110)); return; }
      moved = kind === "back" ? Math.max(0, dx) : dx;
      // Gibt es in dieser Richtung keinen Tag mehr, federt die Seite nur.
      place(kind === "day" && !now.current.day?.(moved > 0 ? -1 : 1) ? moved * 0.2 : moved);
    };
    const cancel = () => { const k = kind, x = moved; start = null; kind = null; if (k === "pull") show(0); place(0); if (k && k !== "pull") void slide(x, 0, 200).then(settle); else settle(); };
    const up = async (e: TouchEvent) => {
      if (!start || !kind) { start = null; return; }
      const speed = Math.abs(moved) / Math.max(1, e.timeStamp - start.t), k = kind, x = moved, way = x > 0 ? 1 : -1;
      start = null; kind = null;
      if (k === "pull") {
        html.classList.remove("swiping");
        if (x < PULL || !now.current.refresh) return show(0);
        locked = true; show(PULL); if (sign.current) sign.current.dataset.busy = "true";
        await Promise.allSettled([Promise.race([now.current.refresh(), new Promise((r) => setTimeout(r, 4000))]), new Promise((r) => setTimeout(r, 600))]);
        if (sign.current) sign.current.dataset.busy = "false";
        show(0); locked = false; return;
      }
      const act = k === "back" ? now.current.back : now.current.day?.(x > 0 ? -1 : 1);
      // Hat der Browser selbst schon zurückgeblättert, darf die Geste nicht noch einmal blättern.
      if (!act || !far(Math.abs(x), speed, innerWidth) || location.href !== href) { place(0); locked = true; await slide(act ? x : x * 0.2, 0, 220); return settle(); }
      feel("auswahl");
      locked = true;
      await slide(x, way * innerWidth, 160);
      // Unsichtbar, aber an ihrem Platz: Eine hinausgeschobene Seite verfälscht sonst die Scrollstelle.
      place(0);
      if (page.current) page.current.style.opacity = "0";
      if (k === "back") await new Promise<void>((r) => { const done = () => { removeEventListener("hashchange", done); r(); }; addEventListener("hashchange", done); setTimeout(done, 500); act(); });
      else act();
      place(0);
      await slide(-way * innerWidth * 0.35, 0, 240);
      settle();
    };
    const ended = (e: TouchEvent) => void up(e);
    addEventListener("touchstart", down, { passive: true });
    addEventListener("touchmove", move, { passive: false });
    addEventListener("touchend", ended);
    addEventListener("touchcancel", cancel);
    return () => { removeEventListener("touchstart", down); removeEventListener("touchmove", move); removeEventListener("touchend", ended); removeEventListener("touchcancel", cancel); };
  }, [page, sign]);
}
