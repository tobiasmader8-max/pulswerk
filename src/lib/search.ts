import type { GpsState } from "./recorder";
import { IN_APP } from "../platform";

/** Sucht schon vor dem Start nach GPS, damit die ersten Meter stimmen. Nichts davon wird gespeichert. */
let running: Promise<() => void> | null = null;
export function searchGps(on: (s: GpsState) => void) {
  const before = endSearch();
  let live = true;
  const say = (s: GpsState) => { if (live) on(s); };
  const start = async (): Promise<() => void> => {
    const seen = (accuracy: number) => say(accuracy <= 20 ? "gut" : "schwach");
    if (IN_APP) return (await import("../native")).watchGps(Date.now() / 1000, (p) => seen(p[4]), (s) => say(s));
    if (!navigator.geolocation) { say("fehlt"); return () => {}; }
    const id = navigator.geolocation.watchPosition((p) => seen(p.coords.accuracy), (e) => say(e.code === e.PERMISSION_DENIED ? "verboten" : "sucht"), { enableHighAccuracy: true, maximumAge: 0, timeout: 20_000 });
    return () => navigator.geolocation.clearWatch(id);
  };
  running = before.then(start).then((end) => () => { live = false; end(); }, () => { say("fehlt"); return () => {}; });
}
/** Vor der Aufzeichnung abwarten: Ein spätes Ende der Suche würde sonst auch ihr GPS stoppen. */
export async function endSearch() {
  const r = running;
  running = null;
  if (r) (await r)();
}
