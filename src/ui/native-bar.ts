import { useEffect, useRef, useState } from "react";
import { IN_APP } from "../platform";

type Bar = { items: { title: string; symbol: string }[]; selected: number; action: { symbol: string; label: string } };

/** Ab iOS 26 zeichnet das iPhone die Leiste selbst, aus echtem Liquid Glass. Sonst bleibt die Leiste der Seite. */
export function useNativeBar(bar: Bar, tap: (index: number) => void, hidden = false): boolean {
  const [glass, setGlass] = useState(false), [covered, setCovered] = useState(false), run = useRef(tap), text = JSON.stringify({ ...bar, hidden: covered || hidden });
  useEffect(() => { run.current = tap; });
  useEffect(() => {
    if (!IN_APP) return;
    const ends: (() => void)[] = [];
    let gone = false;
    void import("../native").then((n) => n.onBarTap((i) => run.current(i))).then((end) => { if (gone) end(); else ends.push(end); }).catch(() => {});
    // Die Leiste liegt über der Webseite und würde offene Blätter und die große Karte verdecken. Geht ein Blatt zu, kommt sie schon währenddessen zurück.
    const look = new MutationObserver(() => setCovered(document.querySelector("dialog[open]:not([data-closing])") !== null));
    look.observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ["open", "data-closing"] });
    return () => { gone = true; look.disconnect(); ends.forEach((end) => end()); };
  }, []);
  useEffect(() => {
    if (IN_APP) void import("../native").then((n) => n.showBar(JSON.parse(text) as Bar & { hidden: boolean })).then((on) => { document.documentElement.classList.toggle("glass-ui", on); setGlass(on); }).catch(() => {});
  }, [text]);
  return glass;
}
