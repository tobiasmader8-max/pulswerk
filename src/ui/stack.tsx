import { ChevronsUpDown } from "lucide-react";
import { useState, type ReactNode } from "react";
import { feel } from "../lib/haptics";

type Item = { id: string; node: ReactNode };

/** Karten liegen hintereinander: Die vorderste ist lesbar, von den übrigen schaut die Kante hervor. Ein Tipp darauf holt die nächste nach vorn.
 *  `named`: Karten, die bleiben. Die Kante nennt die nächste, und alle sind gleich hoch, damit beim Blättern nichts springt. `id` ist dann der Name. */
export function Stack({ items, className = "", named = false }: { items: Item[]; className?: string; named?: boolean }) {
  const [chosen, setChosen] = useState(""), at = Math.max(0, items.findIndex((x) => x.id === chosen)), next = items[(at + 1) % items.length], behind = Math.min(2, items.length - 1);
  if (!items.length) return null;
  const turn = () => { feel("auswahl"); setChosen(next.id); }, edge = (i: number) => ({ marginInline: `${(i + 1) * 0.75}rem`, background: `rgb(255 255 255 / ${i ? 0.09 : 0.16})` });
  return (
    <div className={className}>
      {/* Auch die hinteren bleiben bestehen, damit ihre Einblicke schon entstehen. */}
      <div className={named ? "grid" : ""}>{items.map((x, i) => <div key={x.id} hidden={!named && i !== at} className={named ? `grid [grid-area:1/1] ${i === at ? "stack-front" : "invisible"}` : "stack-front"}>{x.node}</div>)}</div>
      {behind > 0 && (named ? (
        <button type="button" className="flex w-full flex-col" aria-label={`${next.id} zeigen, Karte ${at + 1} von ${items.length}`} onClick={turn}>
          <span className="flex min-h-11 items-center justify-between gap-3 self-stretch rounded-b-2xl px-4 text-sm text-soft" style={edge(0)}>{next.id}<ChevronsUpDown className="size-4 shrink-0" aria-hidden /></span>
          {behind > 1 && <span aria-hidden className="h-2 self-stretch rounded-b-xl" style={edge(1)} />}
        </button>
      ) : (
        <button type="button" className="relative z-1 -mt-4 -mb-3 flex h-11 w-full flex-col justify-start pt-4" aria-label={`Karte ${at + 1} von ${items.length}, nächste zeigen`} onClick={turn}>
          {Array.from({ length: behind }, (_, i) => <span key={i} aria-hidden className="h-2 rounded-b-xl" style={edge(i)} />)}
        </button>
      ))}
    </div>
  );
}
