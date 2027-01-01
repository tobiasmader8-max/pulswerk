import type { Map as LeafletMap } from "leaflet";
import { Layers, Maximize2, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { TrackPoint } from "../lib/model";

/** Beide Karten kommen von Esri. Nur dieser Server ist freigegeben, er erfährt dabei den gezeigten Kartenausschnitt. */
const KINDS = {
  karte: { name: "Karte", layer: "World_Topo_Map", by: "© Esri, HERE, Garmin, OpenStreetMap" },
  satellit: { name: "Satellit", layer: "World_Imagery", by: "© Esri, Maxar, Earthstar Geographics" },
};
type Kind = keyof typeof KINDS;
const PLACE = "pulswerk.karte";
/** Die zuletzt gewählte Karte gilt überall. */
function useKind() {
  const [kind, setKind] = useState<Kind>(() => { try { return localStorage.getItem(PLACE) === "karte" ? "karte" : "satellit"; } catch { return "satellit"; } });
  return [kind, (k: Kind) => { setKind(k); try { localStorage.setItem(PLACE, k); } catch { /* gilt nur bis zum Schließen */ } }] as const;
}

type Ready = { L: typeof import("leaflet"); map: LeafletMap };
/** `live`: Die Strecke wächst noch. Der Ausschnitt springt dann nur, wenn sie an den Rand kommt, und gar nicht, wo man ihn selbst verschiebt. */
function Ground({ legs, kind, active = false, live = false, className }: { legs: TrackPoint[][]; kind: Kind; active?: boolean; live?: boolean; className: string }) {
  const box = useRef<HTMLDivElement>(null), fit = useRef(() => {}), placed = useRef(false), [ready, setReady] = useState<Ready | null>(null), [offline, setOffline] = useState(false);
  useEffect(() => {
    let gone = false, stop = () => {};
    // Die Kartenbibliothek lädt erst, wenn eine Strecke zu sehen ist.
    void Promise.all([import("leaflet"), import("leaflet/dist/leaflet.css")]).then(([{ default: L }]) => {
      if (gone || !box.current) return;
      const map = L.map(box.current, { zoomControl: false, attributionControl: false, dragging: active, touchZoom: active, scrollWheelZoom: active, doubleClickZoom: active, keyboard: active, zoomSnap: 0.25 });
      if (active) L.control.zoom({ position: "bottomright", zoomInTitle: "Größer", zoomOutTitle: "Kleiner" }).addTo(map);
      const watch = new ResizeObserver(() => { if (!document.hidden) fit.current(); });
      watch.observe(box.current);
      stop = () => { watch.disconnect(); map.remove(); };
      placed.current = false;
      setReady({ L, map });
    }).catch(() => { if (!gone) setOffline(true); });
    return () => { gone = true; stop(); setReady(null); };
  }, [active]);
  useEffect(() => {
    if (!ready) return;
    let loaded = 0;
    const tiles = ready.L.tileLayer(`https://server.arcgisonline.com/ArcGIS/rest/services/${KINDS[kind].layer}/MapServer/tile/{z}/{y}/{x}`, { maxNativeZoom: 18, maxZoom: 20 })
      .on("tileload", () => { loaded++; setOffline(false); }).on("tileerror", () => { if (!loaded) setOffline(true); }).addTo(ready.map);
    return () => { tiles.remove(); setOffline(false); };
  }, [ready, kind]);
  useEffect(() => {
    if (!ready || !legs.length) return;
    const { L, map } = ready, lines = legs.map((l) => l.map((p): [number, number] => [p[1], p[2]])), css = getComputedStyle(document.documentElement), color = (n: string) => css.getPropertyValue(n).trim(), all = L.latLngBounds(lines.flat()), group = L.featureGroup();
    for (const [i, l] of lines.slice(1).entries()) for (const o of [{ color: "#0b1114", weight: 5, opacity: 0.5 }, { color: "#fff", weight: 2, opacity: 0.9 }]) L.polyline([lines[i].at(-1)!, l[0]], { ...o, dashArray: "3 7", interactive: false }).addTo(group);
    L.polyline(lines, { color: "#0b1114", weight: 8, opacity: 0.65, interactive: false }).addTo(group);
    L.polyline(lines, { color: color("--color-strain"), weight: 4.5, interactive: false }).addTo(group);
    L.circleMarker(lines[0][0], { radius: 7, color: "#fff", weight: 3, fillColor: color("--color-gut"), fillOpacity: 1, interactive: false }).addTo(group);
    L.circleMarker(lines.at(-1)!.at(-1)!, { radius: live ? 8 : 7, color: "#fff", weight: 3, fillColor: color(live ? "--color-strain" : "--color-niedrig"), fillOpacity: 1, interactive: false }).addTo(group);
    // Oben liegen die Knöpfe. Unterwegs mit etwas Luft, damit nicht jeder Schritt neue Bilder lädt.
    fit.current = () => { map.invalidateSize({ animate: false }); map.fitBounds(live ? all.pad(0.25) : all, { paddingTopLeft: live && !active ? [16, 16] : [28, 72], paddingBottomRight: live && !active ? [16, 16] : [28, 36], maxZoom: live ? 17 : 18, animate: false }); };
    const inside = () => { const size = map.getSize(), edge = L.point(14, 14); return L.bounds(edge, size.subtract(edge)).contains(L.bounds(map.latLngToContainerPoint(all.getNorthWest()), map.latLngToContainerPoint(all.getSouthEast()))); };
    const follow = () => { if (!document.hidden && !(live && placed.current && (active || inside()))) { fit.current(); placed.current = true; } };
    follow();
    group.addTo(map);
    document.addEventListener("visibilitychange", follow);
    return () => { document.removeEventListener("visibilitychange", follow); group.remove(); };
  }, [ready, legs, live, active]);
  return (
    <div className={`relative isolate overflow-hidden ${className}`}>
      <div ref={box} className={`absolute inset-0 bg-[#1b2226]! ${live && !active ? "pointer-events-none" : ""}`} />
      {offline && <p className="absolute inset-x-3 top-16 z-1000 rounded-lg bg-ground/85 px-3 py-2 text-sm text-soft" role="status">{kind === "karte" ? "Karte" : "Satellitenbild"} gerade nicht erreichbar.</p>}
      <p className="pointer-events-none absolute bottom-0 left-0 z-1000 max-w-full truncate rounded-tr-md bg-ground/75 px-2 py-0.5 text-sm text-ink">{KINDS[kind].by}</p>
    </div>
  );
}

const Choice = ({ kind, change, className }: { kind: Kind; change: (k: Kind) => void; className: string }) => (
  <div className={`flex rounded-xl bg-ground/85 p-0.5 text-sm ${className}`} role="group" aria-label="Kartenart">{(Object.keys(KINDS) as Kind[]).map((k) => <button key={k} type="button" aria-pressed={kind === k} className={`min-h-11 rounded-lg px-3.5 ${kind === k ? "bg-ink font-semibold text-ground" : "text-ink"}`} onClick={() => change(k)}>{KINDS[k].name}</button>)}</div>
);

/** Die Karte über den ganzen Bildschirm, hier lässt sie sich bewegen. */
function Large({ legs, kind, change, live = false, close }: { legs: TrackPoint[][]; kind: Kind; change: (k: Kind) => void; live?: boolean; close: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => { const d = dialog.current; if (d && !d.open) d.showModal(); }, []);
  return (
    <dialog ref={dialog} onClose={close} aria-label="Strecke auf der Karte" className="m-0 h-dvh max-h-none w-screen max-w-none bg-ground text-ink">
      <Ground legs={legs} kind={kind} active live={live} className="h-full" />
      <Choice kind={kind} change={change} className="absolute top-[max(0.75rem,env(safe-area-inset-top))] left-3 z-1000" />
      <button type="button" className="absolute top-[max(0.75rem,env(safe-area-inset-top))] right-3 z-1000 grid size-12 place-items-center rounded-xl bg-ground/85" aria-label="Karte schließen" onClick={() => dialog.current?.close()}><X /></button>
    </dialog>
  );
}

/** Die Strecke während der Aufzeichnung. Die Karte selbst reagiert nicht auf den Finger, damit das Blättern zwischen den Kacheln geht. */
export function LiveMap({ legs }: { legs: TrackPoint[][] }) {
  const [kind, change] = useKind(), [large, setLarge] = useState(false), other = kind === "karte" ? "satellit" : "karte";
  return (
    <>
      {/* Die Knöpfe stehen über der Karte, damit sie nie den eigenen Standort verdecken. */}
      <div className="-mt-3 -mr-3 flex items-center text-sm text-soft"><p className="min-w-0 flex-1">Bisherige Strecke</p>
        <button type="button" className="flex min-h-11 items-center gap-1.5 px-2 text-ink" aria-label={`Zu ${KINDS[other].name} wechseln`} onClick={() => change(other)}><Layers className="size-4" aria-hidden />{KINDS[other].name}</button>
        <button type="button" className="grid size-11 place-items-center text-ink" aria-label="Karte vergrößern" onClick={() => setLarge(true)}><Maximize2 className="size-4" aria-hidden /></button>
      </div>
      <div className="relative min-h-0 flex-1 overflow-hidden rounded-xl" role="group" aria-label="Bisherige Strecke auf der Karte"><Ground legs={legs} kind={kind} live className="absolute! inset-0" /></div>
      {large && <Large legs={legs} kind={kind} change={change} live close={() => setLarge(false)} />}
    </>
  );
}

/** Strecke auf der Karte oder dem Satellitenbild. In der Seite steht sie fest, damit man daran vorbeiscrollen kann, groß lässt sie sich bewegen. */
export function TrackMap({ legs }: { legs: TrackPoint[][] }) {
  const [large, setLarge] = useState(false), [kind, change] = useKind();
  return (
    <figure className="mt-5">
      <div className="relative"><button type="button" className="relative block w-full overflow-hidden rounded-2xl text-left" aria-label="Strecke auf der Karte, vergrößern" onClick={() => setLarge(true)}>
        <Ground legs={legs} kind={kind} className="h-80" />
        <span className="absolute top-3 right-3 z-1 grid size-11 place-items-center rounded-xl bg-ground/85"><Maximize2 className="size-5" aria-hidden /></span>
      </button><Choice kind={kind} change={change} className="absolute top-3 left-3 z-1" /></div>
      <figcaption className="mt-2 flex gap-5 text-sm text-soft"><span className="flex items-center gap-2"><span className="size-3 rounded-full border-2 border-ink bg-gut" />Start</span><span className="flex items-center gap-2"><span className="size-3 rounded-full border-2 border-ink bg-niedrig" />Ziel</span></figcaption>
      {large && <Large legs={legs} kind={kind} change={change} close={() => setLarge(false)} />}
    </figure>
  );
}
