import { ChevronLeft, X } from "lucide-react";
import { useEffect, useRef } from "react";

/** So weit muss die Seite in eine Richtung, damit der Knopf kommt oder geht. Hinauf etwa ein Zentimeter am iPhone: Ein Zucken des Fingers soll ihn nicht holen, ein gewolltes Hinaufwischen schon. */
const UP = 60, DOWN = 6;

/** Der Zurück-Knopf. Er steht außerhalb der Kopfzeile, damit er auch mitten auf der Seite wieder auftauchen kann. */
export function Leave({ label, close, onClick }: { label: string; /** Ein X statt des Pfeils. */ close: boolean; onClick: () => void }) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    // Am Seitenende federt iOS zurück. Das ist kein Hinaufscrollen, darum zählt nur die Stelle innerhalb der Seite.
    const place = () => Math.max(0, Math.min(scrollY, document.documentElement.scrollHeight - innerHeight));
    let turn = place();
    const scroll = () => {
      const y = place(), away = box.current?.hasAttribute("data-away") ?? false;
      if (y <= 8) { box.current?.removeAttribute("data-away"); turn = y; }
      else if (away ? y > turn : y < turn) turn = y;
      else if (away ? turn - y > UP : y - turn > DOWN) { box.current?.toggleAttribute("data-away", !away); turn = y; }
    };
    addEventListener("scroll", scroll, { passive: true });
    return () => removeEventListener("scroll", scroll);
  }, []);
  return (
    <div ref={box} className="leave">
      <button type="button" className="glass" aria-label={label} onClick={onClick}>{close ? <X className="size-7" aria-hidden /> : <ChevronLeft className="size-7" aria-hidden />}</button>
    </div>
  );
}
