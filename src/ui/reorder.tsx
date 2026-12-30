import { GripVertical } from "lucide-react";
import { useEffect, useRef, type ReactNode } from "react";
import { feel } from "../lib/haptics";
import { calm } from "../lib/nav";

const HOLD = 280, SLOP = 8, EDGE = 72;

/**
 * Liste zum Umordnen: Zeile gedrückt halten und ziehen, am Griff geht es sofort. Wer nicht ziehen kann, nimmt am Griff die Pfeiltasten
 * oder die Knöpfe, die nur Vorlesehilfen und Tastatur sehen.
 */
export function Reorder({ ids, name, change, children }: { ids: string[]; name: (id: string) => string; change: (ids: string[]) => void; children: (id: string) => ReactNode }) {
  const box = useRef<HTMLUListElement>(null), latest = useRef({ ids, change });
  useEffect(() => { latest.current = { ids, change }; });
  const put = (from: number, to: number) => { const { ids: list, change: save } = latest.current; if (to < 0 || to >= list.length || from === to) return; const next = [...list]; next.splice(to, 0, ...next.splice(from, 1)); feel("auswahl"); save(next); };
  const putter = useRef(put);
  useEffect(() => {
    const ul = box.current!;
    let scroller: HTMLElement | null = ul.parentElement;
    while (scroller && !/auto|scroll/.test(getComputedStyle(scroller).overflowY)) scroller = scroller.parentElement;
    let timer = 0, frame = 0, held: { row: HTMLElement; rows: HTMLElement[]; tops: number[]; heights: number[]; from: number; to: number; y: number; scroll: number; last: number } | null = null, press: { row: HTMLElement; x: number; y: number; id: number } | null = null, settle = 0;
    const clear = () => { clearTimeout(timer); press = null; };
    const place = () => {
      if (!held) return;
      const { row, rows, tops, heights, from } = held, end = tops.at(-1)! + heights.at(-1)!, by = Math.max(tops[0] - tops[from], Math.min(end - heights[from] - tops[from], held.last - held.y + (scroller?.scrollTop ?? 0) - held.scroll));
      row.style.transform = `translateY(${by}px) scale(1.02)`;
      const top = tops[from] + by, bottom = top + heights[from];
      let to = from;
      rows.forEach((_, i) => { const middle = tops[i] + heights[i] / 2; if (i < from && top < middle) to = Math.min(to, i); if (i > from && bottom > middle) to = Math.max(to, i); });
      if (to === held.to) return;
      held.to = to; feel("auswahl");
      rows.forEach((r, i) => { if (i !== from) r.style.transform = i > from && i <= to ? `translateY(${-heights[from]}px)` : i < from && i >= to ? `translateY(${heights[from]}px)` : ""; });
    };
    /** Am Rand der Liste läuft sie von selbst weiter. */
    const roll = () => {
      if (!held) return;
      if (scroller) {
        const r = scroller.getBoundingClientRect(), up = r.top + EDGE - held.last, down = held.last - (r.bottom - EDGE), by = up > 0 ? -up : down > 0 ? down : 0;
        if (by) { scroller.scrollTop += Math.max(-12, Math.min(12, by / 5)); place(); }
      }
      frame = requestAnimationFrame(roll);
    };
    const lift = (row: HTMLElement, y: number) => {
      const rows = [...ul.children] as HTMLElement[], from = rows.indexOf(row);
      if (from < 0 || settle) return;
      held = { row, rows, tops: rows.map((r) => r.offsetTop), heights: rows.map((r) => r.offsetHeight), from, to: from, y, last: y, scroll: scroller?.scrollTop ?? 0 };
      ul.dataset.moving = "true"; row.dataset.held = "true"; feel("mittel"); place(); frame = requestAnimationFrame(roll);
    };
    const down = (e: PointerEvent) => {
      if (!e.isPrimary || e.button || held) return;
      const at = e.target as HTMLElement, row = at.closest<HTMLElement>("li"), grip = at.closest("[data-grip]");
      if (!row || (!grip && at.closest("button"))) return;
      press = { row, x: e.clientX, y: e.clientY, id: e.pointerId };
      if (grip) lift(row, e.clientY); else timer = window.setTimeout(() => { if (press) lift(press.row, press.y); }, HOLD);
    };
    const move = (e: PointerEvent) => {
      if (!press || e.pointerId !== press.id) return;
      if (held) { held.last = e.clientY; place(); } else if (Math.hypot(e.clientX - press.x, e.clientY - press.y) > SLOP) clear();
    };
    const drop = (cancel: boolean) => {
      clear(); cancelAnimationFrame(frame);
      if (!held) return;
      const { row, rows, tops, heights, from } = held, to = cancel ? from : held.to; held = null;
      const land = to > from ? tops[to] + heights[to] - heights[from] - tops[from] : tops[to] - tops[from];
      const finish = () => { settle = 0; rows.forEach((r) => { r.style.transform = ""; }); delete ul.dataset.moving; delete row.dataset.held; putter.current(from, to); };
      if (cancel) rows.forEach((r) => { r.style.transform = ""; });
      if (calm()) return finish();
      row.dataset.held = "landing"; row.style.transform = `translateY(${land}px)`; settle = window.setTimeout(finish, 180);
    };
    const up = (e: PointerEvent) => { if (press?.id === e.pointerId) drop(e.type === "pointercancel"); };
    // Solange eine Zeile am Finger hängt, darf weder die Liste scrollen noch das Fenster mitgehen.
    const still = (e: TouchEvent) => { if (held) { if (e.cancelable) e.preventDefault(); e.stopPropagation(); } };
    const menu = (e: Event) => { if (press || held) e.preventDefault(); };
    ul.addEventListener("pointerdown", down); window.addEventListener("pointermove", move); window.addEventListener("pointerup", up); window.addEventListener("pointercancel", up);
    ul.addEventListener("touchmove", still, { passive: false }); ul.addEventListener("contextmenu", menu);
    return () => { clear(); clearTimeout(settle); cancelAnimationFrame(frame); ul.removeEventListener("pointerdown", down); window.removeEventListener("pointermove", move); window.removeEventListener("pointerup", up); window.removeEventListener("pointercancel", up); ul.removeEventListener("touchmove", still); ul.removeEventListener("contextmenu", menu); };
  }, []);
  const step = (i: number, by: 1 | -1) => put(i, i + by);
  const hidden = "sr-only focus-visible:not-sr-only focus-visible:rounded-xl focus-visible:bg-raised focus-visible:px-2 focus-visible:text-sm";
  return (
    <ul ref={box} className="reorder relative divide-y divide-line">{ids.map((id, i) => (
      <li key={id} className="flex min-h-15 items-center gap-1">
        <button type="button" data-grip className="-ml-3 grid size-11 shrink-0 cursor-grab touch-none place-items-center text-soft active:scale-100!" aria-label={`${name(id)}, Platz ${i + 1} von ${ids.length}. Ziehen oder Pfeiltasten`} onKeyDown={(e) => { const by = e.key === "ArrowUp" ? -1 : e.key === "ArrowDown" ? 1 : 0; if (by) { e.preventDefault(); step(i, by); } }}><GripVertical className="size-5" aria-hidden /></button>
        {children(id)}
        {i > 0 && <button type="button" className={hidden} onClick={() => step(i, -1)}>{name(id)} nach oben</button>}
        {i < ids.length - 1 && <button type="button" className={hidden} onClick={() => step(i, 1)}>{name(id)} nach unten</button>}
      </li>
    ))}</ul>
  );
}
