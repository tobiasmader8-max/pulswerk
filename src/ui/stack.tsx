import { useState, type ReactNode } from "react";
import { feel } from "../lib/haptics";

/** Karten liegen hintereinander: Die vorderste ist lesbar, von den übrigen schaut die Kante hervor. Ein Tipp darauf holt die nächste nach vorn. */
export function Stack({ items, className = "" }: { items: { id: string; node: ReactNode }[]; className?: string }) {
  const [chosen, setChosen] = useState(""), at = Math.max(0, items.findIndex((x) => x.id === chosen)), behind = Math.min(2, items.length - 1);
  if (!items.length) return null;
  return (
    <div className={className}>
      {/* Auch die hinteren bleiben bestehen, damit ihre Einblicke schon entstehen. */}
      {items.map((x, i) => <div key={x.id} hidden={i !== at} className="stack-front">{x.node}</div>)}
      {behind > 0 && (
        <button type="button" className="relative z-1 -mt-4 -mb-3 flex h-11 w-full flex-col justify-start pt-4" aria-label={`Karte ${at + 1} von ${items.length}, nächste zeigen`} onClick={() => { feel("auswahl"); setChosen(items[(at + 1) % items.length].id); }}>
          {Array.from({ length: behind }, (_, i) => <span key={i} aria-hidden className="h-2 rounded-b-xl" style={{ marginInline: `${(i + 1) * 0.75}rem`, background: `rgb(255 255 255 / ${i ? 0.09 : 0.16})` }} />)}
        </button>
      )}
    </div>
  );
}
