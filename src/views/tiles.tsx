import { IN_APP } from "../platform";
import { Toggle } from "../ui/parts";
import { ArrowUp, Check, Plus } from "lucide-react";
import { feel } from "../lib/haptics";
import { LOOKS, tilesFor, tilesOf, type TileId } from "../lib/tiles";
import { Section } from "../ui/parts";

/** Wählt und ordnet, was während einer Aktivität zu sehen ist. Gilt je Sportart und sofort. */
/** Im Browser stoppt sonst die Messung, in der App kostet es nur Akku. */
export const ScreenToggle = ({ on, change }: { on: boolean; change: (on: boolean) => void }) =>
  <div className="rounded-2xl bg-panel px-4"><Toggle label="Bildschirm anlassen" note={IN_APP ? "Während der Aktivität. Das braucht mehr Akku." : "Während der Aktivität. Geht er aus, stoppen im Browser GPS und Puls."} on={on} change={change} /></div>;

export function TileEditor({ sport, tiles, setTiles }: { sport: string; tiles: Record<string, string[]>; setTiles: (t: Record<string, string[]>) => void }) {
  const list = tilesOf(tiles, sport), all = tilesFor(sport), name = (id: TileId) => all.find((t) => t.id === id)!.name;
  const put = (ids: TileId[]) => { feel("auswahl"); setTiles({ ...tiles, [sport]: ids }); };
  const free = all.filter((t) => !list.includes(t.id));
  return (
    <>
      <p className="text-soft">Die Kacheln gelten nur für diese Sportart, du kannst sie jederzeit ändern.</p>
      <div className="mt-4 grid grid-cols-3 rounded-xl bg-panel p-1 text-sm" role="group" aria-label="Fertige Ansichten">{LOOKS.map(([title, look]) => { const ids = look(sport), on = ids.join() === list.join(); return <button key={title} type="button" aria-pressed={on} className={`min-h-11 rounded-lg ${on ? "bg-ink font-semibold text-ground" : "text-soft"}`} onClick={() => put(ids)}>{title}</button>; })}</div>
      <Section title="Zu sehen">
        {list.length ? <ul className="divide-y divide-line rounded-2xl bg-panel px-2">{list.map((id, i) => (
          <li key={id} className="flex items-center"><button type="button" aria-pressed className="flex min-h-13 flex-1 items-center gap-3 px-2 text-left" onClick={() => put(list.filter((x) => x !== id))}><span className="grid size-6 shrink-0 place-items-center rounded-full bg-gut text-ground"><Check className="size-4" strokeWidth={3.5} aria-hidden /></span>{name(id)}</button>
            <button type="button" className="grid size-11 shrink-0 place-items-center text-soft disabled:opacity-25" disabled={!i} aria-label={`${name(id)} nach oben`} onClick={() => { const next = [...list]; next.splice(i, 1); next.splice(i - 1, 0, id); put(next); }}><ArrowUp className="size-5" /></button></li>
        ))}</ul> : <p className="text-soft">Nur die Uhr.</p>}
      </Section>
      {free.length > 0 && <Section title="Hinzufügen"><ul className="divide-y divide-line rounded-2xl bg-panel px-4">{free.map((t) => <li key={t.id}><button type="button" aria-pressed={false} className="flex min-h-13 w-full items-center gap-3 text-left" onClick={() => put([...list, t.id])}><Plus className="size-6 shrink-0 text-soft" aria-hidden />{t.name}</button></li>)}</ul></Section>}
    </>
  );
}
