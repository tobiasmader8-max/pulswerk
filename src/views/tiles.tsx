import { IN_APP } from "../platform";
import { Toggle } from "../ui/parts";
import { useRef, useState } from "react";
import { ArrowDown, ArrowUp, Check, Plus } from "lucide-react";
import { feel } from "../lib/haptics";
import { sportOf } from "../lib/sports";
import { LOOKS, tilesFor, tilesOf, type TileId } from "../lib/tiles";
import { Section } from "../ui/parts";

/** Im Browser stoppt sonst die Messung, in der App kostet es nur Akku. */
export const ScreenToggle = ({ on, change, sport }: { on: boolean; change: (on: boolean) => void; /** Ohne: gilt für alle. */ sport?: string }) => {
  const lost = !sport ? "stoppt im Browser die Messung" : sport === "spin" ? "stoppen im Browser Puls und Raddaten" : sportOf(sport).gps ? "stoppen im Browser GPS und Puls" : "stoppt im Browser der Puls";
  return <div className="rounded-2xl bg-panel px-4"><Toggle label="Bildschirm anlassen" note={IN_APP ? "Während der Aktivität. Das braucht mehr Akku." : `Während der Aktivität. Geht er aus, ${lost}. Ohne diese Einstellung tippe ihn ab und zu an.`} on={on} change={change} /></div>;
};

/** Wählt und ordnet, was während einer Aktivität zu sehen ist. Gilt je Sportart und sofort. */
export function TileEditor({ sport, tiles, setTiles }: { sport: string; tiles: Record<string, string[]>; setTiles: (t: Record<string, string[]>) => void }) {
  const list = tilesOf(tiles, sport), all = tilesFor(sport), name = (id: TileId) => all.find((t) => t.id === id)!.name, box = useRef<HTMLUListElement>(null), [undo, setUndo] = useState<{ sport: string; ids: TileId[] } | null>(null), old = undo?.sport === sport ? undo.ids : null;
  /** Die Zeile unter dem Finger verschwindet, der Fokus geht zur nächsten. */
  const near = (i: number) => requestAnimationFrame(() => { const rows = box.current?.querySelectorAll<HTMLElement>("li > button:first-child"); rows?.[Math.min(i, rows.length - 1)]?.focus({ preventScroll: true }); });
  const move = (i: number, by: 1 | -1) => { const next = [...list], [id] = next.splice(i, 1); next.splice(i + by, 0, id); put(next); };
  const put = (ids: TileId[]) => { feel("auswahl"); setTiles({ ...tiles, [sport]: ids }); setUndo(null); };
  /** Eine selbst gebaute Ansicht soll ein Tipp auf eine fertige nicht kosten. */
  const preset = (ids: TileId[]) => { const own = !LOOKS.some(([, look]) => look(sport).join() === list.join()); put(ids); if (own) setUndo({ sport, ids: list }); else if (old) setUndo({ sport, ids: old }); };
  const free = all.filter((t) => !list.includes(t.id));
  return (
    <>
      <p className="text-soft">Die Kacheln gelten nur für diese Sportart, du kannst sie jederzeit ändern.</p>
      <div className="mt-4 grid grid-cols-3 rounded-xl bg-panel p-1 text-sm" role="group" aria-label="Fertige Ansichten">{LOOKS.map(([title, look]) => { const ids = look(sport), on = ids.join() === list.join(); return <button key={title} type="button" aria-pressed={on} className={`min-h-11 rounded-lg ${on ? "bg-ink font-semibold text-ground" : "text-soft"}`} onClick={() => preset(ids)}>{title}</button>; })}</div>
      {old && <p className="mt-2 flex items-center justify-between gap-3 text-sm text-soft" role="status">Deine eigene Ansicht ist ersetzt.<button type="button" className="min-h-11 shrink-0 text-ink underline underline-offset-4" onClick={() => put(old)}>Rückgängig</button></p>}
      <Section title="Zu sehen">
        {list.length ? <ul ref={box} className="divide-y divide-line rounded-2xl bg-panel px-2">{list.map((id, i) => (
          <li key={id} className="flex items-center"><button type="button" aria-pressed className="flex min-h-13 min-w-0 flex-1 items-center gap-3 px-2 text-left" onClick={() => { put(list.filter((x) => x !== id)); near(i); }}><span className="grid size-6 shrink-0 place-items-center rounded-full bg-gut text-ground"><Check className="size-4" strokeWidth={3.5} aria-hidden /></span>{name(id)}</button>
            <button type="button" className="grid size-[44px] shrink-0 place-items-center text-soft disabled:opacity-25" disabled={!i} aria-label={`${name(id)} nach oben`} onClick={() => move(i, -1)}><ArrowUp className="size-5" aria-hidden /></button>
            <button type="button" className="grid size-[44px] shrink-0 place-items-center text-soft disabled:opacity-25" disabled={i === list.length - 1} aria-label={`${name(id)} nach unten`} onClick={() => move(i, 1)}><ArrowDown className="size-5" aria-hidden /></button></li>
        ))}</ul> : <p className="text-soft">Nur die Uhr.</p>}
      </Section>
      {free.length > 0 && <Section title="Hinzufügen"><ul className="divide-y divide-line rounded-2xl bg-panel px-4">{free.map((t) => <li key={t.id}><button type="button" aria-pressed={false} className="flex min-h-13 w-full items-center gap-3 text-left" onClick={() => put([...list, t.id])}><Plus className="size-6 shrink-0 text-soft" aria-hidden />{t.name}</button></li>)}</ul></Section>}
    </>
  );
}
