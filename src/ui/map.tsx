import { Maximize2, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { TrackPoint } from "../lib/model";

/** Satellitenbilder von Esri. Nur dieser Server ist freigegeben, er erfährt dabei den gezeigten Kartenausschnitt. */
const TILES = "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}";

function Satellite({ legs, active, className }: { legs: TrackPoint[][]; active: boolean; className: string }) {
  const box = useRef<HTMLDivElement>(null), [offline, setOffline] = useState(false);
  useEffect(() => {
    let gone = false, stop = () => {};
    // Die Kartenbibliothek lädt erst, wenn eine Strecke zu sehen ist.
    void Promise.all([import("leaflet"), import("leaflet/dist/leaflet.css")]).then(([{ default: L }]) => {
      if (gone || !box.current) return;
      const map = L.map(box.current, { zoomControl: false, attributionControl: false, dragging: active, touchZoom: active, scrollWheelZoom: active, doubleClickZoom: active, keyboard: active, zoomSnap: 0.25 });
      if (active) L.control.zoom({ position: "bottomright", zoomInTitle: "Größer", zoomOutTitle: "Kleiner" }).addTo(map);
      let loaded = 0;
      L.tileLayer(TILES, { maxNativeZoom: 18, maxZoom: 20 }).on("tileload", () => { loaded++; setOffline(false); }).on("tileerror", () => { if (!loaded) setOffline(true); }).addTo(map);
      const lines = legs.map((l) => l.map((p): [number, number] => [p[1], p[2]])), css = getComputedStyle(document.documentElement), color = (n: string) => css.getPropertyValue(n).trim();
      lines.slice(1).forEach((l, i) => L.polyline([lines[i].at(-1)!, l[0]], { color: "#fff", weight: 2, dashArray: "3 7", opacity: 0.8, interactive: false }).addTo(map));
      L.polyline(lines, { color: "#0b1114", weight: 8, opacity: 0.65, interactive: false }).addTo(map);
      const line = L.polyline(lines, { color: color("--color-strain"), weight: 4.5, interactive: false }).addTo(map);
      L.circleMarker(lines[0][0], { radius: 7, color: "#fff", weight: 3, fillColor: color("--color-gut"), fillOpacity: 1, interactive: false }).addTo(map);
      L.circleMarker(lines.at(-1)!.at(-1)!, { radius: 7, color: "#fff", weight: 3, fillColor: color("--color-niedrig"), fillOpacity: 1, interactive: false }).addTo(map);
      const fit = () => { map.invalidateSize(); map.fitBounds(line.getBounds(), { padding: [28, 28], maxZoom: 18, animate: false }); };
      fit();
      const watch = new ResizeObserver(fit);
      watch.observe(box.current);
      stop = () => { watch.disconnect(); map.remove(); };
    }).catch(() => { if (!gone) setOffline(true); });
    return () => { gone = true; stop(); };
  }, [legs, active]);
  return (
    <div className={`relative isolate overflow-hidden ${className}`}>
      <div ref={box} className="absolute inset-0 bg-[#1b2226]!" />
      {offline && <p className="absolute inset-x-3 top-3 z-1000 rounded-lg bg-ground/85 px-3 py-2 text-sm text-soft" role="status">Satellitenbild gerade nicht erreichbar.</p>}
      <p className="absolute bottom-0 left-0 z-1000 rounded-tr-md bg-ground/75 px-2 py-0.5 text-[0.6875rem] text-ink">© Esri, Maxar, Earthstar Geographics</p>
    </div>
  );
}

/** Strecke auf dem Satellitenbild. In der Seite steht sie fest, damit man daran vorbeiscrollen kann, groß lässt sie sich bewegen. */
export function TrackMap({ legs }: { legs: TrackPoint[][] }) {
  const dialog = useRef<HTMLDialogElement>(null), [large, setLarge] = useState(false);
  return (
    <figure className="mt-5">
      <button type="button" className="relative block w-full overflow-hidden rounded-2xl text-left" aria-label="Strecke auf der Karte, vergrößern" onClick={() => { dialog.current?.showModal(); setLarge(true); }}>
        <Satellite legs={legs} active={false} className="h-80" />
        <span className="absolute top-3 right-3 z-1 grid size-11 place-items-center rounded-xl bg-ground/85"><Maximize2 className="size-5" aria-hidden /></span>
      </button>
      <figcaption className="mt-2 flex gap-5 text-sm text-soft"><span className="flex items-center gap-2"><span className="size-3 rounded-full border-2 border-ink bg-gut" />Start</span><span className="flex items-center gap-2"><span className="size-3 rounded-full border-2 border-ink bg-niedrig" />Ziel</span></figcaption>
      <dialog ref={dialog} onClose={() => setLarge(false)} aria-label="Strecke auf der Karte" className="m-0 h-dvh max-h-none w-screen max-w-none bg-ground text-ink">
        {large && <Satellite legs={legs} active className="h-full" />}
        <button type="button" className="absolute top-[max(0.75rem,env(safe-area-inset-top))] right-3 z-1000 grid size-12 place-items-center rounded-xl bg-ground/85" aria-label="Karte schließen" onClick={() => dialog.current?.close()}><X /></button>
      </dialog>
    </figure>
  );
}
