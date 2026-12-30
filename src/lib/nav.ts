import { useEffect, useState } from "react";
import { flushSync } from "react-dom";

/** Jeder Eintrag im Verlauf trägt eine Nummer. So ist klar, ob es vor oder zurück geht und wo die Seite stand. */
type Place = { path: string; under: string };
const read = () => location.hash.replace(/^#\/?/, "");
const numberOf = (state: unknown) => { const n = (state as { n?: unknown } | null)?.n; return typeof n === "number" ? n : null; };
const scrolls = new Map<number, number>();
let at = 0, replacing = false, still = false;

/** Die Auswahl der Sportart liegt als Fenster über der Ansicht, aus der sie geöffnet wurde. */
export const SHEET = "start";
export const next = (from: Place, path: string): Place => ({ path, under: path === SHEET ? from.under : path === "aufnahme" ? "" : path });

export const go = (to: string) => { location.hash = `/${to}`; };
export const replace = (to: string) => { replacing = true; location.replace(`#/${to}`); };
/** Eins zurück. Wurde die Ansicht direkt geöffnet, gibt es nichts davor, dann geht es zu `to`. */
export const goBack = (to = "") => { if (at > 0) history.back(); else replace(to); };
/** Der nächste Wechsel kommt ohne Übergang, weil eine Geste ihn schon gezeigt hat. */
export const withoutMotion = () => { still = true; };
export const calm = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Beim Übergang des Browsers steht statt der Seite ein Foto da, und auf dem fehlt das Glas des iPhones. In der App bewegt sich darum nur der Inhalt, Kopf und Leiste bleiben echt. */
function enter(way: "next" | "prev" | "back" | "tab" | "forward") {
  const main = document.querySelector("main"), html = document.documentElement;
  if (!main) return;
  // Feste Teile säßen in einer verschobenen Seite falsch, etwa die Ringe am oberen Rand.
  const x = way === "tab" || scrollY > 0 ? 0 : { next: 40, prev: -40, back: -24, forward: 40 }[way];
  html.classList.add("swiping");
  const a = main.animate([{ opacity: way === "tab" ? 0.4 : 0, transform: x ? `translateX(${x}%)` : "none" }, { opacity: 1, transform: "none" }], { duration: way === "tab" ? 140 : 300, easing: "cubic-bezier(0.2, 0.8, 0.2, 1)" });
  a.finished.catch(() => {}).finally(() => html.classList.remove("swiping"));
}

/** `row` sind Ansichten, die nebeneinander liegen. Zwischen ihnen schiebt sich die Seite zur Seite. */
export function useRoute(tabs: string[], row: string[] = []): Place {
  const [place, setPlace] = useState<Place>(() => next({ path: "", under: "" }, read()));
  useEffect(() => {
    let from = next({ path: "", under: "" }, read());
    history.scrollRestoration = "manual";
    at = numberOf(history.state) ?? 0;
    history.replaceState({ n: at }, "");
    const scrolled = () => { if (from.path !== SHEET) scrolls.set(at, scrollY); };
    // Safari zeigt beim Wischen vom Rand schon einen eigenen Übergang.
    const popped = (e: PopStateEvent) => { if (e.hasUAVisualTransition) still = true; };
    const changed = () => {
      const known = numberOf(history.state), n = known ?? (replacing ? at : at + 1), back = n < at, quiet = still;
      const to = next(from, read()), sheet = to.path === SHEET || from.path === SHEET, y = back ? scrolls.get(n) ?? 0 : 0;
      if (known === null) { history.replaceState({ n }, ""); scrolls.delete(n); }
      replacing = still = false;
      const same = to.under === from.under, before = from.path;
      from = to; at = n;
      const apply = () => { flushSync(() => setPlace(to)); if (!same) scrollTo(0, y); };
      if (quiet || sheet || calm() || !document.startViewTransition) return apply();
      const was = row.indexOf(before), is = row.indexOf(to.path), way = was >= 0 && is >= 0 ? (is > was ? "next" : "prev") : back ? "back" : tabs.includes(to.path) ? "tab" : "forward";
      if (document.documentElement.classList.contains("glass-ui")) { apply(); return enter(way); }
      document.documentElement.dataset.nav = way;
      // Ein schneller zweiter Wechsel bricht den Übergang ab, die Ansicht stimmt trotzdem.
      const t = document.startViewTransition(apply);
      t.ready.catch(() => {}); t.finished.catch(() => {});
    };
    addEventListener("scroll", scrolled, { passive: true });
    addEventListener("popstate", popped);
    addEventListener("hashchange", changed);
    return () => { removeEventListener("scroll", scrolled); removeEventListener("popstate", popped); removeEventListener("hashchange", changed); };
  }, [tabs, row]);
  return place;
}
